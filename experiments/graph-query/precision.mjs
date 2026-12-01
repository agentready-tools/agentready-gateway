#!/usr/bin/env node
// Compare judged solves edges on the published graph and the evidence graph.
import { readFile } from "node:fs/promises";
import { readEdge } from "./query.mjs";

function slugs(graph, taskId) {
  const out = [];
  for (const raw of graph.edges) {
    const edge = readEdge(raw);
    if (edge.rel === "solves" && edge.to === "task:" + taskId) out.push(edge.from.slice(5));
  }
  return [...new Set(out)].sort();
}

function score(graph, judgments) {
  let precise = 0;
  let imprecise = 0;
  let unjudged = 0;
  let missedPrecise = 0;
  const unjudgedRows = [];
  for (const [taskId, row] of Object.entries(judgments.tasks)) {
    const got = new Set(slugs(graph, taskId));
    const good = new Set(row.precise);
    const bad = new Set(row.imprecise);
    for (const slug of got) {
      if (good.has(slug)) precise += 1;
      else if (bad.has(slug)) imprecise += 1;
      else {
        unjudged += 1;
        unjudgedRows.push(taskId + ":" + slug);
      }
    }
    for (const slug of good) if (!got.has(slug)) missedPrecise += 1;
  }
  const judged = precise + imprecise;
  return {
    edges: precise + imprecise + unjudged,
    precise,
    imprecise,
    unjudged,
    unjudged_rows: unjudgedRows,
    precision: judged ? precise / judged : null,
    missed_precise: missedPrecise,
  };
}

async function main() {
  const judgments = JSON.parse(await readFile(new URL("./edge-judgments.json", import.meta.url), "utf8"));
  const evidence = JSON.parse(await readFile(new URL("./graph-evidence.json", import.meta.url), "utf8"));
  const hub = JSON.parse(await readFile(new URL("./graph-hub.json", import.meta.url), "utf8"));
  const published = JSON.parse(await readFile("/agent/repos/agentready-tools-hub/graph.json", "utf8"));
  const report = {
    sample_tasks: Object.keys(judgments.tasks).length,
    hub_view: score(hub, judgments),
    evidence: score(evidence, judgments),
    published_bytes: Buffer.byteLength(JSON.stringify(published)),
    hub_view_bytes: Buffer.byteLength(JSON.stringify(hub)),
    evidence_bytes: Buffer.byteLength(JSON.stringify(evidence)),
    evidence_solves: evidence.counts.solves,
    hub_solves: hub.counts.solves,
    tasks_without_checked_tools: evidence.tasks_without_checked_tools,
  };
  console.log(JSON.stringify(report, null, 2));
}

if (process.argv[1] && process.argv[1].endsWith("precision.mjs")) main();
