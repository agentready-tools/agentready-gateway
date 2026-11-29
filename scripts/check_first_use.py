#!/usr/bin/env python3
"""Offline CLI acceptance probe for Navigator 0.2+ (not an installed-agent test).

Run from any checkout: python3 scripts/check_first_use.py --repo /path/to/candidate
The target checkout must contain the discover command. No vendor execution.
Exit 1 on unmet acceptance cases; a shortlist does not establish task completion.
The negation, local-only and keyless-only cases passed from 0.3.0 via a general
constraint parser; do not weaken the cases or treat the CLI as a semantic classifier.
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

# Each case has a stable ID, a generic prompt, permitted result statuses,
# and an optional required task/card ID. Constraint cases are proposed gates,
# not claims about current support.
CASES = [
    ("pdf-tables", "Extract structured tables from a PDF", {"shortlist"}, "pdf-tables", False),
    ("remote-browser", "I need a hosted browser with native Playwright", {"shortlist"}, "remote-playwright", False),
    ("delegation", "Delegate web research with citations", {"shortlist"}, "delegate-research", False),
    ("parcel", "Track package", {"route", "shortlist"}, "track-parcel", False),
    ("unknown", "Find a quantum banana harmonizer", {"fallback", "no_fit", "needs_verification"}, None, False),
    ("ambiguous", "Extract PDF tables and use remote Playwright", {"fallback", "needs_verification"}, None, False),
    ("native-bypass", "Extract structured tables from a PDF", {"use-existing-tool", "use_existing_tool"}, None, True),
    ("negated-tables", "Extract PDF text; no tables needed", {"route", "fallback", "needs_verification"}, None, False),
    ("local-only", "Run Playwright locally, no cloud or hosted services", {"route", "fallback", "no_fit", "needs_verification"}, None, False),
    ("keyless-only", "Find a hosted Playwright browser with no API key", {"fallback", "no_fit", "needs_verification"}, None, False),
]


def check(repo, case):
    ident, prompt, statuses, target, existing = case
    command = [sys.executable, "-B", "-m", "agentready_gateway", "discover", prompt]
    if existing:
        command.append("--existing-tool")
    try:
        run = subprocess.run(command, cwd=repo, capture_output=True, text=True,
                             timeout=15, check=False)
        if run.returncode:
            return {"case": ident, "pass": False, "error": "CLI exit " + str(run.returncode)}
        data = json.loads(run.stdout)
        if not isinstance(data, dict):
            raise ValueError("expected JSON object")
    except (OSError, ValueError, subprocess.TimeoutExpired) as exc:
        return {"case": ident, "pass": False, "error": type(exc).__name__}
    status = data.get("status")
    actual_id = data.get("id") if status == "shortlist" else data.get("task_id")
    errors = []
    if status not in statuses:
        errors.append("unexpected status")
    if target is not None and target not in (actual_id, data.get("task_id")):
        errors.append("unexpected task/card")
    # A local-only requirement must not resolve to the hosted-browser card.
    if ident == "local-only" and actual_id == "remote-playwright":
        errors.append("violates local-only requirement")
    if status == "shortlist":
        candidates = data.get("candidates")
        if not isinstance(candidates, list) or not 1 <= len(candidates) <= 3:
            errors.append("invalid shortlist size")
        elif any(not isinstance(c, dict) or not c.get("evidence") or
                 c.get("execution_tested") is not False for c in candidates):
            errors.append("missing evidence or unproven execution status")
    if data.get("live_verified") is True:
        errors.append("offline output claimed live verification")
    return {"case": ident, "pass": not errors, "status": status,
            "id": actual_id, "errors": errors}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=Path.cwd())
    args = parser.parse_args()
    if not (args.repo / "agentready_gateway" / "__main__.py").is_file():
        parser.error("--repo must point to a Navigator checkout")
    results = [check(args.repo, case) for case in CASES]
    print(json.dumps({"scope": "offline CLI contract, not agent activation",
                      "passed": sum(r["pass"] for r in results),
                      "total": len(results), "results": results}, indent=2))
    return 0 if all(r["pass"] for r in results) else 1


if __name__ == "__main__":
    sys.exit(main())
