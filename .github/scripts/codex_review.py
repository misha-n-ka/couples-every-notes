"""Publish a commit status from the Codex connector's PR summary."""

import json
import os
import re
import subprocess
from typing import Any

BOT_ID = 199175422
SUMMARY = "<!-- codex-pull-request-review-summary -->"


def evaluate(comments: list[dict[str, Any]], sha: str) -> tuple[str, str]:
    summaries = [
        item["body"].strip()
        for item in comments
        if item["user"]["id"] == BOT_ID
        and item["user"]["login"] == "chatgpt-codex-connector[bot]"
        and (item.get("body") or "").strip().startswith(SUMMARY)
    ]
    if not summaries:
        return "pending", "Waiting for a Codex review summary"
    if len(summaries) != 1:
        return "error", "Ambiguous Codex review summaries"
    states = re.findall(r"^<!-- codex-review-state:v1 (.+) -->$", summaries[0], re.M)
    invalid = ("error", "Unsupported Codex review format")
    if len(states) != 1:
        return invalid
    try:
        review = json.loads(states[0])["code_review"]
        if review["commit_sha"] != sha:
            return "pending", "Waiting for Codex to review the latest commit"
        if review["status"] == "running":
            return "pending", "Codex review in progress"
        if review["status"] != "completed":
            return "failure", "Codex review did not complete"
        unresolved = review["has_unresolved_findings"]
    except (ValueError, KeyError, TypeError):
        return invalid
    if unresolved is True:
        return "failure", "Codex reported unresolved findings"
    if unresolved is not False:
        return invalid
    return "success", "Codex review completed without unresolved findings"


def api(endpoint: str, *args: str) -> Any:
    result = subprocess.run(
        ["gh", "api", endpoint, *args], check=True,
        stdout=subprocess.PIPE, text=True, timeout=60,
    )
    return json.loads(result.stdout)


def list_items(endpoint: str) -> list[dict[str, Any]]:
    pages = api(endpoint, "--paginate", "--slurp")
    return [item for page in pages for item in page]


def check_head(repo: str, sha: str, numbers: list[int]) -> tuple[str, str]:
    for number in numbers:
        comments = list_items(f"repos/{repo}/issues/{number}/comments?per_page=100")
        state, message = evaluate(comments, sha)
        if state != "success":
            return state, f"PR #{number}: {message}"
    return "success", "Codex review completed without unresolved findings"


def main() -> None:
    repo = os.environ["GITHUB_REPOSITORY"]
    sha = os.environ["HEAD_SHA"]

    def publish(state: str, message: str) -> None:
        print(f"{sha}: {state} - {message}")
        api(
            f"repos/{repo}/statuses/{sha}", "-f", "context=codex-review",
            "-f", f"state={state}", "-f", f"description={message}",
            "-f", f"target_url={os.environ['GITHUB_SERVER_URL']}/{repo}/actions/runs/{os.environ['GITHUB_RUN_ID']}",
        )

    try:
        # A commit status is shared by every PR with the same head.
        pulls = list_items(f"repos/{repo}/pulls?base=main&state=open&per_page=100")
        numbers = [pr["number"] for pr in pulls if pr["head"]["sha"] == sha]
        if not numbers:
            return
        publish("pending", "Checking Codex review")
        state, message = check_head(repo, sha, numbers)
    except (subprocess.SubprocessError, ValueError, KeyError, TypeError):
        publish("error", "Could not read Codex review")
        raise
    publish(state, message)


if __name__ == "__main__":
    main()
