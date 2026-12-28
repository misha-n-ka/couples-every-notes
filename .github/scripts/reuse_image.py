"""Find the immutable artifact tested by the merged PR, or fall back to full CI."""

from __future__ import annotations

import json
import re
import subprocess
import sys
from typing import Any


def api(path: str) -> Any:
    command = ["gh", "api", "repos/{owner}/{repo}/" + path]
    return json.loads(subprocess.check_output(command, timeout=15))


def candidate(repo: str, sha: str, before: str) -> dict[str, str] | None:
    merge = api(f"git/commits/{sha}")
    parents = [parent["sha"] for parent in merge["parents"]]
    if len(parents) != 2 or parents[0] != before:
        return None
    head = parents[1]
    tree = merge["tree"]["sha"]
    # Only promote a reviewed head whose files also match the final main tree.
    if api(f"git/commits/{head}")["tree"]["sha"] != tree:
        return None
    runs = api(
        f"actions/workflows/ci.yml/runs?event=pull_request&head_sha={head}&per_page=1"
    )
    if not runs["workflow_runs"]:
        return None
    run = runs["workflow_runs"][0]
    if not (
        run["event"] == "pull_request"
        and run["conclusion"] == "success"
        and run["head_sha"] == head
        and run["head_repository"]["full_name"] == repo
        and run["path"] == ".github/workflows/ci.yml"
    ):
        return None
    # A branch can already point at a new PR when main CI starts.
    merged = [
        pr["number"]
        for pr in api(f"commits/{sha}/pulls")
        if pr["merged_at"]
        and pr["merge_commit_sha"] == sha
        and pr["base"]["ref"] == "main"
        and pr["head"]["sha"] == head
        and pr["head"]["repo"]["full_name"] == repo
    ]
    if len(merged) != 1:
        return None
    jobs = api(f"actions/runs/{run['id']}/jobs")["jobs"]
    passed = {job["name"] for job in jobs if job["conclusion"] == "success"}
    if not {"checks", "build", "e2e (guest)", "e2e (flows)", "ci-gate"} <= passed:
        return None
    # Bind the download to build outputs recorded by GitHub, not PR-supplied files.
    receipts = [
        step["name"]
        for job in jobs
        if job["name"] == "ci-gate"
        for step in job["steps"]
        if step["conclusion"] == "success"
        and step["name"].startswith("Tested image ")
    ]
    if len(receipts) != 1:
        return None
    match = re.fullmatch(
        f"Tested image {merged[0]} {before} {tree} "
        r"([1-9][0-9]*) (sha256:[a-f0-9]{64}) ([a-f0-9]{64})",
        receipts[0],
    )
    if not match:
        return None
    artifact, image, checksum = match.groups()
    return {
        "run_id": str(run["id"]),
        "artifact_id": artifact,
        "image_id": image,
        "checksum": checksum,
    }


if __name__ == "__main__":
    try:
        result = candidate(*sys.argv[1:])
    except (subprocess.SubprocessError, OSError, ValueError, KeyError, TypeError):
        result = None
    if result:
        for key, value in result.items():
            print(f"{key}={value}")
    else:
        print("No matching verified PR build. Running full CI.", file=sys.stderr)
