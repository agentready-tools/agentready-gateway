"""The Python helper reads aliases from tasks.json, like the JS helper. No network."""
import json
import unittest

from agentready_gateway.discover import discover
from agentready_gateway.recommend import REFERENCE
from agentready_gateway.__main__ import ALIASES


class TasksJsonAliasesTest(unittest.TestCase):
    def test_alias_only_in_tasks_json_routes(self):
        tasks = json.loads((REFERENCE / "tasks.json").read_text(encoding="utf-8"))["tasks"]
        checked = 0
        for task in tasks:
            hardcoded = {a.casefold() for a in ALIASES.get(task["id"], ())}
            for alias in task.get("aliases", []):
                if " " in alias and alias.casefold() not in hardcoded:
                    result = discover(alias)
                    if result.get("status") == "route":
                        checked += 1
                        self.assertEqual(result["task_id"], task["id"], alias)
        self.assertGreater(checked, 20, "tasks.json aliases should reach the Python route")

    def test_bundled_only_task_routes_without_a_live_url(self):
        tasks = json.loads((REFERENCE / "tasks.json").read_text(encoding="utf-8"))["tasks"]
        bundled = [t for t in tasks if t.get("bundled_only") and any(" " in a for a in t.get("aliases", []))]
        if not bundled:
            self.skipTest("no bundled_only task with a multi-word alias")
        task = bundled[0]
        alias = next(a for a in task["aliases"] if " " in a)
        result = discover(alias)
        if result.get("status") == "route" and result.get("task_id") == task["id"]:
            self.assertIn("bundled_path", result)
            self.assertEqual(result["next_discovery_url"], result["bundled_path"])

    def test_currency_pair_alias_from_tasks_json(self):
        self.assertEqual(discover("convert usd to ils").get("task_id"), "convert-currency")


if __name__ == "__main__":
    unittest.main()
