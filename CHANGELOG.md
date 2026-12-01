# Changelog

## 0.4.13 (2026-12-01)

- `--find` aliases from Cursor's v0.4.12 run, each with a regression test on the exact phrase: "semantic scholar mcp", "semanticscholar python", "search arxiv preprints", "arxiv papers" and "research papers" go to `find-research-paper` as alias hits (`match: "find"`). "paper trading" goes to `check-brokerage-account`. "figma components" goes to `find-design-assets`. "connect a bank account" and "plaid bank accounts" go to `read-bank-data`, whose live page already lists Plaid, Teller and Stripe Financial Connections for connecting to bank accounts, so no new bank task was added.
- "scan a website" returns `match: "near"` for `crawl-website` with a hint that "scan" may also mean a readiness check. It is not routed to `extract-pdf-text`; "scan a PDF" still is.
- Brands: tasks.json tasks may carry a `brands` list. A brand matches a task (score below any alias hit) only when exactly one task lists it, so a brand shared by two tasks, such as GoCardless, decides nothing. The lists are curated, not generated from the hub graph, because graph edges are noisy (for example the find-research-paper node links SerpApi, Ahrefs Scraper and Similarweb Scraper).
- Dated notes: tasks.json tasks may carry `notes`. When a `--find` query names the vendor, the result gets a `notes` array. The first one: the Semantic Scholar Academic Graph API is a REST API. Source https://www.semanticscholar.org/product/api (it calls it "the Semantic Scholar REST API" and does not mention an MCP server), checked 2026-12-01.
- User-Agent is now `AgentReadyNavigator/0.4.13`.

## 0.4.12 (2026-12-01)

- New task `get-stock-quote` ("Get a stock quote or market data"). `--find "look up a stock price"`, "stock quote", "share price", "ticker price" and "stock market data" now land on it. The 0.4.11 no-task entry for stock quotes is removed. "stock trading api" still goes to `check-brokerage-account`.
- The task has no live AgentReady page yet, so it ships a bundled Start here at `references/local-tasks/get-stock-quote.md` (tasks.json marks it `bundled_only`). `get-route.mjs` and `search.mjs --free-tier` use the live `/task/get-stock-quote.md` when it exists and fall back to the bundled page on 404, 5xx or a network error. Claims on it (Alpha Vantage free key, 25 requests per day; Marketstack free plan, 100 requests per month) are quoted from the vendor pages read on 2026-12-01 and no call was run. The Python CLI returns `bundled_path` instead of a live URL for this task.
- Matching: light stemming (assets/asset, prices/price), more aliases ("analyze website usage", "website usage", "crypto prices and onchain data", "crypto market data"), and a near-match fallback. When no alias hits, a unique task whose single field shares at least two whole words (with a few synonyms such as usage/traffic) is returned with `match: "near"` and a hint to confirm it. Regression tests cover the four Cursor phrases and keep the 0.4.11 negatives ("payment gateway", "stock trading api" and others).
- Hub PR #813 (Start here for create-image, check-brokerage-account, find-design-assets) needs no skill change: the skill computes `operational_guidance` or `discovery_leads_only` from the page it fetches, and nothing hardcodes those tasks.
- User-Agent is now `AgentReadyNavigator/0.4.12`.

## 0.4.11 (2026-12-01)

- `--find` aliases from Cursor's runs: "crypto prices" and "onchain data" (`find-crypto-data`), "venture investment" (`research-startups`), "product usage" and "product analytics" (`analyze-website-traffic`), "design asset" (`find-design-assets`). Regression tests check that "payment gateway", "stock trading api" and similar queries are not taken over.
- `--find "look up a stock price"` (and stock or share quote wording) now returns `no_task_match` with a hint that no stock-quote task exists and `check-brokerage-account` is the closest, instead of unrelated "look up" suggestions.
- `search.mjs` now also leads with the matched task's Start here sources when `--free-tier` is not set (not with `--mcp`). A "product analytics" search now lists PostHog and Mixpanel first. If the task page cannot be read, the catalog rows are returned unchanged.
- `search.mjs --free-tier` with no result and no free Start here source now says why: the note names the matched task, states that nothing qualifies as free, and `task_candidates` lists that task's catalog tools without any free-tier claim. This covers "image generation api" and "venture capital research".
- User-Agent is now `AgentReadyNavigator/0.4.11`.

## 0.4.10 (2026-12-01)

