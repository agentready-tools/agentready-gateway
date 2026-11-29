"""Benchmark spec sanity and offline harness run. No network."""
import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class BenchmarkTest(unittest.TestCase):
    def test_spec_is_valid(self):
        tasks = json.loads((ROOT / "benchmark" / "tasks.json").read_text())["tasks"]
        known = {t["id"] for t in json.loads((ROOT / "skills" / "agentready-navigator" / "references" / "tasks.json").read_text())["tasks"]}
        self.assertTrue(20 <= len(tasks) <= 30)
        self.assertEqual(len({t["id"] for t in tasks}), len(tasks))
        for t in tasks:
            e = t["expected"]
            self.assertIn(e["rung"], {"keyless", "task", "card", "search", "no_fit"})
            if e["task_id"]:
                self.assertIn(e["task_id"], known, t["id"])
            if e["rung"] in ("search", "no_fit"):
                self.assertTrue(e["search_terms"])
            self.assertTrue(t["demand_signal"])

    def test_offline_harness_runs_with_recorded_sizes(self):
        run = subprocess.run([sys.executable, "-B", str(ROOT / "benchmark" / "harness.py")],
                             capture_output=True, text=True, timeout=60, check=True)
        summary = json.loads(run.stdout)["summary"]
        self.assertEqual(summary["missing_sizes"], [])
        self.assertLess(summary["skill_hops"], summary["baseline_hops"])


if __name__ == "__main__":
    unittest.main()
