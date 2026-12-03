# Optional local experience

The offline proof of concept records terminal outcomes from Navigator-influenced attempts. It requires Node 18 or newer when enabled. The owner opts in per working directory and profile. Only the owner should run enable, disable, export, prune or clear. If the helper is unavailable, continue with normal routing.

## Owner controls

Run from the same workspace directory each time:

```text
node <skill-dir>/scripts/experience.mjs status
node <skill-dir>/scripts/experience.mjs enable
node <skill-dir>/scripts/experience.mjs disable
node <skill-dir>/scripts/experience.mjs export
node <skill-dir>/scripts/experience.mjs prune
node <skill-dir>/scripts/experience.mjs clear --confirm
```

Use `--profile <name>` before the command to separate agents that share a workspace. The default profile is `default`. Disable pauses recording and recall. Export writes validated, unexpired events to stdout for local use. Stop writers before clearing that profile's attempt files. Upgrading or reinstalling the skill keeps state if the workspace and profile are unchanged.

State lives under `agentready-navigator-experience` in XDG state on Linux, Application Support on macOS, or Local AppData on Windows when available. Set an absolute, trusted `AGENTREADY_EXPERIENCE_STATE` to override the base in a sandbox. Use a local filesystem that supports hard links. The workspace key hashes its canonical directory path. Moving the workspace creates a new namespace. Private directories and files use owner permissions where supported. Profiles are logical isolation within the local user account. A process with that account's permissions can still read or modify its state.

## Agent workflow

When the user has enabled this feature and there are one to three currently eligible routes for a known task, use `experience.mjs recall <task-id> <route-id> ...` to inspect compact counts. Keep the supplied order. A recalled outcome doesn't establish current availability, permissions or task fit. Keep the connected-tool bypass and validate today's constraints independently.

After a route actually runs and its outcome is known, pass one bounded JSON object to `experience.mjs record --stdin`. Use a fresh local UUID v4 for each attempt and reuse it only when retrying the identical record. Skip recommendation-only runs and outcomes you couldn't observe.

```json
{
  "attempt_id": "24009c98-95d8-4d54-a699-e69fef96e51b",
  "task_id": "check-weather",
  "route_id": "keyless:check-weather",
  "outcome": "verified_success",
  "evidence_kind": "objective_check",
  "reason_code": "none"
}
```

Use `keyless:<task-id>` for a bundled keyless action or `catalog:<slug>:<api|mcp|cli|browser>` for a stable catalog slug associated with the task in the bundled Start here index or playbook. The interface names describe what actually ran. If the route has no stable accepted ID, skip recording it. Events are task scoped, so reuse the exact task and interface on recall. See the [stored event schema](experience-schema.json). The helper adds the version, terminal stage and timestamp. Verified success requires an objective check or user confirmation. A successful HTTP request alone provides protocol evidence. Keep partial or failed outcomes distinct and use the matching reason code.

Inputs accept canonical identifiers and enumerated outcomes. Keep prompts, credentials, outputs, source URLs and notes out of experience records. The helper reads and writes local files only. It has no network client, telemetry or install hook.

## Design and limits

Explicit recording gives the agent an opportunity to distinguish task completion from a successful tool response. Immutable event files let concurrent workers publish independent attempts without overwriting them. A complete file is linked into place after writing. Exact replays are idempotent and conflicting replays are rejected. Host hooks and SQLite can be evaluated separately.

Recall reads one task and emits up to three summaries in the caller's order. The observe policy assigns no learned score and can be replaced independently of the stored events. Expired, unreadable or invalid records offer no evidence. Run prune to remove expired or malformed records and old interrupted writes. The record admission check targets 128 files per task and concurrent writers can briefly exceed it. Recall reads at most 128 event bodies. A full task returns capacity until the owner prunes or clears it. The retention window is 90 days. Resolved route IDs and the storage schema still need independent cross-platform review; this first version is intended for local testing.
