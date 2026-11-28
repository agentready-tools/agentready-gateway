"""Local intent discovery with optional next steps on AgentReady."""
import re
from .recommend import recommend, snapshot_tasks

ORIGIN = "https://agentready-tools.com"


def discover(query, existing_tool=False):
    from .__main__ import route
    if existing_tool:
        return route({}, "", True)
    if not isinstance(query, str) or not query.strip() or len(query) > 500:
        return {"status": "fallback", "reason": "empty-or-oversize", "url": ORIGIN + "/task.md"}
    q = " ".join(re.findall(r"[a-z0-9]+", query.casefold()))
    has = lambda pattern: bool(re.search(pattern, q))
    cases = []
    if has(r"\bpdf\b") and has(r"\btables?\b"):
        cases.append("pdf-tables")
    if has(r"\bplaywright\b") and has(r"\b(remote|hosted|cloud)\b"):
        cases.append("remote-playwright")
    if has(r"\b(research|researching)\b") and has(r"\b(delegate|delegated|external agent|research agent|callable agent)\b"):
        cases.append("delegate-research")
    if len(cases) > 1:
        return {"status": "fallback", "reason": "multiple-capabilities", "url": ORIGIN + "/task.md"}
    if cases:
        result = recommend(cases[0])
        result["live_verified"] = False
        result["next_discovery_url"] = result["task_url"]
        return result
    tasks, date = snapshot_tasks()
    result = route(tasks, query)
    result["snapshot_date"] = date
    result["live_verified"] = False
    result["next_discovery_url"] = result["url"]
    return result