- `search.mjs --free-tier` uses the same Start here fallback for a "bank accounting api" query, which maps to `read-bank-data`. A regression test covers the path. The live task page still has no Start here block: the catalog has no verified access facts for a bank-connection tool and an accounting tool, so none was added.
- `--find` aliases for "bank accounting api" and "bank accounting" (`read-bank-data`).
- User-Agent is now `AgentReadyNavigator/0.4.10`.



## 0.4.9 (2026-12-01)

- `search.mjs --free-tier` still filters the catalog to tools with a noted free plan. When the query maps to a task, it also fetches that task page and lists official free, no-key or self-hosted Start here sources first, including off-catalog official links. This covers a health query that ranked a paid literature assistant first, and an "llm gateway" query that returned no catalog hits.
- `--find` aliases for drug labels and clinical trials (`look-up-health-information`), and for LLM gateway or router wording (`call-llm`). Bare "gateway" and "router" map only as exact queries, so "payment gateway" and "wifi router" are not stolen.
- User-Agent is now `AgentReadyNavigator/0.4.9`.


## 0.4.8 (2026-12-01)

- `--find` aliases for scanned PDFs, OCR, image to text and PDF text (`extract-pdf-text`). A small exact-query synonym table maps the whole query "scan" to that task without letting "scan a website" hitch a ride on the includes() alias path.
- `search.mjs --mcp` still filters to MCP tools, and now notes that a local or no-MCP option may still be the first path. For browser automation it points at `get-route.mjs --find "browser automation"`, which leads with a local browser.
- `no_task_match` always returns nearest task suggestions. When typo distance is too far, it fills in token-overlap neighbors so a miss is not a silent empty list.
- `--find` aliases for traffic funnel and conversion funnel (`analyze-website-traffic`), the existing PostHog, Mixpanel and Amplitude route. No new providers.
- User-Agent is now `AgentReadyNavigator/0.4.8`.


## 0.4.7 (2026-12-01)

- `--find` aliases for Playwright and hosted or remote browser (`browse-website`), PDF tables (`extract-pdf-text`), currency codes and USD to ILS (`convert-currency`), OAuth, login and auth (`manage-identity-access`), and a `crawl-website` row copied from the live task page.
- `suggestTaskIds` only counts an edit distance that is small relative to the input length, so short inputs such as "OAuth" no longer suggest `delegate-to-agent` or `generate-speech`.
- User-Agent is now `AgentReadyNavigator/0.4.7` (it was `AgentReadyNavigator/0.3` through 0.4.5, and `/0.4.6` on main between 0.4.6 and this release).
- README: `-a claude-code` and `-a antigravity` install flags, the uninstall command, and Antigravity in the supported agents.
- Bundled `tasks.json` refreshed from production `/task.md` (snapshot 2026-12-01, 77 tasks), including `crawl-website`, `create-animated-video`, `create-presentation`, `find-learning-resources`, `find-parking`, `generate-video`, `trace-llm-app`, `improve-agent-harness` and `deploy-website`. The `--find` aliases from the previous change are kept even where the live "Also asked as" line lacks them.
- `improve-agent-harness` carries 14 aliases for coding-agent setup wording. No matcher change. Tests cover 14 alias hits and 14 negatives (OAuth or API token, dog or horse harness, test harness, git hooks, webhook) that must not fetch the harness page.
- The `trace-llm-app` `--find` test is enabled.
- Trigger evals: 5 new should-trigger and 12 new should-not-trigger queries.
- README: the savings sentence now says the paths are modeled, not a live agent run. Numbers unchanged.

## 0.4.6 (2026-11-30)

- `get-route.mjs --find` aliases from the 0.4.5 dogfood runs: `query-database` matches hosted Postgres and serverless-database wording; `store-agent-memory` matches "vector store" and "store embeddings".
- Bundled `tasks.json` now includes the live `send-email-api` page, with aliases for "transactional email", "send email api", "password reset email" and "welcome email".
- `accept-payment` aliases now match "take payments", "accept payments", "merchant of record" and "customer payment".
- `trace-llm-app` is not in this inventory yet: that task page is not live on production (it rides the 10:00 Israel window on 1 December). The official-skill evidence table requested in issue #16 is still deferred.


## 0.4.5 (2026-11-30)

- SKILL.md: if an official vendor skill covers the provider just chosen, return that handoff (publisher, source URL, license only if a LICENSE file exists, and the checked date) and stop. Do not auto-install the skill, and do not copy the vendor's how-to.

## 0.4.4 (2026-11-30)

