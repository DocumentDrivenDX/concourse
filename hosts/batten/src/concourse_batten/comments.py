"""CONTRACT-001 comment behavior over batten's table port.

The host has already verified the actor, checked its role and its `site` entitlement and
opened audit before `invoke` runs. This module never takes an author, subject or role from
the inputs: the subject is the batten principal and the label comes from the host profile.
"""

from __future__ import annotations

import hashlib
import json
import re
from collections.abc import AsyncGenerator, Mapping
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Any, cast

from batten.contracts import (
    ExecutionScope,
    Operation,
    OperationCall,
    OperationOutcome,
    Resource,
)
from batten.tables import TablePort

PAGE = 50
DECLARED = (
    Operation("locate_site", False),
    Operation(
        "list_comments",
        False,
        attributes=(("comment_resource", "resource"),),
        resource=Resource("site", "site", "read"),
    ),
    Operation(
        "add_comment",
        True,
        attributes=(("comment_resource", "resource"),),
        resource=Resource("site", "site", "comment"),
    ),
)
TABLE_COMMANDS = ("get_comment", "list_comments", "list_comments_before", "insert_comment")
ENTITLEMENTS: dict[str, object] = {
    "kinds": [{"id": "site", "resolve": "locate_site"}],
    "actions": ["read", "comment"],
}
INPUTS = {
    "locate_site": ({"id"}, set()),
    "list_comments": ({"site", "resource", "anchor"}, {"before"}),
    "add_comment": (
        {"site", "resource", "anchor", "revision", "quote", "body", "request_id"},
        {"parent_id"},
    ),
}
BOUNDS = {
    "site": 128,
    "resource": 512,
    "anchor": 512,
    "revision": 128,
    "quote": 500,
    "body": 4000,
    "request_id": 36,
    "id": 128,
}
CONTROL = re.compile(r"[\u0000-\u0008\u000b\u000c\u000e-\u001f]")
REQUEST_ID = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", re.IGNORECASE
)
MAX_SAFE = 2**53 - 1


class Refused(Exception):
    def __init__(self, status: str, code: str):
        super().__init__(code)
        self.status, self.code = status, code


def _text(name: str, value: object) -> str:
    empty = name == "quote"
    if (
        not isinstance(value, str)
        or (not empty and not value.strip())
        or len(value) > BOUNDS[name]
        or CONTROL.search(value)
    ):
        raise Refused("invalid", "invalid")
    return value.strip()


def _integer(value: object) -> int:
    if type(value) is not int or not 1 <= value <= MAX_SAFE:
        raise Refused("invalid", "invalid")
    return value


def read_inputs(call: OperationCall) -> dict[str, Any]:
    required, optional = INPUTS[call.operation]
    given = set(call.inputs)
    if not required <= given <= required | optional:
        raise Refused("invalid", "invalid")
    data: dict[str, Any] = {}
    for name, value in call.inputs.items():
        if name in {"before", "parent_id"}:
            data[name] = None if value is None else _integer(value)
        else:
            data[name] = _text(name, value)
    if "request_id" in data and not REQUEST_ID.fullmatch(data["request_id"]):
        raise Refused("invalid", "invalid")
    return data


def comment_id(site: str, subject: str, request_id: str) -> int:
    """A stable positive safe integer for one retry key of one person on one site."""
    digest = hashlib.sha256(f"concourse.comment/1\n{site}\n{subject}\n{request_id}".encode())
    return int.from_bytes(digest.digest()[:7], "big") % MAX_SAFE + 1


def payload(data: Mapping[str, Any]) -> str:
    fields = ("resource", "anchor", "revision", "quote", "body", "request_id", "parent_id")
    return json.dumps({name: data.get(name) for name in fields}, sort_keys=True)


def _string(value: str) -> dict[str, str]:
    return {"string": value}


def _int(value: int) -> dict[str, str]:
    return {"integerToken": str(value)}


