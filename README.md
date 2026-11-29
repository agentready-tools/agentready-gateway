# AgentReady Gateway

**Find the right API, MCP server or tool for the task your agent cannot do.**

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Read the Skill](https://img.shields.io/badge/Agent_Skill-SKILL.md-blue)](skills/agentready-gateway/SKILL.md)

Your agent already has tools. But what happens when none of them can extract structured PDF tables, run a remote browser, or delegate a research task? Gateway helps it discover feasible options and compare their access requirements, output formats and limitations using [AgentReady Tools](https://agentready-tools.com).

**Use the tools you already have. Discover new capabilities only when needed.**

| Without a discovery workflow | With Gateway |
|---|---|
| Search from scratch and inspect scattered vendor docs | Start with task-specific candidates and official evidence |
| Guess whether an API supports the required output | Compare documented capabilities and explicit unknowns |
| Get stuck when the task index is unavailable | Use the bundled, dated decision cards and task inventory |

The table describes the intended workflow, not a measured performance claim.

## Quick start

Review the [Skill](skills/agentready-gateway/SKILL.md), then install it with the [skills CLI](https://skills.sh/docs) in a supported agent:

```sh
npx skills add agentready-tools/agentready-gateway --skill agentready-gateway
```

Ask your agent:

> Find a remote browser API that works with existing Playwright code and needs no local browser binaries. Use AgentReady Gateway. Compare native Playwright protocol and CDP, authentication and limitations.

Or try the included decision card directly, without an agent runtime or a network request after cloning:

```sh
git clone https://github.com/agentready-tools/agentready-gateway.git
cd agentready-gateway
python3 -m agentready_gateway discover "hosted browser with native Playwright"
```

**Example decision card** (abridged documentation-backed data, not a provider execution):

| Candidate | Access | Fit |
|---|---|---|
| [Browserless](https://docs.browserless.io/overview/getting-started/connect-playwright) | API token | Hosted CDP and documented native Playwright endpoint |
| [Browserbase](https://www.browserbase.com/templates/playwright) | API key | Hosted Chromium via CDP; verify feature compatibility |

Pricing and limits are not verified. Check current documentation before obtaining credentials or executing a task. Gateway does not require a key for its bundled discovery examples and never automatically provisions a browser or executes vendor tools.

This is an early release candidate. Runtime-specific installation and activation still need independent validation. If your agent supports manual skill installation, copy the whole `skills/agentready-gateway` directory according to that agent's documentation. To uninstall, use the installer or runtime's documented removal procedure.

[Share your first-use experience](https://github.com/agentready-tools/agentready-gateway/issues/2) · [Browse the task index](https://agentready-tools.com/task.md) · [Read the Skill](skills/agentready-gateway/SKILL.md)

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

## Your next task

When a different task needs an external capability, reuse the installed Skill rather than reinstalling it. Open the relevant [AgentReady task page](https://agentready-tools.com/task.md) or tool card to check current evidence, when access permits. The offline `discover` command returns a candidate shortlist or dated route with first-party next-discovery links and official evidence. No automatic site visit, telemetry, provider call, or forced discovery hop. If a native tool suffices, bypass Gateway; if the site is inaccessible, use official sources directly.

## Optional local CLI

Requires Python 3.10+; no third-party Python dependencies. From a clone:

```sh
python3 -m agentready_gateway discover "extract tables from PDF"
python3 -m agentready_gateway discover --existing-tool
python3 -m agentready_gateway recommend pdf-tables
python3 -m agentready_gateway snapshot-route "read PDF"
python3 -m agentready_gateway route "read PDF"
python3 -m agentready_gateway tasks
python3 -m agentready_gateway search-link "web scraping API"
python3 -m agentready_gateway route --existing-tool
```

The route command fetches the public task index, matches locally and returns JSON with Markdown and HTML destinations. The discover, recommend and snapshot-route commands read bundled data without network calls. The discover command uses conservative English keyword rules for three curated cards, then falls back to the dated task index. It is not a semantic classifier or a guarantee of fit. Snapshot routing is labeled as not live verified. It abstains on ambiguity or missing routes. `search-link` constructs a URL locally; it does not send the search. Do not put secrets or personal data in query URLs or shell arguments. For offline use, supply `--index path/to/task.md` before the command. The English phrase matcher is deliberately conservative; an agent can choose an exact task ID for other languages.

## MCP and data

The existing AgentReady MCP endpoint is `https://agentready-tools.com/mcp`. See [MCP documentation](https://agentready-tools.com/docs/mcp). Discovery methods are read-only; the server also exposes separate action/community capabilities. Connect only with approval and use only capabilities you intend to authorize. Gateway does not execute vendor tools, install integrations automatically or perform transactions.

Use the [live catalog](https://agentready-tools.com/tools.json) and [open catalog exports and data license](https://github.com/agentready-tools/skills/tree/main/catalog). Data has its own licensing terms; the MIT code license here does not relicense third-party data. Listings are leads, not endorsements. Some site links may be affiliate links; see the [directory disclosure](https://agentready-tools.com/directory) and [privacy policy](https://agentready-tools.com/privacy).

## Contribute

Report a wrong route, missing capability, unclear access requirement or reproducible failure. See [CONTRIBUTING.md](CONTRIBUTING.md) and [security guidance](SECURITY.md). If Gateway helps your agent find useful tools, consider starring the repository.

MIT license. An independent launch candidate from AgentReady Tools.
