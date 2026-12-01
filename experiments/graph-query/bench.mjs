#!/usr/bin/env node
// Arms: A Navigator 0.4.13 --find, B hub graph, B-clean token overlap, B evidence graph,
// C hybrid of A with each graph. Expected answers were written before this run.
import { readFile, writeFile, access } from "node:fs/promises";
import { stem, findTasks, findRoute } from "../../skills/agentready-navigator/scripts/get-route.mjs";
import { readEdge } from "./query.mjs";
import { resolvePhrase } from "./resolve.mjs";
import { answerCard } from "./arm-d.mjs";

const STOP = new Set(["a", "an", "the", "and", "or", "for", "of", "in", "on", "to", "with", "from", "by", "via", "api", "mcp", "server", "data", "tool", "tools"]);

function tokens(value) {
  return new Set(String(value || "").toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length > 2 && !STOP.has(token)).map((token) => stem(token)));
}

function overlapGraph(hub, tasks) {
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const toolById = new Map(hub.nodes.filter((node) => node.type === "tool").map((node) => [node.id, node]));
  const edges = hub.edges.filter((raw) => {
    const edge = readEdge(raw);
    if (edge.rel !== "solves") return true;
    const task = taskById.get(edge.to.slice(5));
    const tool = toolById.get(edge.from);
    if (!task || !tool) return false;
    const hay = tokens([task.label, ...(task.aliases || []), ...(task.brands || [])].join(" "));
    const toolTokens = tokens([tool.label, tool.slug, tool.text].join(" "));
    for (const token of toolTokens) if (hay.has(token)) return true;
    return false;
  });
  return { ...hub, edges };
}

function toolsFromMarkdown(markdown) {
  const slugs = [];
  for (const match of String(markdown || "").matchAll(/https:\/\/agentready-tools\.com\/tools\/([a-z0-9-]+)/g)) {
    if (!slugs.includes(match[1])) slugs.push(match[1]);
  }
  return slugs.map((slug) => ({ slug }));
}

function agentBytes(value) {
  return Buffer.byteLength(JSON.stringify(value));
}

function scoreLookup(result, expected) {
  const top = result.tasks[0]?.id || null;
  const names = result.tools.slice(0, 3).map((tool) => tool.slug);
  const hits = expected.tools.filter((slug) => names.includes(slug)).length;
  return {
    top1: Boolean(top && expected.tasks.includes(top)),
    recall: expected.tools.length ? hits / expected.tools.length : 0,
    hit3: hits > 0,
    no_match: !top,
    task: top,
    tools: names,
  };
}

function mean(rows, key) {
  if (!rows.length) return null;
  return rows.reduce((sum, row) => sum + (row[key] ? 1 : 0), 0) / rows.length;
}

function meanNum(rows, key) {
  if (!rows.length) return null;
  return rows.reduce((sum, row) => sum + row[key], 0) / rows.length;
}

async function armA(phrase, inventory) {
  const scores = findTasks(phrase, inventory, 8);
  let result;
  try {
    result = await findRoute(phrase, inventory, {});
  } catch (error) {
    result = { status: "unavailable", reason: "retrieval_failed", message: String(error.message || error) };
  }
  const task = result.id ? [{ id: result.id, label: result.label }] : [];
  const tools = toolsFromMarkdown(result.markdown);
  const agent = {
    status: result.status,
    match: result.match || null,
    id: result.id || null,
    hint: result.hint || null,
    suggestions: result.suggestions || [],
    candidates: result.candidates || [],
    tools: tools.slice(0, 8),
  };
  return {
    tasks: task,
    tools,
    agent,
    bytes: result.returned_bytes || agentBytes(agent),
    debug: {
      find_scores: scores,
      match: result.match || null,
      status: result.status,
      hint: result.hint || null,
      suggestions: result.suggestions || [],
      notes: result.notes || [],
    },
  };
}

