import assert from "node:assert/strict";
import test from "node:test";
import { answerCard, rrf } from "./arm-d.mjs";
import { buildRouteIndex } from "./route-index.mjs";
import { traverse } from "./query.mjs";
import { buildEvidenceGraph, checkedToolLinks } from "./evidence.mjs";
import { extractFilters, resolvePhrase, tasksWithoutVerifiedFreeTier } from "./resolve.mjs";

test("traverse follows one solves hop and keeps the seed", () => {
  const graph = {
    nodes: [
      { id: "task:papers", type: "task" },
      { id: "tool:arxiv-api", type: "tool" },
      { id: "tool:serpapi", type: "tool" },
    ],
    edges: [
      { from: "tool:arxiv-api", rel: "solves", to: "task:papers", sources: [{ page: "task.md", field: "Start here" }] },
    ],
  };
  const sub = traverse(graph, { seeds: ["task:papers"], hops: 1, relations: ["solves"] });
  assert.deepEqual(sub.nodes.map((node) => node.id).sort(), ["task:papers", "tool:arxiv-api"]);
  assert.equal(sub.edges.length, 1);
  assert.equal(sub.edges[0].sources[0].field, "Start here");
});

test("checked sections keep Start here links and drop the catalog list", () => {
  const markdown = [
    "## Start here",
    "1. **[arXiv](https://agentready-tools.com/tools/arxiv-api)** (No key): preprints.",
    "## APIs and MCP servers in the catalog",
    "- [SerpApi](https://agentready-tools.com/tools/serpapi): search.",
  ].join("\n");
  const links = checkedToolLinks(markdown, "https://agentready-tools.com/task/find-research-paper.md");
  assert.deepEqual(links.map((link) => link.slug), ["arxiv-api"]);
  assert.deepEqual(links[0].auths, ["keyless"]);
});

test("filters read free, keyless, and alternative-to", () => {
  const parsed = extractFilters("alternative to Alpaca for market data");
  assert.equal(parsed.filters.exclude_name, "alpaca");
  assert.match(parsed.taskPhrase, /market data/);
  const keyless = extractFilters("crypto price API without a key");
  assert.equal(keyless.filters.auth, "keyless");
});

test("alternative to a named tool does not drop the other tools", () => {
  const graph = {
    nodes: [
      { id: "task:get-stock-quote", type: "task", label: "Get a stock quote or market data" },
      { id: "tool:alpaca", type: "tool", label: "Alpaca", slug: "alpaca", auth: [], capabilities: [], text: "" },
      { id: "tool:alpha-vantage", type: "tool", label: "Alpha Vantage", slug: "alpha-vantage", auth: [], capabilities: [], text: "market" },
    ],
    edges: [
      { from: "tool:alpaca", rel: "solves", to: "task:get-stock-quote", sources: [] },
      { from: "tool:alpha-vantage", rel: "solves", to: "task:get-stock-quote", sources: [] },
    ],
  };
  const tasks = [{ id: "get-stock-quote", label: "Get a stock quote or market data", aliases: ["market data"], brands: [] }];
  const result = resolvePhrase(graph, tasks, "alternative to Alpaca for market data");
  assert.deepEqual(result.tools.map((tool) => tool.slug), ["alpha-vantage"]);
});

test("a lead-tool row puts the vendor page and section on the solves edge", () => {
  const graph = buildEvidenceGraph({
    tasks: [{ id: "search-code", label: "Search code" }],
    pages: new Map([["search-code", {
      markdown: "## Start here\n1. **[GitHub](https://agentready-tools.com/tools/github-mcp)** (GitHub account): search files.\n",
      page: "https://agentready-tools.com/task/search-code.md",
    }]]),
    liveTools: [{ slug: "github-mcp", name: "GitHub MCP server", category: "Official platform servers", description: "Official GitHub MCP server.", mcp: true }],
    catalog: [],
    leadTools: [{ task: "search-code", slug: "github-mcp", page: "https://github.com/github/github-mcp-server", section: "Repository Management", checked: "2026-12-01" }],
  });
  const edge = graph.edges.find((row) => row.rel === "solves");
  assert.equal(edge.from, "tool:github-mcp");
  assert.equal(edge.to, "task:search-code");
  assert.deepEqual(edge.sources[1], {
    page: "https://github.com/github/github-mcp-server",
    field: "Repository Management",
    evidence: "checked 2026-12-01",
  });
});

test("reciprocal rank fusion keeps an item that both lists rank first", () => {
  const fused = rrf([["a", "b"], ["a", "c"]]);
  assert.equal(fused[0][0], "a");
});

test("arm D does not drop a tool because the query says mcp", () => {
  const index = buildRouteIndex({
    tasks: [{ id: "find-research-paper", label: "Find a research paper" }],
    pages: new Map(),
    liveTools: [
      { slug: "semantic-scholar", name: "Semantic Scholar", description: "Search academic papers. REST API.", mcp: false },
      { slug: "other-mcp", name: "Other MCP", description: "An MCP server for mail.", mcp: true },
    ],
    catalog: [],
    hubEdges: [["tool:semantic-scholar", "solves", "task:find-research-paper"]],
    leadTools: [],
  });
  const inventory = { tasks: [{ id: "find-research-paper", label: "Find a research paper", aliases: ["semantic scholar"], brands: [] }] };
  const card = answerCard(index, inventory, "semantic scholar mcp");
  assert.ok(card.tools.some((tool) => tool.slug === "semantic-scholar"));
});

test("arm D falls back to a tool edge when the task matcher misses", () => {
  const index = buildRouteIndex({
    tasks: [{ id: "transcribe-audio", label: "Transcribe audio" }],
    pages: new Map([["transcribe-audio", {
      markdown: "## Start here\n1. **[Deepgram](https://agentready-tools.com/tools/deepgram)** (API key): transcribe.\n",
      page: "https://agentready-tools.com/task/transcribe-audio.md",
    }]]),
    liveTools: [{ slug: "deepgram", name: "Deepgram", description: "Transcribe a wav file with speech to text.", mcp: false }],
    catalog: [],
    hubEdges: [],
    leadTools: [],
  });
  const inventory = { tasks: [{ id: "transcribe-audio", label: "Transcribe audio", aliases: [], brands: [] }] };
  const card = answerCard(index, inventory, "zzzz unmatched phrase wav");
  assert.equal(card.tasks[0]?.id, "transcribe-audio");
  assert.equal(card.debug.fallback, true);
  assert.ok(card.bytes < 600);
  assert.equal(card.agent.tools.length <= 5, true);
});

test("missing free_tier is not a verified yes", () => {
  const graph = {
    nodes: [
      { id: "tool:turso", type: "tool", free_tier: { available: "yes" } },
      { id: "tool:figma", type: "tool" },
    ],
    edges: [
      ["tool:turso", "solves", "task:query-database"],
      ["tool:figma", "solves", "task:find-design-assets"],
    ],
  };
  const set = tasksWithoutVerifiedFreeTier(graph, "solves");
  assert.deepEqual(set.task_ids, ["find-design-assets"]);
  assert.equal(set.missing_data_only, 1);
});
