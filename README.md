# AgentReady Gateway

**Find the right tools, APIs and execution paths for your AI agent.**

Install once. When your agent needs an external capability, Gateway helps it find a relevant task workflow, website, official API or MCP server on [AgentReady Tools](https://agentready-tools.com).

When a native tool is missing, get a decision-ready shortlist instead of starting from scratch. Task discovery, not another agent framework. No account or API key is required for the public discovery pages.

## Quick start

Once this repository is published, install its Skill with the [skills CLI](https://skills.sh/docs):

```sh
npx skills add agentready-tools/agentready-gateway
```

Review the Skill before installing it. Alternatively, copy `skills/agentready-gateway` into the skills directory documented by your agent. Runtime-specific installation and activation have not yet been independently tested for this release candidate.

Ask your agent:

> Find a way to extract text from a PDF. Compare access, cost and output before choosing a tool.

> Find official sources for recent news on a topic, with dates and citations.

> Find a current reference exchange rate and explain its limitations.

## How it works

```mermaid
flowchart LR
  A[Agent receives a task] --> B{Suitable authorized tool exists?}
  B -->|Yes| C[Use existing tool]
  B -->|No| D[Gateway finds task route]
  D --> E[Compare access, cost and evidence]
  E --> F[Choose feasible official route]
  F --> G[Verify actual result]
```

| Task | Start here |
|---|---|
| Extract document text | [PDF and document workflow](https://agentready-tools.com/task/extract-pdf-text.md) |
| Find current news | [News workflow](https://agentready-tools.com/task/find-news.md) |
| Currency reference rate | [Currency workflow](https://agentready-tools.com/task/convert-currency.md) |
| All tasks | [Live task index](https://agentready-tools.com/task.md) |

These links are examples, not claims that an agent has successfully executed the tasks. Verify access and evidence for each use.

## Decision cards: from a task to a shortlist

Three documentation-backed examples are bundled, so agents can start even when the live task index cannot be retrieved.

| Need | Offline command | What it compares |
|---|---|---|
| Structured PDF tables | `recommend pdf-tables` | LlamaParse and Reducto; formats, access and limitations |
| Remote Playwright | `recommend remote-playwright` | Browserless and Browserbase; protocol and access |
| Delegated research | `recommend delegate-research` | Parallel and Exa; structured outputs and access |

These are curated leads, not rankings, benchmarks or successful vendor invocations. Pricing and limits are explicitly unknown where not checked. Each card includes official evidence, a review date, direct AgentReady links and a next step. [Read the cards](skills/agentready-gateway/references/playbooks.json). [Dated task inventory](skills/agentready-gateway/references/tasks.json).

## Optional local CLI

Requires Python 3.10+; no third-party Python dependencies. From a clone:

```sh
python3 -m agentready_gateway recommend pdf-tables
python3 -m agentready_gateway snapshot-route "read PDF"
python3 -m agentready_gateway route "read PDF"
python3 -m agentready_gateway tasks
python3 -m agentready_gateway search-link "web scraping API"
python3 -m agentready_gateway route --existing-tool
```

The route command fetches the public task index, matches locally and returns JSON with Markdown and HTML destinations. The recommend and snapshot-route commands read bundled data without network calls. Snapshot routing is labeled as not live verified. It abstains on ambiguity or missing routes. `search-link` constructs a URL locally; it does not send the search. Do not put secrets or personal data in query URLs or shell arguments. For offline use, supply `--index path/to/task.md` before the command. The English phrase matcher is deliberately conservative; an agent can choose an exact task ID for other languages.

## MCP and data

The existing AgentReady MCP endpoint is `https://agentready-tools.com/mcp`. See [MCP documentation](https://agentready-tools.com/docs/mcp). Discovery methods are read-only; the server also exposes separate action/community capabilities. Connect only with approval and use only capabilities you intend to authorize. Gateway does not execute vendor tools, install integrations automatically or perform transactions.

Use the [live catalog](https://agentready-tools.com/tools.json) and [open catalog exports and data license](https://github.com/agentready-tools/skills/tree/main/catalog). Data has its own licensing terms; the MIT code license here does not relicense third-party data. Listings are leads, not endorsements. Some site links may be affiliate links; see the [directory disclosure](https://agentready-tools.com/directory) and [privacy policy](https://agentready-tools.com/privacy).

## Contribute

Report a wrong route, missing capability, unclear access requirement or reproducible failure. See [CONTRIBUTING.md](CONTRIBUTING.md) and [security guidance](SECURITY.md). If Gateway helps your agent find useful tools, consider starring the repository.

MIT license. An independent launch candidate from AgentReady Tools.
