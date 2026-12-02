"""The task list in SKILL.md is generated from tasks.json. No network."""
import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / "skills/agentready-navigator/SKILL.md"
TASKS = ROOT / "skills/agentready-navigator/references/tasks.json"


class TaskIndexTest(unittest.TestCase):
    def test_skill_task_list_matches_tasks_json(self):
        run = subprocess.run([sys.executable, str(ROOT / "scripts/build_task_index.py"), "--check"],
                             capture_output=True, text=True)
        self.assertEqual(run.returncode, 0, run.stdout + run.stderr)

    def test_every_task_listed_once(self):
        text = SKILL.read_text(encoding="utf-8")
        for task in json.loads(TASKS.read_text(encoding="utf-8"))["tasks"]:
            self.assertEqual(text.count(f"- `{task['id']}` "), 1, task["id"])

    def test_hints_name_real_tasks(self):
        tasks = json.loads(TASKS.read_text(encoding="utf-8"))["tasks"]
        ids = {t["id"] for t in tasks}
        for task in tasks:
            for word in task.get("hint", "").replace(";", " ").replace(",", " ").split():
                if "-" in word and word.islower():
                    self.assertIn(word.strip(".:()"), ids, f"{task['id']} hint names {word}")

    def test_heldout_set_is_not_copied_into_aliases(self):
        held = json.loads((ROOT / "evals/route-heldout.json").read_text(encoding="utf-8"))["cases"]
        aliases = {a.casefold() for t in json.loads(TASKS.read_text(encoding="utf-8"))["tasks"] for a in t.get("aliases", [])}
        for case in held:
            for kind in ("plain", "indirect"):
                self.assertNotIn(case[kind].casefold(), aliases, case[kind])


if __name__ == "__main__":
    unittest.main()
