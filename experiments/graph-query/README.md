# Experiment: graph queries over tasks and tools

Internal only. No database, no Neo4j, no change to the skill release path. Navigator 0.4.13 is arm A. GitHub issue creation was not available from this run, so this file is the spec and the results.

## Hypothesis

Navigator under-uses the graph in the catalog. A small query API (property filter plus k-hop traversal over a JSON graph) answers tool selection better than flat `--find`.

Success is higher top-1 task accuracy, higher tool recall@3, a lower no-match rate, and fewer bytes in the answer, without inventing edges.

## Nodes and edges

Node types: task, tool, category, capability (`mcp`, `rest`, `cli`, `sdk`), auth (`keyless`, `api_key`, `account`), free tier (`yes`, `no`, `trial`, `unknown`).

Two graphs, same property edges, different `solves` edges:

| Graph | `solves` evidence |
|---|---|
| Hub view | Copied from published `graph.json`. That file is built from the full tool list on each task page, including the catalog dump. |
| Evidence | Only `/tools/<slug>` links inside `Start here`, `Run it`, `Do it now`, or `How to build and install`. The catalog section is not an edge. `get-stock-quote` uses the bundled page because the live task page is not published. |

Every evidence edge stores `page`, `field`, and a short quote. Category comes from live `tools.json` `category`. Capability `mcp` comes from `tools.json` `mcp`. `rest`, `cli`, and `sdk` are added only when the description contains that word. `free_tier` comes only from hub PR 814 (`lib/catalog.json` on `cursor/free-tier-catalog-6550`). Live `tools.json` has no pricing and no `free_tier` (392 tools; `mails0` and `moderncv` are catalog-only and omitted).

Query API in `query.mjs`: `filterNodes` and `traverse({ seeds, hops, relations })`. `resolve.mjs` turns a short phrase into seeds, filters, and a debug score dump (task scores, filters, tools dropped and why). That dump is the `--find-debug` stand-in. It is not part of the answer bytes.

## Edge precision

Judged by hand on 2026-12-01, before the accuracy run. Ten tasks. A `solves` edge is precise when the tool's main job is a direct way to finish the task. Same-category neighbors that do a different job are not. `get-stock-quote` is left out of the precision rate because published `graph.json` has zero edges for it.

| Graph | Sample edges | Precise | Imprecise | Precision | Precise edges missing |
|---|---|---|---|---|---|
| Hub view | 101 | 72 | 29 | 71% | 0 |
| Evidence | 30 | 27 | 3 | 90% | 45 |

The three imprecise evidence edges are still in `Start here`: BigQuery and Snowflake on `analyze-website-traffic` (the page says they are not a traffic source by themselves), and Apify MCP on `crawl-website`. `find-research-paper` in `graph.json` still links SerpApi, Ahrefs, and Similarweb. Those are not in the evidence graph. The 45 missing precise edges are tools that are only in the catalog dump (for example Consensus and Elicit on research papers) or on tasks with no checked section.

This is one judge and ten tasks. Do not treat 90% as a catalog-wide rate.

## Size

| File | Bytes | `solves` edges |
|---|---|---|
| Published `graph.json` | 188,273 | 560 tool-task edges inside 1,395 edges, including 269 sites |
| Evidence graph file | 318,088 | 143 |
| Evidence `solves` edges alone | 24,231 | 143 |
| Hub view file (properties added) | 406,777 | 560 |

The evidence file is larger because it stores sources and description text. The traversal an agent would read is smaller: mean answer 258 bytes (evidence) vs 452 (hub) vs 3,863 (`--find`, which returns the task page). 44 of 78 tasks have at least one checked tool. 34 have none, including design, bank, brokerage, and image.

## Benchmark

22 lookup queries plus one aggregate. Expected tasks and tools were written before any arm ran. `c04` was amended before the run, after the crypto task page Start here line said CoinMarketCap has a keyless API. Recall@3 is the share of acceptable tools found in the first three. The aggregate query is not in these means.

A resolver bug dropped every tool on "alternative to Alpaca" (the exclude flag applied to all tools). That was fixed, covered by a unit test, and the numbers below are the rerun. No other scorer was changed after seeing results.

| Arm | Top-1 | Recall@3 | Hit@3 | No match | Mean bytes |
|---|---|---|---|---|---|
| A `--find` 0.4.13 | 82% | 50% | 55% | 18% | 3,863 |
| B hub | 73% | 38% | 41% | 27% | 452 |
| B hub, token-overlap clean | 73% | 43% | 45% | 27% | 406 |
| B evidence | 73% | 39% | 41% | 27% | 258 |
| C `--find` plus hub | 82% | 45% | 50% | 18% | 4,383 |
| C `--find` plus hub clean | 82% | 50% | 55% | 18% | 4,337 |
| C `--find` plus evidence | 82% | 46% | 50% | 18% | 4,180 |