async function main() {
  const inventory = JSON.parse(await readFile(new URL("../../skills/agentready-navigator/references/tasks.json", import.meta.url), "utf8"));
  const expected = JSON.parse(await readFile(new URL("./expected.json", import.meta.url), "utf8"));
  const hub = JSON.parse(await readFile(new URL("./graph-hub.json", import.meta.url), "utf8"));
  const evidence = JSON.parse(await readFile(new URL("./graph-evidence.json", import.meta.url), "utf8"));
  const routeIndex = JSON.parse(await readFile(new URL("./route-index.json", import.meta.url), "utf8"));
  const clean = overlapGraph(hub, inventory.tasks);
  const graphs = {
    "B-hub": hub,
    "B-hub-clean": clean,
    "B-evidence": evidence,
  };
  const rows = [];
  for (const query of expected.queries) {
    const a = await armA(query.query, inventory);
    const graphsOut = {};
    for (const [name, graph] of Object.entries(graphs)) {
      graphsOut[name] = resolvePhrase(graph, inventory.tasks, query.query);
    }
    const d = query.kind === "task_set"
      ? { no_match: true, bytes: 0, debug: { skipped: "aggregate is not a card" } }
      : answerCard(routeIndex, inventory, query.query);
    const hybrids = {};
    if (query.kind !== "task_set") {
      for (const [name, graph] of Object.entries(graphs)) {
        hybrids["C-" + name.slice(2)] = a.tasks[0]
          ? resolvePhrase(graph, inventory.tasks, query.query, { forceTask: a.tasks[0].id })
          : graphsOut[name];
      }
    }
    const row = { id: query.id, set: query.set, query: query.query, kind: query.kind || "lookup" };
    if (query.kind === "task_set") {
      row.A = { no_match: !a.tasks[0], task: a.tasks[0]?.id || null, bytes: a.bytes };
      row.D = d;
      for (const [name, result] of Object.entries(graphsOut)) {
        row[name] = {
          count: result.tasks.length,
          missing_data_only: result.debug.missing_data_only,
          tasks_with_tools: result.debug.tasks_with_tools,
          bytes: agentBytes(result.agent),
          debug: result.debug,
        };
      }
    } else {
      row.A = { ...scoreLookup(a, query), bytes: a.bytes, debug: a.debug };
      row.D = { ...scoreLookup(d, query), bytes: d.bytes, debug: d.debug };
      for (const [name, result] of Object.entries(graphsOut)) {
        row[name] = { ...scoreLookup(result, query), bytes: agentBytes(result.agent), debug: result.debug };
      }
      for (const [name, result] of Object.entries(hybrids)) {
        const base = name.includes("evidence") ? "B-evidence" : name.includes("clean") ? "B-hub-clean" : "B-hub";
        row[name] = {
          ...scoreLookup(result, query),
          bytes: a.bytes + agentBytes(result.agent),
          debug: { forced_task: a.tasks[0]?.id || null, graph: base, ...result.debug },
        };
      }
    }
    rows.push(row);
    console.error(query.id, query.query);
  }
  const lookups = rows.filter((row) => row.kind === "lookup");
  const arms = ["A", "B-hub", "B-hub-clean", "B-evidence", "C-hub", "C-hub-clean", "C-evidence", "D"];
  function summarize(subset) {
    const out = {};
    for (const arm of arms) {
      const scored = subset.map((row) => row[arm]).filter(Boolean);
      out[arm] = {
        n: scored.length,
        top1: mean(scored, "top1"),
        recall_at_3: meanNum(scored, "recall"),
        hit_at_3: mean(scored, "hit3"),
        no_match: mean(scored, "no_match"),
        mean_bytes: Math.round(meanNum(scored, "bytes")),
      };
    }
    return out;
  }
  const summary = summarize(lookups.filter((row) => row.set !== "coverage"));
  const coverage = summarize(lookups.filter((row) => row.set === "coverage"));
  const bySet = {};
  for (const set of ["failures", "compositional"]) {
    bySet[set] = {};
    const subset = lookups.filter((row) => row.set === set);
    for (const arm of ["A", "B-hub", "B-evidence", "C-evidence"]) {
      const scored = subset.map((row) => row[arm]).filter(Boolean);
      bySet[set][arm] = {
        top1: mean(scored, "top1"),
        recall_at_3: meanNum(scored, "recall"),
        hit_at_3: mean(scored, "hit3"),
        no_match: mean(scored, "no_match"),
        mean_bytes: Math.round(meanNum(scored, "bytes") || 0),
      };
    }
  }
  const heldout = await scoreHeldOut(inventory, routeIndex);
  const output = {
    run_at: "2026-12-01",
    rerun: "arm D prototype v2 on the route index",
    navigator: "0.4.13",
    summary,
    coverage,
    by_set: bySet,
    heldout,
    aggregate: rows.find((row) => row.kind === "task_set"),
    rows,
  };
  await writeFile(new URL("./results.json", import.meta.url), JSON.stringify(output));
  console.log(JSON.stringify({ summary, coverage, by_set: bySet, heldout }, null, 2));
}

async function scoreHeldOut(inventory, routeIndex) {
  const url = new URL("./heldout-independent.json", import.meta.url);
  try {
    await access(url);
  } catch {
    return {
      skipped: true,
      reason: "heldout-independent.json is not in the repo. Another author writes it. The ship gate is not evaluated.",
    };
  }
  const file = JSON.parse(await readFile(url, "utf8"));
  const queries = (file.queries || []).filter((query) => query.kind !== "task_set");
  const scored = [];
  for (const query of queries) {
    const a = await armA(query.query, inventory);
    const d = answerCard(routeIndex, inventory, query.query);
    scored.push({ A: { ...scoreLookup(a, query), bytes: a.bytes }, D: { ...scoreLookup(d, query), bytes: d.bytes } });
  }
  function pack(key) {
    const rows = scored.map((row) => row[key]);
    return {
      n: rows.length,
      top1: mean(rows, "top1"),
      recall_at_3: meanNum(rows, "recall"),
      no_match: mean(rows, "no_match"),
      mean_bytes: Math.round(meanNum(rows, "bytes") || 0),
    };
  }
  const A = pack("A");
  const D = pack("D");
  const gate = D.recall_at_3 >= A.recall_at_3 + 0.15 && D.top1 >= A.top1 && D.no_match <= A.no_match;
  return {
    skipped: false,
    rule: "Ship only when recall@3 is at least 15 points above --find 0.4.13 and top-1 and no-match are no worse.",
    A,
    D,
    gate,
  };
}

if (process.argv[1] && process.argv[1].endsWith("bench.mjs")) main();
