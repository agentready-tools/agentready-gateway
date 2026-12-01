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

## Rerun

```sh
node experiments/graph-query/build.mjs
node experiments/graph-query/precision.mjs
AGENTREADY_NAVIGATOR_INTERNAL=1 node experiments/graph-query/bench.mjs
node --test experiments/graph-query/query.test.mjs
```

`build.mjs` reads live `tools.json`, the hub `graph.json`, task Markdown, and the PR 814 catalog. The committed `graph-evidence.json` and `graph-hub.json` are the 2026-12-01 snapshot.