On the 13 phrases that missed on 0.4.12, arm A top-1 is 13/13. 0.4.13 aliases, brands, and the "scan a website" near-match cover them. The graph does not beat `--find` at picking the task.

Compositional queries (9 lookups): evidence recall@3 is 44%, hub is 22%, `--find` is 50%. Evidence wins the cases where the checked page has the tool and `graph.json` does not (`get-stock-quote`: Alpha Vantage and Marketstack) or where a property drops the wrong neighbor (hosted Postgres keeps Neon and drops Turso). It loses when the task has no Start here (Figma, Plaid, Alpaca, fal) or when the resolver ties (`free database`, `design files`, `bank sandbox`, `image` / `unknown`).

"which tasks have no verified free-tier tool": `--find` has no match. Evidence returns 40 tasks, 39 of which have no `free_tier` object at all. Hub returns 68, 65 of them missing data. Only 10 tools have a checked `free_tier`. The set is a coverage gap, not a list of tools we know are paid.

## Where a graph does not help

- Task choice on phrases that are already aliases. `--find` is the right arm.
- "scan a website" ties every task whose label contains "website". `--find` has an explicit near-match hint. The graph does not.
- The word `mcp` was treated as a hard capability filter, so "semantic scholar mcp" dropped Semantic Scholar. The task note says that API is REST. The filter matched the words and missed the note.
- Equal token scores return no task. "keyless tool for research papers" ties `find-research-paper` and `synthesize-research`. `--find` still returns a near match.
- Noise cleaning by token overlap raised hub recall@3 from 38% to 43% and still left Google scrapers next to arXiv on "arxiv papers", because those descriptions share tokens with the task.

## Migration proposal

Do not replace `graph.json` yet, and do not open a hub PR from this experiment.

The evidence graph is clearly better on precision in this 10-task sample (90% vs 71%) and on answer size, and it is the only graph that links `get-stock-quote`. It is not clearly better on benchmark accuracy. Top-1 matches the hub arm. Recall@3 is about the same overall and worse on the old failure phrases, because 34 tasks have no checked tool link. Replacing `graph.json` now would drop Figma, Plaid, Alpaca, and fal off their tasks.

If the hub later generates this graph at build time:

1. Keep today's `graph.json` until those tasks have a Start here block, or an explicit lead-tool field that is not the category search dump.
2. Emit `solves` only from that checked list, and store the page and section on the edge. Leave the catalog dump out of the graph.
3. Do not replace Navigator's curated `brands` list with aliases taken from those edges yet. The checked edges do not include Figma, Plaid, or Alpaca, so the brands list still carries them.
4. Ship the compact `solves` list (about 24KB here), not a copy of every tool description.

## Rerun after the lead-tool batches

Hub PRs #815 and #817 add `data/lead-tools.json`: a solves row is a catalog slug plus the vendor page and section fetched on 2026-12-01. The builder now copies that page and section onto the evidence edge, next to the task-page Start here source. The catalog dump is still not an edge. The resolver was not changed after this run. The original 22 lookups are scored on their own. Five new phrases (`n01` to `n05`) were written before the rerun and are scored separately. `npm` check on the hub was green before this rebuild. `graph.json` on the hub was not rewritten.

Evidence graph after the rebuild: 328,223 bytes, 161 `solves` edges, 59 of 78 tasks with a checked tool, 19 with none, 23 tools with a dated `free_tier`. The first run was 318,088 bytes, 143 edges, 44 tasks, 10 tools with `free_tier`.

Same 22 lookups:

| Arm | Top-1 | Recall@3 | Hit@3 | No match | Mean bytes |
|---|---|---|---|---|---|
| A `--find` 0.4.13 | 82% | 50% | 55% | 18% | 3,863 |
| B hub | 73% | 38% | 41% | 27% | 452 |
| B hub, token-overlap clean | 73% | 43% | 45% | 27% | 406 |
| B evidence | 73% | 60% | 64% | 27% | 302 |
| C `--find` plus hub | 82% | 45% | 50% | 18% | 4,383 |
| C `--find` plus hub clean | 82% | 50% | 55% | 18% | 4,337 |
| C `--find` plus evidence | 82% | 67% | 73% | 18% | 4,225 |

