"""Offline, evidence-linked decision cards. No network or execution."""
import json
from pathlib import Path

REFERENCE = Path(__file__).resolve().parents[1] / "skills" / "agentready-navigator" / "references"

def recommend(case_id):
    data = json.loads((REFERENCE / "playbooks.json").read_text(encoding="utf-8"))
    for case in data["playbooks"]:
        if case["id"] == case_id:
            return {
                "status": "shortlist",
                "reviewed_at": data["reviewed_at"],
                "evidence_status": data["evidence_status"],
                "discovery_only": True,
                **case,
                "task_url": "https://agentready-tools.com/task/" + case["task_id"] + ".md",
                "html_url": "https://agentready-tools.com/task/" + case["task_id"],
            }
    return {"status": "fallback", "reason": "no curated decision card", "url": "https://agentready-tools.com/task.md"}

def keyless_actions():
    data = json.loads((REFERENCE / "tasks.json").read_text(encoding="utf-8"))
    return {t["id"]: t["keyless_action"] for t in data["tasks"] if t.get("keyless_action")}

def snapshot_tasks():
    data = json.loads((REFERENCE / "tasks.json").read_text(encoding="utf-8"))
    return {t["id"]: t["label"] for t in data["tasks"]}, data["snapshot_date"]


def snapshot_aliases():
    """Aliases from the same task index the JS helper reads, so both routes match alike."""
    data = json.loads((REFERENCE / "tasks.json").read_text(encoding="utf-8"))
    return {t["id"]: tuple(t.get("aliases") or ()) for t in data["tasks"]}


def bundled_task_ids():
    """Tasks that ship a local Start here page and have no live AgentReady page yet."""
    data = json.loads((REFERENCE / "tasks.json").read_text(encoding="utf-8"))
    return {t["id"] for t in data["tasks"] if t.get("bundled_only") is True}
