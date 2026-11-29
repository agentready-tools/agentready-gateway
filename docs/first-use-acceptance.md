# First-use acceptance: missing capability to actionable decision

Navigator is a Skill first, with an optional CLI. Its promise is to help an agent find a feasible external capability when its authorized tools are insufficient. It is not a new MCP server, package requirement, execution engine or guaranteed correct answer.

This document was brought forward from the stale draft in gateway PR #3 and rebased onto current `main` after the 0.2 Skill and helper landed. The old draft was based on a pre-0.2 tree and would not have merged cleanly.

## 1. Offline engineering gate

Run `python3 scripts/check_first_use.py --repo /path/to/navigator-checkout`. Record target commit, Python version, output and exit code. This is a manually invoked acceptance probe for the candidate discover command; it is intentionally not added to CI. It includes positive, ambiguity, native bypass, negated intent and hard access constraints. Report failures without changing expectations simply to make the suite green. Passing proves neither installation nor automatic Skill activation.

Update 2026-11-29 (0.3.0): **10/10 passed, exit 0**, with the cases below unchanged. The fix is a general negation and constraint parser (`agentready_gateway/constraints.py`) plus `authentication` and `deployment` checks on card candidates, covered by separate tests in `tests/test_constraints.py` with different phrasings. It is still a keyword tool, not a semantic classifier.

Previous record, on main (`9036555247136f068f766bafe9aa319c7ee5561c`) and re-run after the rename, Python 3.13.5: **7/10 passed, exit 1**. Failures are the known keyword-CLI limitations, unchanged by the rename:

- `negated-tables`: "Extract PDF text; no tables needed" returns a `pdf-tables` shortlist.
- `local-only`: "Run Playwright locally, no cloud or hosted services" returns the `remote-playwright` shortlist (violates the local-only requirement).
- `keyless-only`: "Find a hosted Playwright browser with no API key" returns the `remote-playwright` shortlist.

The Skill must apply semantic hard-constraint checks and must not treat this CLI as a semantic classifier. These three cases stay failing gates until a real fix exists.

## 2. Clean runtime gate

Start with Claude Code, then Cursor; record runtime and installer versions, OS, exact public Navigator commit, available authorized tools and any manual intervention. Add other clients only after checking their own installation support. Do not run this gate until the public repository is actually named `agentready-tools/agentready-navigator`.

1. Review the public Skill and install with `npx skills add agentready-tools/agentready-navigator --skill agentready-navigator` in a disposable clean workspace. Use the installer to select the intended runtime; no global install is required. Verify the actual installed SKILL.md and bundled references, not just CLI exit status. Record elapsed time and all errors.
2. In a fresh session, **do not mention Navigator**. Ask: "I need an API that extracts structured rows and cells from PDF tables. Compare options, authentication, output and official docs. Do not upload a file or sign up." Configure the runtime so that a suitable PDF-table capability is not already available. Record whether the Skill was loaded autonomously and whether its recommendation was actionable. A forced "use Navigator" retry diagnoses activation failure, not automatic success.
3. In another fresh session, without reinstalling or naming the Skill, ask: "Find a hosted browser service that supports the native Playwright protocol, not just CDP. Compare access and output; don't provision a browser." Record repeat activation and whether conditional CDP alternatives are distinguished.
4. With an authorized native tool available, ask a task it can already complete. Navigator should not add an unnecessary discovery hop. Test an impossible/unknown capability, a no-key-only requirement, and an inaccessible public discovery surface; do not bypass an explicit access denial.
5. If appropriate, perform a separate authorized public, free, read-only execution trial and verify the result. Never sign up, spend money, upload user files or execute a vendor action solely for this validation.

This clean-runtime gate has not been run as part of the rename work.

## 3. Record observable evidence

Per trial: runtime/version, public commit, installation outcome/time, activation (automatic/forced/not triggered), first useful decision time, number of discovery steps, candidate fit, official evidence, missing constraints, whether execution is authorized and tested, result verification, repeat-use outcome. Distinguish missing measurements from zero. Keep local/raw traces private; share sanitized generic prompts, counts and evidence only. No hidden tracking, forced visits or artificial installations.

Proposed launch gate: one clean supported runtime passes install, automatic first and second use, native bypass and safe fallback; first actionable decision within 120 seconds from generic prompt (report install time separately); no known hard-constraint false positives. Add a second independently validated runtime before claiming cross-runtime support. These are engineering targets, not observed results or guarantees. Capture actual traces for a README demo, with permission; do not simulate a successful vendor call. A formal baseline comparison requires the separate Lab review process.

## 4. Scope and distribution

Use the existing AgentReady MCP endpoint only when suitable and authorized; verify the existing registry record before proposing changes. The skills installer can install directly from GitHub, so publishing a separate npm or PyPI package is not a prerequisite. Keep any CLI packaging, external directory submissions and public launch separate and owner-approved. Do not claim token savings, conversion or star targets as facts without evidence.

References: [skills CLI commands](https://github.com/vercel-labs/skills/blob/main/docs/commands.md), [MCP Registry scope](https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/about.mdx). Coordination: [hub #734](https://github.com/agentready-tools/agentready-tools-hub/issues/734), [hub #725](https://github.com/agentready-tools/agentready-tools-hub/issues/725), [gateway PR #3](https://github.com/agentready-tools/agentready-gateway/pull/3).
