# Navigator benchmark

Goal: show whether the Skill gets an agent to the right tool or action with fewer requests, fewer tokens and fewer hops than an agent that only knows agentready-tools.com.

## Task set

`benchmark/tasks.json` holds 28 tasks. Each prompt is a generic rewrite of a real demand signal seen on AgentReady between 2026-11-01 and 2026-11-26: top `/go` clicks (url-screenshot, sam-gov-opportunities, anthropic-claude-api, chembl, twilio and others), MCP tool calls (`track_parcel`, `get_weather`, `convert_currency`, `search_tools`), top search misses (cloudbrowser, drugbank, who icd 11, japan transit, ocr) and the three constraint cases from the first-use probe. No user text is copied.

Each task records the expected rung (keyless, task, card, search, no_fit), the expected task ID or search terms, acceptable tool slugs where the demand data names one, and the demand signal it came from.

## Stage 1: deterministic path cost ($0, in this repo)

`python3 benchmark/harness.py` builds two request plans per task and adds up hops and bytes:

- **skill**: the ladder in `SKILL.md`. The bundled task list costs no request; then one narrow request (keyless action, task page or filtered search with `limit=3`) and one verify hop on `/tools/<slug>.md` when a pick is expected. The 4.8 KB `SKILL.md` body is charged to every task.
- **baseline**: `/llms.txt`, then `/task.md` or `/do.md`, then the same final requests the skill makes, with the site's default search limit.

`--live` re-measures sizes with read-only GETs; `--record` saves them to `benchmark/sizes.json`. Tokens are estimated as bytes divided by 4.

Recorded on 2026-11-29 (live):

| Metric | Skill path | Baseline |
|---|---|---|
| Requests (28 tasks) | 45 | 104 |
| Estimated tokens read | about 97,000 | about 208,000 |
| Expected tool visible on the path read | 15 of 18 checkable | same pages |
| Optional CLI lands on the expected route | 12 of 28 | n/a |

Read these honestly. They are the cost of the ideal path, not of a real agent run. The CLI score is a lower bound for intent mapping: the Skill tells the model to map intent itself, and the keyword CLI misses phrasings like "Where is my package". The three tasks where the expected tool did not appear (bioactivity, papers, db-mcp) point at site search recall and task assignment, not at the Skill.

## Stage 2: model evaluation (paid, needs approval)

Not run. When approved, run each task with and without the Skill installed on one fixed runtime and model, three times each, and record:

- input and output tokens from the runtime's usage report
- number of tool calls and HTTP requests
- hops before the first correct action
- whether the final pick is in `acceptable_slugs` or the stated no-fit is correct
- hard-constraint violations (any is a fail)

Report mean and spread per configuration and the delta. Run the trigger eval set (`evals/trigger-evals.json`) in the same session to check that the description fires on real needs and stays quiet on near misses. Keep traces in the private lab store, not in this repo.

## Held-out routing set

`evals/route-heldout.json` holds two phrasings per task (one plain, one indirect), written before any ranker was run on them. `node evals/route_heldout.mjs` reports how often `--find` puts the right task first and in its first three. Do not copy these phrasings into `tasks.json` aliases; tuning on them turns the set into training data. Results on 2026-12-02 (78 tasks): plain 26 first, 65 in the first three; indirect 6 first, 35 in the first three. A word-based ranker (BM25 on words or character 3-grams) reached the same first-three ceiling, so the remaining gap is meaning, not spelling. That is why SKILL.md lists every task and asks the agent to pick by meaning. Use this set in Stage 2 as well.
