import json
import unittest
from typing import Any
from unittest.mock import patch

from codex_review import BOT_ID, SUMMARY, check_head, evaluate

SHA = "a" * 40


def summary(**changes: Any) -> dict[str, Any]:
    review = dict(commit_sha=SHA, status="completed", has_unresolved_findings=False)
    state = json.dumps({"code_review": {**review, **changes}})
    return {
        "user": {"id": BOT_ID, "login": "chatgpt-codex-connector[bot]"},
        "body": f"{SUMMARY}\n<!-- codex-review-state:v1 {state} -->",
    }


class ReviewTests(unittest.TestCase):
    def test_status(self) -> None:
        for changes, expected in [
            ({}, "success"),
            ({"commit_sha": "b" * 40}, "pending"),
            ({"status": "running"}, "pending"),
            ({"status": "failed"}, "failure"),
            ({"has_unresolved_findings": True}, "failure"),
            ({"has_unresolved_findings": None}, "error"),
            ({"has_unresolved_findings": 0}, "error"),
        ]:
            with self.subTest(changes=changes):
                self.assertEqual(evaluate([summary(**changes)], SHA)[0], expected)

    def test_missing_or_untrusted_summary(self) -> None:
        forged = summary()
        forged["user"]["id"] = 1
        self.assertEqual(evaluate([], SHA)[0], "pending")
        self.assertEqual(evaluate([forged], SHA)[0], "pending")
        self.assertEqual(evaluate([summary(), summary()], SHA)[0], "error")
        malformed = {**summary(), "body": SUMMARY + "\n<!-- codex-review-state:v1 { -->"}
        self.assertEqual(evaluate([malformed], SHA)[0], "error")

    def test_all_prs_sharing_a_commit_require_review(self) -> None:
        with patch("codex_review.api", side_effect=[[[summary()]], [[]]]):
            self.assertEqual(check_head("owner/repo", SHA, [1, 2])[0], "pending")
        with patch("codex_review.api", return_value=[[], [summary()]]):
            self.assertEqual(check_head("owner/repo", SHA, [1, 2])[0], "success")
