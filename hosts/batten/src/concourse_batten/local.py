"""Concourse on batten's local host: fabricated people, loopback only, never production."""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import re
from dataclasses import dataclass
from functools import partial
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any, cast

from batten.asgi import AppListing
from batten.contracts import ArtifactRef
from batten.hosting.local import LocalApplication, LocalRuntime, LocalSettings

from .comments import DECLARED, ENTITLEMENTS, TABLE_COMMANDS, CommentOperations
from .model import ACTIONS, RESOURCE_KINDS, model, with_grants

HERE = Path(__file__).resolve().parent
SLUG = "concourse"
NAME = re.compile(r"^[a-z0-9][a-z0-9._-]{0,63}$")
PROFILE_KEYS = {"port", "sites", "people", "groups", "grants"}
GRANT_KEYS = {"id", "subject_kind", "subject", "action", "resource_kind", "resource_id", "effect"}


@dataclass(frozen=True)
class Profile:
    port: int
    sites: frozenset[str]
    people: dict[str, str]
    groups: dict[str, list[str]]
    grants: list[dict[str, str]]


def _names(value: object, label: str) -> list[str]:
    if not isinstance(value, list) or any(
        not isinstance(v, str) or not NAME.fullmatch(v) for v in value
    ):
        raise ValueError(f"invalid {label}")
    names = cast(list[str], value)
    if len(set(names)) != len(names):
        raise ValueError(f"duplicate {label}")
    return names


def _grant(value: object, people: dict[str, str], groups: dict[str, list[str]]) -> dict[str, str]:
    if not isinstance(value, dict) or set(value) != GRANT_KEYS:
        raise ValueError("invalid grant")
    grant = cast(dict[str, object], value)
    if any(not isinstance(v, str) or not v for v in grant.values()):
        raise ValueError("invalid grant")
    known = people if grant["subject_kind"] == "person" else groups
    if (
        grant["subject_kind"] not in {"person", "group"}
        or grant["subject"] not in known
        or grant["action"] not in {*ACTIONS, "*"}
        or grant["resource_kind"] not in RESOURCE_KINDS
        or grant["effect"] not in {"allow", "deny"}
    ):
        raise ValueError("invalid grant")
    return cast(dict[str, str], grant)


def _people(value: object) -> dict[str, str]:
    if not isinstance(value, dict) or not value:
        raise ValueError("invalid people")
    people: dict[str, str] = {}
    for subject, label in cast(dict[str, object], value).items():
        if not NAME.fullmatch(subject) or not isinstance(label, str) or not 0 < len(label) <= 80:
            raise ValueError("invalid person")
        people[subject] = label
    return people


def _groups(value: object, people: dict[str, str]) -> dict[str, list[str]]:
    if not isinstance(value, dict):
        raise ValueError("invalid groups")
    groups = {}
    for group, members in cast(dict[str, object], value).items():
        listed = _names(members, "group members")
        if not NAME.fullmatch(group) or any(m not in people for m in listed):
            raise ValueError("invalid group")
        groups[group] = listed
    return groups


def load_profile(raw: str) -> Profile:
    """Fail closed on unknown keys, empty lists and references to undeclared people."""
    value: object = json.loads(raw)
    if not isinstance(value, dict) or set(value) != PROFILE_KEYS:
        raise ValueError("invalid local profile keys")
    document = cast(dict[str, Any], value)
    port = document["port"]
    if type(port) is not int or not 1024 <= port <= 65535:
        raise ValueError("invalid port")
    sites = _names(document["sites"], "sites")
    people = _people(document["people"])
    groups = _groups(document["groups"], people)
    if not isinstance(document["grants"], list):
        raise ValueError("invalid grants")
    grants = [_grant(g, people, groups) for g in cast(list[object], document["grants"])]
    if not sites or not grants:
        raise ValueError("a profile with no sites or no grants admits nobody")
    return Profile(port, frozenset(sites), people, groups, grants)


def application(profile: Profile, model_path: Path) -> LocalApplication:
    operations = [op.id for op in DECLARED] + [f"tables.{c}" for c in TABLE_COMMANDS]
    people = {
        subject: {"profile": {"name": label}, "operations": operations}
        for subject, label in profile.people.items()
    }
    natives = {subject: f"concourse_p{n}" for n, subject in enumerate(sorted(profile.people))}
    group_roles = {group: f"concourse_g{n}" for n, group in enumerate(sorted(profile.groups))}
    digest = hashlib.sha256(model_path.read_bytes())
    for source in ("comments.py", "local.py", "model.py"):
        digest.update((HERE / source).read_bytes())
    return LocalApplication(
        AppListing(SLUG, "Concourse", "Section comments on a publication.", "thumbnail.svg"),
        ArtifactRef("concourse.comments", digest.hexdigest()),
        model_path,
        HERE / "assets",
        DECLARED,
        people,
        natives,
        profile.groups,
        {
            "module": "concourse",
            "schema": "concourse_app",
            "ownerRole": "concourse_owner",
            "personRole": "concourse_person",
            "batchRole": "concourse_batch",
            "groupRoles": group_roles,
        },
        partial(CommentOperations, sites=profile.sites, labels=dict(profile.people)),
        entitlements=ENTITLEMENTS,
    )


def settings(profile: Profile, data: Path) -> LocalSettings:
    return LocalSettings(
        data,
        port=profile.port,
        max_concurrency=8,
        timeout_seconds=30.0,
        max_body_bytes=16384,
        max_sessions=256,
        session_ttl_seconds=3600.0,
    )


async def run(command: str, profile_path: Path, data: Path) -> None:
    profile = load_profile(await asyncio.to_thread(profile_path.read_text))
    with TemporaryDirectory(prefix="concourse-model-") as temp:
        model_path = Path(temp) / "concourse.umf.json"
        installed = with_grants(model(), profile.grants)
        model_path.write_text(json.dumps(installed, indent=1) + "\n")
        runtime = LocalRuntime(application(profile, model_path), settings(profile, data.resolve()))
        if command == "init":
            await runtime.initialize()
            print("Initialized a fabricated local Concourse store.", flush=True)
            return
        await runtime.open()
        try:
            print(f"Concourse on batten: http://127.0.0.1:{profile.port}/apps/{SLUG}/", flush=True)
            await runtime.serve()
        finally:
            await runtime.aclose()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Concourse comments on batten's local host (fabricated identities only)"
    )
    parser.add_argument("command", choices=["init", "serve"])
    parser.add_argument("--profile", type=Path, required=True)
    parser.add_argument("--data", type=Path, required=True)
    args = parser.parse_args()
    asyncio.run(run(args.command, args.profile, args.data))


if __name__ == "__main__":
    main()
