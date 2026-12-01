// Scores `--find` v2 against a held-out query file. Used by tests/test_find_v2.mjs
// and runnable alone: node tests/find_v2_score.mjs [expected|heldout-independent|both] [--legacy]
// Scoring follows the files' own "scoring" notes: top1, recall@3, hit@3, no_match, bytes.
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { findRoute } from "../skills/agentready-navigator/scripts/get-route.mjs";
import { answerCard, findCard, loadRouteIndex } from "../skills/agentready-navigator/scripts/find-v2.mjs";

const NEG = { "negatives-dev": "negatives-dev", "negatives-heldout": "negatives-heldout" };
const fixture = (name) => new URL("./fixtures/find-v2/" + name + ".json", import.meta.url);
// "expected" is the original 22-query headline set (the file's "coverage" rows and the
// aggregate query are scored apart); "expected-coverage" is its 5 coverage rows.
export const SETS = {
  expected: { file: "expected", pick: (q) => q.set !== "coverage" },
  "expected-coverage": { file: "expected", pick: (q) => q.set === "coverage" },
  "heldout-independent": { file: "heldout-independent", pick: () => true },
};

export async function loadInputs() {
  const inventory = JSON.parse(await readFile(new URL("../skills/agentready-navigator/references/tasks.json", import.meta.url), "utf8"));
  return { inventory, index: await loadRouteIndex() };
}

export async function loadQueries(name) {
  const { file, pick } = SETS[name];
  return JSON.parse(await readFile(fixture(file), "utf8")).queries.filter(pick);
}

function toolsFromMarkdown(markdown) {
  const slugs = [];
  for (const m of String(markdown || "").matchAll(/https:\/\/agentready-tools\.com\/tools\/([a-z0-9-]+)/g)) if (!slugs.includes(m[1])) slugs.push(m[1]);
  return slugs;
}

export async function runOne(q, { inventory, index }, legacy = false, floorOff = false) {
  if (legacy) {
    const r = await findRoute(q.query, inventory, {}).catch(() => ({}));
    return { task: r.id || null, tools: toolsFromMarkdown(r.markdown), bytes: r.returned_bytes || 0 };
  }
  const { card, bytes, confidence } = answerCard(index, inventory, q.query);
  if (!confidence.confident && !floorOff) return { task: null, tools: [], bytes: Buffer.byteLength(JSON.stringify(findCard(q.query, inventory, index))), abstained: true };
  return { task: card.task?.id || null, tools: card.tools.map((t) => t.slug), bytes, alternates: card.alternates.map((a) => a.id) };
}

// False-positive rate on out-of-catalog queries: share that still get a "lookup" card.
export async function scoreNegatives(name, { floorOff = false } = {}) {
  const inputs = await loadInputs();
  const queries = JSON.parse(await readFile(fixture(NEG[name]), "utf8")).queries;
  const rows = queries.map((q) => {
    const { card, confidence } = answerCard(inputs.index, inputs.inventory, q.query);
    const answered = floorOff ? Boolean(card.task) : confidence.confident && Boolean(card.task);
    return { id: q.id, query: q.query, answered, task: card.task?.id || null };
  });
  return { n: rows.length, fp_rate: rows.filter((r) => r.answered).length / rows.length, rows };
}

export async function score(name, { legacy = false, floorOff = false } = {}) {
  const inputs = await loadInputs();
  // The aggregate query (no task or tool list) is left out of the means, as the files state.
  const queries = (await loadQueries(name)).filter((q) => q.tasks?.length && q.tools?.length);
  const rows = [];
  for (const q of queries) {
    const r = await runOne(q, inputs, legacy, floorOff);
    const top3 = r.tools.slice(0, 3);
    const hits = q.tools.filter((s) => top3.includes(s)).length;
    rows.push({ id: q.id, query: q.query, task: r.task, top1: Boolean(r.task && q.tasks.includes(r.task)), recall: hits / q.tools.length, hit3: hits > 0, no_match: !r.task, bytes: r.bytes, tools: top3 });
  }
  const mean = (key) => rows.reduce((sum, r) => sum + (typeof r[key] === "boolean" ? Number(r[key]) : r[key]), 0) / rows.length;
  return { n: rows.length, top1: mean("top1"), recall3: mean("recall"), hit3: mean("hit3"), no_match: mean("no_match"), mean_bytes: mean("bytes"), rows };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const which = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "both";
  const legacy = process.argv.includes("--legacy");
  const floorOff = process.argv.includes("--no-floor");
  for (const name of which === "both" ? [...Object.keys(SETS), ...Object.keys(NEG)] : [which]) {
    if (NEG[name]) {
      const n = await scoreNegatives(name, { floorOff });
      console.log(`${name} (${floorOff ? "no floor" : "floor"}) n=${n.n} false_positive_rate=${(100 * n.fp_rate).toFixed(1)}%`);
      continue;
    }
    const s = await score(name, { legacy, floorOff });
    const pct = (x) => (100 * x).toFixed(1) + "%";
    console.log(`${name} (${legacy ? "legacy 0.5.0" : floorOff ? "v2 no floor" : "v2 floor"}) n=${s.n} top1=${pct(s.top1)} recall@3=${pct(s.recall3)} hit@3=${pct(s.hit3)} no_match=${pct(s.no_match)} mean_bytes=${s.mean_bytes.toFixed(0)}`);
  }
}
