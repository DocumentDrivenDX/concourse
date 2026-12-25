"""Concourse's comment model as a UMF tables declaration.

The JSON written next to this module is the portable application model. It holds the
canonical comment rows of CONTRACT-001 and the entitlement rows batten reads. It holds no
installation data: sites, people and grants come from the host profile.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

MODULE = "concourse"
MODEL_ID = "novirhyza.concourse"
MODEL_PATH = Path(__file__).with_name("concourse.umf.json")

# (element, scalar type, native type, nullable)
COMMENT_FIELDS = (
    ("id", "integer", "int8", False),
    ("site", "string", "text", False),
    ("subject", "string", "text", False),
    ("payload", "string", "text", False),
    ("resource", "string", "text", False),
    ("anchor", "string", "text", False),
    ("revision", "string", "text", False),
    ("quote", "string", "text", False),
    ("body", "string", "text", False),
    ("author", "string", "text", False),
    ("created_at", "timestamp", "timestamptz", False),
    ("parent_id", "integer", "int8", True),
)
# batten.entitlements/1 reads these columns from the `entitlements` table.
GRANT_FIELDS = (
    ("entitlement_id", "id", "string", "text", False),
    ("entitlement_subject_kind", "subject_kind", "string", "text", False),
    ("entitlement_subject", "subject", "string", "text", False),
    ("entitlement_action", "action", "string", "text", False),
    ("entitlement_resource_kind", "resource_kind", "string", "text", False),
    ("entitlement_resource_id", "resource_id", "string", "text", False),
    ("entitlement_effect", "effect", "string", "text", False),
    ("entitlement_expires_at", "expires_at", "timestamp", "timestamptz", True),
)
PUBLIC_FIELDS = tuple(name for name, *_ in COMMENT_FIELDS if name not in {"subject", "payload"})
ACTIONS = ("read", "comment")
RESOURCE_KINDS = ("site",)


def ref(element: str) -> dict[str, str]:
    return {"module": MODULE, "element": element}


def _field(element: str, scalar: str, nullable: bool) -> dict[str, Any]:
    return {
        "id": element,
        "kind": "field",
        "name": element,
        "scalarType": scalar,
        "cardinality": "one",
        "nullability": "absent-allowed" if nullable else "required",
        "extensions": {},
    }


def _rules(select: str, insert: dict[str, Any] | str) -> dict[str, Any]:
    deny = {"kind": "deny"}
    return {
        "select": {"kind": select},
        "insert": insert if isinstance(insert, dict) else {"kind": insert},
        "update": deny,
        "delete": deny,
    }


def _in(element: str, values: tuple[str, ...]) -> dict[str, Any]:
    return {
        "id": element,
        "name": element,
        "expression": {
            "op": "in",
            "arg": {"op": "field", "field": ref(element)},
            "values": [{"string": value} for value in values],
        },
    }


def _comments_table() -> dict[str, Any]:
    columns: list[dict[str, Any]] = []
    for name, _, native, _ in COMMENT_FIELDS:
        column: dict[str, Any] = {
            "field": ref(name),
            "name": name,
            "nativeType": {"kind": native},
            "immutable": True,
        }
        if name == "created_at":
            column["default"] = {"kind": "currentTimestamp"}
        columns.append(column)
    context = [ref("site"), ref("resource"), ref("anchor")]
    return {
        "id": "comments",
        "record": ref("Comment"),
        "name": "comments",
        "columns": columns,
        "indexes": [
            {
                "id": "comments_context",
                "name": "comments_context",
                "fields": [*context, ref("created_at"), ref("id")],
                "unique": False,
                "include": [],
            }
        ],
        "checks": [],
        "foreignKeys": [
            {
                "id": "comments_parent",
                "name": "comments_parent",
                "fields": [ref("parent_id"), *context],
                "target": {"record": ref("Comment"), "key": "context"},
                "onUpdate": "restrict",
                "onDelete": "restrict",
                "deferrable": False,
            }
        ],
        "policy": {
            "mode": "native-rls",
            "person": _rules("allow", {"kind": "owner", "field": ref("subject")}),
            "batch": _rules("deny", "deny"),
        },
    }


def _grants_table() -> dict[str, Any]:
    return {
        "id": "entitlements",
        "record": ref("Entitlement"),
        "name": "entitlements",
        "columns": [
            {"field": ref(element), "name": column, "nativeType": {"kind": native}}
            for element, column, _, native, _ in GRANT_FIELDS
        ],
        "indexes": [],
        "checks": [
            _in("entitlement_subject_kind", ("person", "group")),
            _in("entitlement_action", (*ACTIONS, "*")),
            _in("entitlement_resource_kind", RESOURCE_KINDS),
            _in("entitlement_effect", ("allow", "deny")),
        ],
        "foreignKeys": [],
        "policy": {
            "mode": "native-rls",
            "person": _rules("deny", "deny"),
            "batch": _rules("allow", "deny"),
        },
    }


def _parameter(name: str) -> dict[str, str]:
    return {"kind": "parameter", "parameter": name}


def _eq(element: str, parameter: str | None = None) -> dict[str, Any]:
    return {"op": "eq", "field": ref(element), "value": _parameter(parameter or element)}


def _read(
    command: str, parameters: tuple[str, ...], where: dict[str, Any], rows: int
) -> dict[str, Any]:
    return {
        "version": "umf.table-operation/0.1",
        "id": command,
        "parameters": [
            {"id": name, "field": ref("id" if name == "before_id" else name)} for name in parameters
        ],
        "consistency": "statement",
        "replay": "none",
        "body": {
            "kind": "read",
            "table": "comments",
            "fields": [ref(name) for name in (*PUBLIC_FIELDS, "payload")],
            "where": where,
            "orderBy": [
                {"field": ref("created_at"), "direction": "desc"},
                {"field": ref("id"), "direction": "desc"},
            ],
            **(
                {"result": "page", "cursorKey": "primary", "maxRows": rows}
                if rows > 1
                else {"result": "many", "maxRows": rows}
            ),
        },
    }


def _commands() -> list[dict[str, Any]]:
    context = [_eq("site"), _eq("resource"), _eq("anchor")]
    older = {
        "op": "or",
        "args": [
            {"op": "lt", "field": ref("created_at"), "value": _parameter("created_at")},
            {
                "op": "and",
                "args": [
                    _eq("created_at"),
                    {"op": "lt", "field": ref("id"), "value": _parameter("before_id")},
                ],
            },
        ],
    }
    inserted = [name for name, *_ in COMMENT_FIELDS if name not in {"subject", "created_at"}]
    return [
        _read("get_comment", ("site", "id"), {"op": "and", "args": [_eq("site"), _eq("id")]}, 1),
        _read("list_comments", ("site", "resource", "anchor"), {"op": "and", "args": context}, 51),
        _read(
            "list_comments_before",
            ("site", "resource", "anchor", "created_at", "before_id"),
            {"op": "and", "args": [*context, older]},
            51,
        ),
        {
            "version": "umf.table-operation/0.1",
            "id": "insert_comment",
            "parameters": [{"id": name, "field": ref(name)} for name in inserted],
            "consistency": "transaction",
            "replay": "caller-key-required",
            "body": {
                "kind": "insert",
                "table": "comments",
                "values": [
                    {"field": ref("subject"), "value": {"kind": "currentPrincipal"}},
                    *({"field": ref(name), "value": _parameter(name)} for name in inserted),
                ],
                "returning": [ref(name) for name in PUBLIC_FIELDS],
                "maxRows": 1,
            },
        },
    ]


def model() -> dict[str, Any]:
    comment_keys = [
        {"id": "primary", "name": "primary", "fields": [ref("id")], "primary": True},
        {
            "id": "context",
            "name": "context",
            "fields": [ref("id"), ref("site"), ref("resource"), ref("anchor")],
            "primary": False,
        },
    ]
    elements: list[dict[str, Any]] = [
        _field(name, scalar, nullable) for name, scalar, _, nullable in COMMENT_FIELDS
    ]
    elements.append(
        {
            "id": "Comment",
            "kind": "record",
            "name": "Comment",
            "members": [ref(name) for name, *_ in COMMENT_FIELDS],
            "keys": comment_keys,
            "extensions": {},
        }
    )
    elements += [_field(e, scalar, nullable) for e, _, scalar, _, nullable in GRANT_FIELDS]
    elements.append(
        {
            "id": "Entitlement",
            "kind": "record",
            "name": "Entitlement",
            "members": [ref(element) for element, *_ in GRANT_FIELDS],
            "keys": [
                {
                    "id": "primary",
                    "name": "primary",
                    "fields": [ref("entitlement_id")],
                    "primary": True,
                }
            ],
            "extensions": {},
        }
    )
    tables = {
        "profile": "postgresql18/0.1",
        "tables": [_comments_table(), _grants_table()],
        "seedSets": [],
        "commands": _commands(),
    }
    return {
        "umf": "0.10.0",
        "id": MODEL_ID,
        "title": "Concourse section comments",
        "vocabularies": {"umf.tables": {"version": "0.1.0"}},
        "modules": [
            {
                "id": MODULE,
                "namespace": MODEL_ID,
                "elements": elements,
                "extensions": {"umf.tables": tables},
            }
        ],
    }


def with_grants(document: dict[str, Any], grants: list[dict[str, str]]) -> dict[str, Any]:
    """An installation copy of the model whose one seed set holds the profile's grants."""
    copy = json.loads(json.dumps(document))
    rows = [
        {
            "table": "entitlements",
            "values": [
                {"field": ref(element), "value": {"string": grant[column]}}
                for element, column, *_ in GRANT_FIELDS
                if column != "expires_at"
            ],
        }
        for grant in grants
    ]
    copy["modules"][0]["extensions"]["umf.tables"]["seedSets"] = (
        [{"id": "installation-grants", "conflict": "error", "rows": rows}] if rows else []
    )
    return copy


def render() -> str:
    return json.dumps(model(), indent=1) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description="Write or check the Concourse UMF model")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    text = render()
    if args.check:
        if not MODEL_PATH.exists() or MODEL_PATH.read_text() != text:
            print(f"{MODEL_PATH.name} is stale; rebuild it", file=sys.stderr)
            sys.exit(1)
        print("UMF model matches its builder")
        return
    MODEL_PATH.write_text(text)


if __name__ == "__main__":
    main()
