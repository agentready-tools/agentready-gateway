import unittest
from unittest.mock import patch
from agentready_gateway.discover import discover


class JourneyTest(unittest.TestCase):
    def test_natural_intents(self):
        cases = [
            ("I need a remote browser API that supports native Playwright", "remote-playwright"),
            ("delegate web research with citations", "delegate-research"),
            ("extract structured tables from a scanned PDF", "pdf-tables"),
        ]
        for query, case in cases:
            with self.subTest(case=case):
                result = discover(query)
                self.assertEqual(result["id"], case)
                self.assertFalse(result["live_verified"])
                self.assertTrue(result["next_discovery_url"].startswith("https://agentready-tools.com/task/"))
                self.assertTrue(all(c["agentready_url"].startswith("https://agentready-tools.com/tools/") for c in result["candidates"]))

    def test_existing_tool(self):
        with patch("agentready_gateway.discover.recommend", side_effect=AssertionError("unexpected lookup")):
            self.assertEqual(discover("remote Playwright", True)["status"], "use-existing-tool")

    def test_ambiguous(self):
        self.assertEqual(discover("remote Playwright and extract PDF tables")["reason"], "multiple-capabilities")

    def test_unknown(self):
        result = discover("find scientific papers with open access full text")
        self.assertEqual(result["status"], "fallback")
        # 0.3: an unmatched intent goes straight to one bounded search hop with
        # generic terms; the task index stays available as the semantic fallback.
        self.assertEqual(result["next_discovery_url"],
                         "https://agentready-tools.com/api/search?q=scientific+papers+open+access+full+text&limit=5")
        self.assertEqual(result["task_index_url"], "https://agentready-tools.com/task.md")

    def test_existing_route(self):
        result = discover("track parcel")
        self.assertEqual(result["task_id"], "track-parcel")
        self.assertFalse(result["live_verified"])
