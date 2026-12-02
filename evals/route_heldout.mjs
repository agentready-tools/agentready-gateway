// Offline held-out routing report for the --find helper. Not a CI gate.
// Usage: node evals/route_heldout.mjs [tasks.json]
// The agent picks from the task list in SKILL.md; only a model run (docs/benchmark.md, Stage 2) measures that.
import { readFileSync } from "node:fs";
const root = new URL("..", import.meta.url).pathname;
const modPath = root + "skills/agentready-navigator/scripts/get-route.mjs";
const invPath = process.argv[2] || root + "skills/agentready-navigator/references/tasks.json";
const heldPath = root + "evals/route-heldout.json";
const { findRoute } = await import(modPath);
const inv = JSON.parse(readFileSync(invPath, "utf8")); const held = JSON.parse(readFileSync(heldPath, "utf8")).cases;
const fetchImpl = async () => new Response("# T\n\n## Start here\n\n1. x\n", { status: 200, headers: { "content-type": "text/markdown" } });
for (const kind of ["plain", "indirect"]) {
  let top1 = 0, top3 = 0, any = 0, routed = 0, near = 0, sugg = 0;
  for (const c of held) {
    let r; try { r = await findRoute(c[kind], inv, { fetchImpl }); } catch { continue; }
    const first = r.id ? [r.id] : [];
    const cands = [...first, ...(r.candidates || []).map(x => x.id), ...(r.suggestions || [])];
    if (r.match === "find") routed++; else if (r.match === "near") near++; else if (r.suggestions?.length) sugg++;
    if (first[0] === c.task) top1++;
    if (cands.slice(0, 3).includes(c.task)) top3++;
    if (cands.includes(c.task)) any++;
  }
  console.log(`${kind.padEnd(8)} routed ${routed} near ${near} suggest-only ${sugg} | right task first ${top1}/78, in first 3 ${top3}/78, anywhere ${any}/78`);
}