Task top-1 did not move. Evidence recall@3 on these 22 went from 39% to 60%, and hit@3 from 41% to 64%, because Figma, Plaid, Alpaca, and the other new leads are now neighbors. Mean evidence answer bytes went from 258 to 302. Hub answer bytes stayed 452. `--find` stayed 3,863. Compact answers are still the smaller payload. They are not a full page, and they still miss when the phrase does not pick a task.

The five new phrases (n=5, too small to treat as a rate):

| Arm | Top-1 | Recall@3 | No match | Mean bytes |
|---|---|---|---|---|
| A `--find` | 1/5 | 20% | 4/5 | 1,388 |
| B hub | 2/5 | 40% | 3/5 | 225 |
| B evidence | 2/5 | 40% | 3/5 | 84 |

Hits: "search code in a repository" (evidence returned only `github-mcp`, 190 bytes; the hub arm listed CircleCI and Cloudflare ahead of it, 895 bytes) and "translate this paragraph" (`deepl` on both graphs, no match on `--find`). Misses are ties, so the arm returns no task: "transcribe a wav file" ties `transcribe-audio` with `retrieve-drive-document`; "look up a company by domain" ties `find-company-info` with stock quote and support; "read a government publication" ties `look-up-legal-information` with document tasks. The edges for Deepgram, The Companies API, and GovInfo are in the graph. The phrase never selected the task, so the edge was not read. That is the same tie rule as the first run. It was not changed after these scores.

Aggregate "which tasks have no verified free-tier tool": evidence returns 44 tasks, 35 of them missing `free_tier`, out of 59 tasks that have a tool neighbor. Hub returns 58 tasks, 49 missing, out of 73 with a neighbor. `--find` still has no match (280 bytes). More tools have a dated `free_tier` (23, was 10). Missing is still not a verified no. The set is still mostly missing data.

The 19 tasks that still have no checked tool edge: build-an-app, check-service-status, check-visa-requirements, compare-products, create-animated-video, delegate-to-agent, discover-mobile-apps, extract-invoice-fields, find-parking, find-sales-leads, handle-support-ticket, improve-agent-harness, look-up-a-fact, look-up-employee-info, look-up-property, plan-trip, run-marketing-campaign, search-social-posts, summarize-video. Several of those already have a Start here that links a government page or a guide, not a catalog slug. Sales, social, product, and video tasks were left out of #817 because the catalog names are third-party scrapers and no actor page was quoted.

Do not replace `graph.json`. Figma, Plaid, and Alpaca are on evidence edges now. The other 19 tasks are not. Generating Navigator brands from edges is still a later step.

## Arm D, prototype v2

Not shipped. The ship gate is the independent held-out file, and that file is not in the repo.

`route-index.json` holds tools, tasks, edges, and BM25 stats. An edge is `start_here` when a checked section or a lead-tool row links the tool, and `catalog_list` when only `graph.json` does. Properties on a tool are auth, `free_tier`, and mcp.

The card is the task, two alternates, and five tools. BM25 ranks tool name, slug, and description (k1 1.2, b 0.75). That rank is fused with the Navigator 0.4.13 task matcher by reciprocal rank fusion (k 60). A property mention adds 0.002. It does not remove a tool. The word mcp is not a filter. If the matcher returns nothing, the task is the best task on the top tools' edges. `heldout-independent.json` is scored when it exists. This run does not write it.

On the same 22 lookups, arm D is top-1 77%, recall@3 67%, no-match 0%, mean card 441 bytes (largest card 516). `--find` is 82%, 50%, 18%, 3,863 bytes. Recall is 17 points higher. Top-1 is worse, so this set would not pass the ship rule. Five misses: `semanticscholar python` went to invoice extraction, `scan a website` went to summarize a page, `free database with no credit card` went to payments, `MCP server for design files` went to PDF extraction, and `alternative to Alpaca for market data` stayed on the brokerage task. The held-out gate was not evaluated.

## Rerun

```sh
node experiments/graph-query/build.mjs
node experiments/graph-query/precision.mjs
AGENTREADY_NAVIGATOR_INTERNAL=1 node experiments/graph-query/bench.mjs
node --test experiments/graph-query/query.test.mjs
```

`build.mjs` reads live `tools.json`, the hub `graph.json`, task Markdown, `data/lead-tools.json`, and the catalog on the lead-tool branch. The committed `graph-evidence.json` and `graph-hub.json` are the 2026-12-01 snapshot after PRs #815 and #817.