def _timestamp(value: object) -> str:
    if isinstance(value, Mapping) and isinstance(value.get("timestamp"), str):
        value = value["timestamp"]
    if not isinstance(value, str):
        raise ValueError("unexpected timestamp shape")
    return value


def _number(value: object) -> int | None:
    if value is None:
        return None
    if isinstance(value, Mapping) and isinstance(value.get("integerToken"), str):
        return int(value["integerToken"])
    raise ValueError("unexpected integer shape")


def public(row: Mapping[str, object]) -> dict[str, object]:
    created = _timestamp(row["created_at"])
    return {
        "id": _number(row["id"]),
        "resource": row["resource"],
        "anchor": row["anchor"],
        "revision": row["revision"],
        "quote": row["quote"],
        "body": row["body"],
        "author": row["author"],
        "createdAt": iso(created),
        "parentId": _number(row["parent_id"]),
    }


def iso(value: str) -> str:
    """The same shape as the D1 profile's `Date.toISOString()`."""
    parsed = datetime.fromisoformat(value).astimezone(UTC)
    return parsed.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _rows(native: Mapping[str, object]) -> list[Mapping[str, object]]:
    table = cast(Mapping[str, object], native["table"])
    return cast(list[Mapping[str, object]], table["rows"])


NATIVE = {
    "DENIED": ("denied", "denied"),
    "INVALID": ("invalid", "invalid"),
    "INVALID_CURSOR": ("invalid", "invalid"),
    "PRECONDITION_FAILED": ("precondition_failed", "precondition_failed"),
    "WRITE_OUTCOME_UNKNOWN": ("uncertain", "original_outcome_unconfirmed"),
}


