"""Constraint parsing and card filtering. No network."""
import unittest
from agentready_gateway.constraints import parse, judge
from agentready_gateway.discover import discover, search_terms


class ConstraintParseTest(unittest.TestCase):
    def test_negated_capability_is_not_requested(self):
        p = parse("Extract PDF text; no tables needed")
        self.assertIn("tables", p["negated"])
        self.assertNotIn("tables", p["positive"])

    def test_post_negation(self):
        p = parse("summarize the report, tables not required")
        self.assertIn("tables", p["negated"])

    def test_local_only_from_negated_hosting(self):
        self.assertTrue(parse("Run Playwright locally, no cloud or hosted services")["constraints"]["local_only"])
        self.assertTrue(parse("parse invoices offline")["constraints"]["local_only"])

    def test_keyless(self):
        self.assertTrue(parse("hosted browser with no API key")["constraints"]["keyless"])
        self.assertTrue(parse("weather, I don't want to sign up for an account")["constraints"]["keyless"])
        self.assertFalse(parse("hosted browser with an API key")["constraints"]["keyless"])

    def test_negation_stops_at_conjunction(self):
        p = parse("no tables and use remote Playwright")
        self.assertIn("tables", p["negated"])
        self.assertIn("playwright", p["positive"])

    def test_plain_request_has_no_constraints(self):
        self.assertFalse(any(parse("Extract structured tables from a PDF")["constraints"].values()))


class JudgeTest(unittest.TestCase):
    def test_unknown_auth_is_not_keyless(self):
        self.assertEqual(judge({"authentication": "not_verified"}, {"keyless": True})[0], "uncertain")

    def test_documented_key_is_excluded(self):
        self.assertEqual(judge({"authentication": "API key"}, {"keyless": True})[0], "excluded")

    def test_hosted_is_not_local(self):
        self.assertEqual(judge({"deployment": "hosted"}, {"local_only": True})[0], "excluded")
        self.assertEqual(judge({}, {"local_only": True})[0], "uncertain")

    def test_no_constraints_fits(self):
        self.assertEqual(judge({"authentication": "API key"}, {})[0], "fits")


class DiscoverConstraintTest(unittest.TestCase):
    def test_local_pdf_tables_has_no_hosted_fit(self):
        r = discover("Extract tables from a PDF locally")
        self.assertEqual(r["status"], "no_fit")
        self.assertEqual(r["candidates"], [])
        self.assertTrue(all("hosted" in " ".join(c["constraint_notes"]) for c in r["excluded"]))

    def test_keyless_hosted_browser_excludes_keyed_candidates(self):
        r = discover("Find a hosted Playwright browser with no API key")
        self.assertEqual(r["status"], "no_fit")
        self.assertEqual({c["slug"] for c in r["excluded"]}, {"browserless", "browserbase-mcp"})
        self.assertIn("/api/search?q=hosted+playwright+browser", r["next_discovery_url"])

    def test_keyless_with_unverified_candidate_needs_verification(self):
        r = discover("Extract PDF tables without an API key")
        self.assertEqual(r["status"], "needs_verification")
        self.assertEqual([c["slug"] for c in r["candidates"]], ["llamaparse"])

    def test_negated_tables_routes_to_text_extraction(self):
        r = discover("Extract PDF text; no tables needed")
        self.assertEqual((r["status"], r["task_id"]), ("route", "extract-pdf-text"))
        self.assertEqual(r["excluded_cards"], ["pdf-tables"])

    def test_keyless_action_exposed(self):
        r = discover("track parcel")
        self.assertTrue(r["keyless_action"].startswith("https://agentready-tools.com/do/track.json"))

    def test_mcp_and_free_filters_reach_search_url(self):
        r = discover("MCP server for web scraping, free tier")
        self.assertIn("has_mcp=true", r["next_discovery_url"])
        self.assertIn("free_tier=true", r["next_discovery_url"])

    def test_search_terms_drop_filler(self):
        self.assertEqual(search_terms("find a hosted playwright browser with"), "hosted playwright browser")


if __name__ == "__main__":
    unittest.main()