- SKILL.md description and triggers rewritten for coding-agent service choice: an LLM provider or gateway, auth/OAuth, payments, transactional email, database or vector store, file storage, hosted browser, scraping or search API, observability, deploy or hosting, or an MCP server. The skill returns the checked official endpoint, auth method, free tier and rate limits from the catalog in 1 to 3 calls.
- New "When not to use" section: local libraries, SDKs or CLIs you install and run yourself (Remotion, ffmpeg, Manim), edits inside the current repo, or an already-connected tool that already does the job.
- The find-learning-resources `--find` route is deferred to 0.4.5 until that task page is live.

## 0.4.3 (2026-11-30)

- Failure tagging: `references/validation.md` maps observed failures and route gaps to AgentReady spec v2.0.1 requirement IDs (`AR-FIND-01` blocked or challenged, `AR-READ-01` JavaScript-only content, `AR-READ-02` soft 404, `AR-READ-11` pricing not readable, `AR-ACT-01` agent-unusable auth, `AR-ACT-02` no API description, `AR-ACT-10` no MCP server or CLI). SKILL.md asks for the tag next to the route state. A 429 with `Retry-After` is not tagged.
- `get-route.mjs` adds `ar_id: "AR-FIND-01"` to its result on a 401 or 403.
- README opening rewritten: what it is, who it is for, the install one-liner and https://agentready-tools.com/navigator on the first screen.

## 0.4.2 (2026-11-30)

- SKILL.md now inlines the validation labels (Fits, Uncertain, Excluded, and after acting: documented route, attempted, verified, partial, or failed) so a first lookup does not need a second read of `references/validation.md`.
- One-line note that keyless `/do/<name>.json`, `/do/<name>.md` and `/do/<name>` are the same action. The weather row in `surfaces.md` now matches the live endpoint and the task page: a 4-day min/max table, not a 3-day forecast. Rate limits for those actions are still not documented, so they are not claimed.


## 0.4.1 (2026-11-30)

- `get-route.mjs --find "<generic intent>"` matches a free-text phrase offline against `tasks.json` IDs, labels and aliases, fetches the top match's Start here block in one call, and lists up to three alternate task IDs. The Skill's first step is this one call, not a grep plus a second get-route.
- `--find` stays local (no new dependencies). `search.mjs` is unchanged and remains the live catalog fallback when no task matches.


## 0.4.0 (2026-11-30)

- `get-route.mjs` resolves aliases from the bundled `tasks.json` (including hyphen/underscore variants) and, on a miss, suggests the nearest task IDs. The Skill now says to grep or search `tasks.json` rather than guess an ID.
- Refreshed the bundled `tasks.json` from production (`https://agentready-tools.com/task.md`, 2026-11-30), including `track-issues`, `generate-speech` and `synthesize-research`, plus official synonyms as aliases. The three keyless actions are unchanged.
- Internal dogfood and harness runs may set `AGENTREADY_NAVIGATOR_INTERNAL=1` to send `AgentReadyNavigator/0.3 (internal)`. Real user installs keep `AgentReadyNavigator/0.3`.

## 0.3.0 (2026-11-29)

- Rewrote `SKILL.md` around a trigger-first description and a four-rung ladder (connected tool, keyless action, task page, filtered search, one verify hop) with a three-request budget and a fixed output shape. Body went from 6.9 KB to 4.8 KB; detail moved to `references/surfaces.md`, `references/validation.md` and `references/examples.md`.
- Added `keyless_action` URLs for parcel, weather and currency to `tasks.json`, and `deployment` to every decision-card candidate.
- Added explicit negation and hard-constraint parsing (local only, no key, free, MCP) to the optional CLI. Card candidates are now judged fits, uncertain or excluded. The first-use probe goes from 7/10 to 10/10 without changing its cases.
- Added `scripts/search.mjs`, a compact catalog search helper that refuses private-looking input.
- One User-Agent everywhere: `AgentReadyNavigator/0.3`.
- Added a 28-task benchmark from real AgentReady demand with a $0 harness, and a 20-query trigger eval set.

## 0.2.x rename

- Renamed the public product and canonical Skill from AgentReady Gateway to AgentReady Navigator (`skills/agentready-navigator`, Skill id `agentready-navigator`).
- Kept the optional Python module name `agentready_gateway`, and added `python3 -m agentready_navigator` as a thin alias.
- Left HTTP User-Agent strings unchanged (`AgentReadyGateway/0.2` in the Node helper; `AgentReadyGateway/0.1` in the Python live route command).
- Added Node mock-fetch tests for the optional retrieval helper, and brought the first-use offline probe forward from the stale draft in PR #3.
- This is a rename in the existing 0.2.0 tree, not a verified install or efficacy release.