class CommentOperations:
    """A batten `Execution` for Concourse's comment operations on one installation."""

    def __init__(
        self,
        tables: TablePort,
        subjects: Mapping[str, str],
        *,
        sites: frozenset[str],
        labels: Mapping[str, str],
    ):
        self.tables, self.subjects = tables, subjects
        self.sites, self.labels = sites, labels

    def capabilities(self) -> Mapping[str, str]:
        return {}

    @asynccontextmanager
    async def open_request(self, scope: ExecutionScope) -> AsyncGenerator[None]:
        yield

    async def prepare(self) -> None:
        await self.tables.prepare()

    async def aclose(self) -> None:
        await self.tables.aclose()

    async def invoke(self, call: OperationCall, page_size: int | None = None) -> OperationOutcome:
        invocation = call.key or ""
        try:
            if call.operation not in INPUTS or call.phase != "invoke":
                raise Refused("invalid", "invalid")
            data = read_inputs(call)
            if call.operation == "locate_site":
                return self._locate(data["id"], invocation)
            if call.operation == "list_comments":
                return OperationOutcome("succeeded", invocation, await self._list(call, data))
            if call.key is None:
                raise Refused("invalid", "original_invocation_key_required")
            return OperationOutcome("succeeded", invocation, await self._add(call, data))
        except Refused as refused:
            return OperationOutcome(refused.status, invocation, {}, refused.code)

    def _locate(self, site: str, invocation: str) -> OperationOutcome:
        """The resolve query of the `site` kind answers from the installation, not the caller."""
        if site not in self.sites:
            return OperationOutcome("not_found", invocation, {}, "not_found")
        return OperationOutcome("succeeded", invocation, {"id": site, "parent_id": None})

    async def _execute(
        self,
        call: OperationCall,
        command: str,
        inputs: Mapping[str, object],
        *,
        mutation: bool = False,
    ) -> Mapping[str, object]:
        native = await self.tables.execute(
            call.actor,
            command,
            dict(inputs),
            key=call.key if mutation else None,
            phase="invoke",
            mutation=mutation,
            cursor=None,
            size=None,
        )
        return cast(Mapping[str, object], native)

    async def _read(
        self, call: OperationCall, command: str, inputs: Mapping[str, object]
    ) -> list[Mapping[str, object]]:
        native = await self._execute(call, command, inputs)
        if "error" in native:
            code = cast(Mapping[str, object], native["error"]).get("code")
            raise Refused(*NATIVE.get(str(code), ("unavailable", "provider_unavailable")))
        return _rows(native)

    async def _get(
        self, call: OperationCall, site: str, comment: int
    ) -> Mapping[str, object] | None:
        rows = await self._read(call, "get_comment", {"site": _string(site), "id": _int(comment)})
        return rows[0] if rows else None

    async def _list(self, call: OperationCall, data: Mapping[str, Any]) -> dict[str, object]:
        site = data["site"]
        context = {name: _string(data[name]) for name in ("site", "resource", "anchor")}
        before = data.get("before")
        if before is None:
            rows = await self._read(call, "list_comments", context)
        else:
            cursor = await self._get(call, site, before)
            if cursor is None or any(cursor[n] != data[n] for n in ("resource", "anchor")):
                raise Refused("invalid", "invalid_cursor")
            rows = await self._read(
                call,
                "list_comments_before",
                {
                    **context,
                    "created_at": {"timestamp": _timestamp(cursor["created_at"])},
                    "before_id": _int(before),
                },
            )
        page = [public(row) for row in rows[:PAGE]]
        page.reverse()
        more = len(rows) > PAGE
        return {"comments": page, "next": page[0]["id"] if more and page else None}

    async def _add(self, call: OperationCall, data: Mapping[str, Any]) -> dict[str, object]:
        site = data["site"]
        identity = comment_id(site, call.actor.subject, data["request_id"])
        label = self.labels.get(call.actor.subject)
        if not label:
            raise Refused("denied", "no_author_label")
        stored = payload(data)
        inputs: dict[str, object] = {
            "id": _int(identity),
            "site": _string(site),
            "payload": _string(stored),
            **{n: _string(data[n]) for n in ("resource", "anchor", "revision", "quote", "body")},
            "author": _string(label),
            "parent_id": None if data.get("parent_id") is None else _int(data["parent_id"]),
        }
        native = await self._execute(call, "insert_comment", inputs, mutation=True)
        if "error" not in native:
            table = cast(Mapping[str, object], native["table"])
            status = table.get("status")
            if table.get("durability") != "committed" or status not in {"applied", "recovered"}:
                raise Refused("uncertain", "original_outcome_unconfirmed")
            if status == "applied":
                result = cast(Mapping[str, Any], table["result"])
                return {"comment": public(result["items"][0]["rows"][0]), "replay": False}
            return await self._replayed(call, site, identity, stored)
        code = str(cast(Mapping[str, object], native["error"]).get("code"))
        if code == "CONFLICT":
            # The insert names a parent in the same site, resource and anchor. A missing one
            # violates that foreign key; an existing one means a stable-id collision.
            parent = data.get("parent_id")
            if parent is not None:
                found = await self._get(call, site, parent)
                if found is None or any(found[n] != data[n] for n in ("resource", "anchor")):
                    raise Refused("not_found", "unknown_parent")
            raise Refused("unavailable", "identifier_collision")
        if code == "BUSY":
            # batten reports a retry key reused with other inputs as BUSY. The stored
            # payload of the row this key names tells a changed retry from an outage.
            return await self._replayed(call, site, identity, stored)
        raise Refused(*NATIVE.get(code, ("unavailable", "provider_unavailable")))

    async def _replayed(
        self, call: OperationCall, site: str, identity: int, stored: str
    ) -> dict[str, object]:
        row = await self._get(call, site, identity)
        if row is None:
            raise Refused("unavailable", "original_outcome_unconfirmed")
        if row["payload"] != stored:
            raise Refused("precondition_failed", "retry_key_conflict")
        return {"comment": public(row), "replay": True}
