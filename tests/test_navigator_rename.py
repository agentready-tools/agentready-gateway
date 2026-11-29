"""Rename and compatibility checks. No network."""
import io
import re
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

import agentready_gateway
import agentready_navigator
from agentready_gateway.recommend import REFERENCE

ROOT = Path(__file__).resolve().parents[1]
SKILL_DIR = ROOT / "skills" / "agentready-navigator"
SKILL = (SKILL_DIR / "SKILL.md").read_text(encoding="utf-8")


class NavigatorRenameTest(unittest.TestCase):
    def test_canonical_skill_folder_and_frontmatter(self):
        self.assertTrue((SKILL_DIR / "SKILL.md").is_file())
        self.assertTrue((SKILL_DIR / "references" / "tasks.json").is_file())
        self.assertTrue((SKILL_DIR / "scripts" / "get-route.mjs").is_file())
        self.assertFalse((ROOT / "skills" / "agentready-gateway").exists())
        self.assertRegex(SKILL, r"(?m)^name:\s*agentready-navigator\s*$")
        self.assertIn("# AgentReady Navigator", SKILL)
        self.assertNotRegex(SKILL, r"(?m)^name:\s*agentready-gateway\s*$")

    def test_recommend_references_new_skill_folder(self):
        self.assertEqual(REFERENCE, SKILL_DIR / "references")
        self.assertTrue((REFERENCE / "playbooks.json").is_file())

    def test_python_module_name_preserved_and_alias_delegates(self):
        self.assertEqual(agentready_navigator.__version__, agentready_gateway.__version__)
        self.assertEqual(agentready_gateway.__version__, "0.2.0")
        from agentready_navigator.__main__ import main as alias_main
        from agentready_gateway.__main__ import main as original_main
        self.assertIs(alias_main, original_main)
        with patch("agentready_gateway.__main__.load_index", side_effect=AssertionError("network")):
            with redirect_stdout(io.StringIO()) as out:
                self.assertEqual(alias_main(["discover", "--existing-tool"]), 0)
        self.assertIn("use-existing-tool", out.getvalue())

    def test_skill_does_not_treat_cli_as_semantic_classifier(self):
        self.assertIn("optional CLI is not a semantic classifier", SKILL)
        self.assertIn("hard requirement", SKILL.lower().replace("hard-requirement", "hard requirement"))
        self.assertIn("Unknown authentication is not keyless", SKILL)
        self.assertIn("CDP is not native Playwright", SKILL)

    def test_user_agents_unchanged(self):
        helper = (SKILL_DIR / "scripts" / "get-route.mjs").read_text(encoding="utf-8")
        main = (ROOT / "agentready_gateway" / "__main__.py").read_text(encoding="utf-8")
        self.assertIn('User-Agent":"AgentReadyGateway/0.2"', helper.replace(" ", ""))
        self.assertIn('"User-Agent": "AgentReadyGateway/0.1"', main)
        self.assertNotIn("AgentReadyNavigator", helper)
        self.assertNotIn("AgentReadyNavigator", main)
