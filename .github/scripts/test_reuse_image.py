from __future__ import annotations

import unittest
from unittest.mock import patch

from reuse_image import candidate


class ReuseTest(unittest.TestCase):
    def setUp(self) -> None:
        self.run = {
            "id": 42,
            "event": "pull_request",
            "conclusion": "success",
            "head_sha": "head",
            "head_repository": {"full_name": "org/repo"},
            "path": ".github/workflows/ci.yml",
            "pull_requests": [{"number": 29}],
        }
        self.receipt = {
            "name": f"Tested image 28 base tree 123 sha256:{'a' * 64} {'b' * 64}",
            "conclusion": "success",
        }
        self.jobs = [
            {"name": name, "conclusion": "success"}
            for name in ("checks", "build", "e2e (guest)", "e2e (flows)")
        ]
        self.jobs.append({
            "name": "ci-gate", "conclusion": "success", "steps": [self.receipt]
        })

    def lookup(self) -> dict[str, str] | None:
        responses = [
            {"parents": [{"sha": "base"}, {"sha": "head"}], "tree": {"sha": "tree"}},
            {"tree": {"sha": "tree"}},
            {"workflow_runs": [self.run]},
            [{
                "number": 28, "merged_at": "today", "merge_commit_sha": "merge",
                "head": {"sha": "head", "repo": {"full_name": "org/repo"}},
                "base": {"ref": "main"},
            }],
            {"jobs": self.jobs},
        ]
        with patch("reuse_image.api", side_effect=responses):
            return candidate("org/repo", "merge", "base")

    def test_merged_pr_even_when_branch_has_another_pr(self) -> None:
        self.assertEqual(self.lookup(), {
            "run_id": "42", "artifact_id": "123",
            "image_id": "sha256:" + "a" * 64, "checksum": "b" * 64,
        })

    def test_untrusted_or_failed_run(self) -> None:
        for change in (
            {"event": "push"}, {"conclusion": "failure"}, {"head_sha": "old"},
            {"head_repository": {"full_name": "fork/repo"}}, {"path": "other.yml"},
        ):
            with self.subTest(change=change), patch.dict(self.run, change):
                self.assertIsNone(self.lookup())

    def test_reject_changed_pr_base_tree_or_invalid_metadata(self) -> None:
        name = self.receipt["name"]
        for field in ("28", "base", "tree", "123", "sha256", "b" * 64):
            self.receipt["name"] = name.replace(field, "different")
            self.assertIsNone(self.lookup())

    def test_missing_receipt_or_failed_suite(self) -> None:
        self.jobs[2]["conclusion"] = "skipped"
        self.assertIsNone(self.lookup())
        self.jobs[2]["conclusion"] = "success"
        self.jobs[-1]["steps"] = []
        self.assertIsNone(self.lookup())
