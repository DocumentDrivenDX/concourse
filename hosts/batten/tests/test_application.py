import json
from pathlib import Path

import pytest
from batten.contracts import Actor, OperationCall

from concourse_batten.comments import (
    MAX_SAFE,
    CommentOperations,
    Refused,
    comment_id,
    iso,
    read_inputs,
)
from concourse_batten.local import load_profile
from concourse_batten.model import MODEL_PATH, model, render, with_grants

EXAMPLE = Path(__file__).parents[1] / "profile.example.json"


def test_model_file_matches_builder():
    assert MODEL_PATH.read_text() == render()


def test_portable_model_has_no_installation_grants():
    tables = model()["modules"][0]["extensions"]["umf.tables"]
    assert tables["seedSets"] == []
    grant = json.loads(EXAMPLE.read_text())["grants"][0]
    seeded = with_grants(model(), [grant])["modules"][0]["extensions"]["umf.tables"]
    assert [s["id"] for s in seeded["seedSets"]] == ["installation-grants"]
    assert tables["seedSets"] == []


def test_example_profile_loads():
    profile = load_profile(EXAMPLE.read_text())
    assert profile.sites == frozenset({"guide"})


@pytest.mark.parametrize(
    "change",
    [
        {"extra": True},
        {"sites": []},
        {"grants": []},
        {"groups": {"members": ["nobody"]}},
        {"port": 80},
    ],
)
def test_profile_fails_closed(change):
    document = {**json.loads(EXAMPLE.read_text()), **change}
    with pytest.raises(ValueError):
        load_profile(json.dumps(document))


def test_unknown_grant_subject_refused():
    document = json.loads(EXAMPLE.read_text())
    document["grants"][0]["subject"] = "undeclared"
    with pytest.raises(ValueError):
        load_profile(json.dumps(document))


def test_comment_id_is_a_stable_positive_safe_integer():
    first = comment_id("guide", "person-1", "4b0c1c1e-3d2a-4f5e-8a9b-0c1d2e3f4a5b")
    assert first == comment_id("guide", "person-1", "4b0c1c1e-3d2a-4f5e-8a9b-0c1d2e3f4a5b")
    assert 1 <= first <= MAX_SAFE
    assert first != comment_id("guide", "person-2", "4b0c1c1e-3d2a-4f5e-8a9b-0c1d2e3f4a5b")
    assert first != comment_id("second", "person-1", "4b0c1c1e-3d2a-4f5e-8a9b-0c1d2e3f4a5b")


def _call(operation, **inputs):
    return OperationCall(operation, inputs, Actor("person-1"), "a" * 32, "invoke")


def test_inputs_refuse_caller_authority_and_bounds():
    base = {
        "site": "guide",
        "resource": "r.md",
        "anchor": "a",
        "revision": "v1",
        "quote": "",
        "body": "hi",
        "request_id": "4b0c1c1e-3d2a-4f5e-8a9b-0c1d2e3f4a5b",
    }
    assert read_inputs(_call("add_comment", **base))["body"] == "hi"
    for change in (
        {"author": "Admin"},
        {"subject": "x"},
        {"body": " "},
        {"body": "x" * 4001},
        {"parent_id": 0},
        {"parent_id": True},
        {"request_id": "not-a-uuid"},
    ):
        with pytest.raises(Refused):
            read_inputs(_call("add_comment", **{**base, **change}))


async def test_locate_site_answers_from_the_installation():
    operations = CommentOperations(None, {}, sites=frozenset({"guide"}), labels={})  # type: ignore[arg-type]
    found = await operations.invoke(_call("locate_site", id="guide"))
    assert (found.status, found.result) == ("succeeded", {"id": "guide", "parent_id": None})
    assert (await operations.invoke(_call("locate_site", id="other"))).status == "not_found"


def test_timestamps_match_the_d1_shape():
    assert iso("2026-12-22T04:55:43.914568+00:00") == "2026-12-22T04:55:43.914Z"
