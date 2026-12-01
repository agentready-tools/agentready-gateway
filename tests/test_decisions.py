import contextlib
import io
import json
import unittest
from unittest.mock import patch
from agentready_gateway import __main__ as gateway
from agentready_gateway.recommend import recommend, snapshot_tasks

class DecisionsTest(unittest.TestCase):
    def test_cards(self):
        for case_id in ("pdf-tables", "remote-playwright", "delegate-research"):
            with self.subTest(case_id=case_id):
                result = recommend(case_id)
                self.assertEqual(result["status"], "shortlist")
                self.assertTrue(result["discovery_only"])
                self.assertEqual(len(result["candidates"]), 2)
                for c in result["candidates"]:
                    self.assertFalse(c["execution_tested"])
                    self.assertEqual(c["pricing"], "not_verified")
                    self.assertEqual(c["limits"], "not_verified")
                    self.assertTrue(c["evidence"])
                    self.assertTrue(all(url.startswith("https://") for url in c["evidence"]))
    def test_unknown_card(self):
        self.assertEqual(recommend("missing")["status"], "fallback")
    def test_snapshot(self):
        tasks, date = snapshot_tasks()
        self.assertEqual(len(tasks), 78)
        self.assertEqual(date, "2026-12-01")
        for slug in tasks:
            r = gateway.route(tasks, slug)
            self.assertEqual(r["task_id"], slug)
            if slug == "get-stock-quote":
                self.assertNotIn("html_url", r)
                self.assertTrue(r["bundled_path"].endswith("local-tasks/get-stock-quote.md"))
                continue
            self.assertEqual(r["html_url"], "https://agentready-tools.com/task/" + slug)
    def test_offline_commands(self):
        with patch.object(gateway, "load_index", side_effect=AssertionError("network")):
            for args in (["recommend", "pdf-tables"], ["snapshot-route", "read PDF"]):
                with contextlib.redirect_stdout(io.StringIO()) as out:
                    self.assertEqual(gateway.main(args), 0)
                    data = json.loads(out.getvalue())
                if args[0] == "snapshot-route":
                    self.assertFalse(data["live_verified"])
                    self.assertEqual(data["task_id"], "extract-pdf-text")
                else:
                    self.assertEqual(data["status"], "shortlist")
    def test_ambiguous(self):
        tasks, _ = snapshot_tasks()
        self.assertEqual(gateway.route(tasks, "extract tables from PDF")["status"], "fallback")
        self.assertEqual(gateway.route(tasks, "weather forecast and currency conversion")["status"], "fallback")
