#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import * as fs from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const inventory = JSON.parse(await fs.readFile(new URL('../references/tasks.json', import.meta.url))).tasks;
const playbooks = JSON.parse(await fs.readFile(new URL('../references/playbooks.json', import.meta.url))).playbooks;
const routes = new Map(inventory.map(task => [task.id, new Set(task.keyless_action ? [`keyless:${task.id}`] : [])]));
const protocols = ['api', 'mcp', 'cli', 'browser'];
for (const { task_id, candidates } of playbooks) {
  for (const candidate of candidates) {
    const slug = candidate.slug;
    if (candidate.agentready_url === `https://agentready-tools.com/tools/${slug}`) {
      for (const protocol of protocols) routes.get(task_id)?.add(`catalog:${slug}:${protocol}`);
    }
  }
}
const routeIndex = JSON.parse(await fs.readFile(new URL('../references/route-index.json', import.meta.url)));
for (const { task, slug, provenance } of routeIndex.edges) {
  if (provenance !== 'start_here' || !/^[a-z0-9-]{1,80}$/.test(slug)) continue;
  for (const protocol of protocols) routes.get(task)?.add(`catalog:${slug}:${protocol}`);
}
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const TASK_ID = /^[a-z0-9-]{1,80}$/;
const PROFILE = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const outcomes = new Set(['verified_success', 'partial', 'failed']);
const evidence = new Set(['objective_check', 'user_confirmed', 'agent_reported', 'protocol_observed']);
const reasons = new Set(['none', 'auth_missing', 'access_denied', 'rate_limited', 'timeout', 'unavailable', 'schema_mismatch', 'output_invalid', 'unmet_constraint', 'cancelled', 'unknown']);
const millisecondsPerDay = 86_400_000;
const retention = 90 * millisecondsPerDay;
const maxEventsPerTask = 128;
const maxInput = 1024;
const marker = 'enabled-v1';

class UserInputError extends Error {}

function requireTask(task) {
  if (!routes.has(task)) throw new UserInputError('unknown_task');
}
function acceptedRoute(task, route) {
  return typeof route === 'string' && routes.get(task)?.has(route);
}
function validateAttempt(input) {
  const keys = ['attempt_id', 'task_id', 'route_id', 'outcome', 'evidence_kind', 'reason_code'];
  if (!input || Array.isArray(input) || Object.keys(input).length !== keys.length ||
      !keys.every(key => Object.hasOwn(input, key)) ||
      typeof input.attempt_id !== 'string' || !UUID.test(input.attempt_id) ||
      !acceptedRoute(input.task_id, input.route_id) || !outcomes.has(input.outcome) ||
      !evidence.has(input.evidence_kind) || !reasons.has(input.reason_code)) {
    throw new UserInputError('invalid_attempt');
  }
  if (input.outcome === 'verified_success' &&
      (!['objective_check', 'user_confirmed'].includes(input.evidence_kind) || input.reason_code !== 'none')) {
    throw new UserInputError('unverified_success');
  }
  return Object.fromEntries(keys.map(key => [key, input[key]]));
}

function nearestStateBase() {
  const override = process.env.AGENTREADY_EXPERIENCE_STATE;
  if (override) {
    if (!isAbsolute(override)) throw new UserInputError('invalid_state_root');
    return resolve(override);
  }
  const home = homedir();
  if (!isAbsolute(home)) throw new UserInputError('state_unavailable');
  if (process.platform === 'win32' && isAbsolute(process.env.LOCALAPPDATA || '')) return process.env.LOCALAPPDATA;
  if (process.platform === 'darwin') return join(home, 'Library', 'Application Support');
  return isAbsolute(process.env.XDG_STATE_HOME || '') ? process.env.XDG_STATE_HOME : join(home, '.local', 'state');
}
async function privateDir(path, create) {
  if (create) await fs.mkdir(path, { mode: 0o700 }).catch(error => {
    if (error.code !== 'EEXIST') throw error;
  });
  const stat = await fs.lstat(path);
  if (!stat.isDirectory() || stat.isSymbolicLink() ||
      (process.getuid && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) {
    throw new UserInputError('unsafe_state_directory');
  }
  return path;
}
async function workspaceState(profile, create = false) {
  if (!PROFILE.test(profile)) throw new UserInputError('invalid_profile');
  const base = nearestStateBase();
  if (create) await fs.mkdir(base, { recursive: true, mode: 0o700 });
  const root = await privateDir(join(await fs.realpath(base), 'agentready-navigator-experience'), create);
  const workspace = createHash('sha256').update(await fs.realpath(process.cwd())).digest('hex');
  return privateDir(join(root, `${workspace}-${profile}`), create);
}
async function smallFile(path) {
  const before = await fs.lstat(path);
  if (!before.isFile() || before.size > maxInput || before.isSymbolicLink() ||
      (process.getuid && (before.uid !== process.getuid() || (before.mode & 0o077)))) return null;
  const fd = await fs.open(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
  try {
    const checked = await fd.stat();
    if (!checked.isFile() || checked.dev !== before.dev || checked.ino !== before.ino) return null;
    const buffer = Buffer.alloc(maxInput + 1);
    const { bytesRead } = await fd.read(buffer, 0, buffer.length, 0);
    return bytesRead <= maxInput ? buffer.toString('utf8', 0, bytesRead) : null;
  } finally {
    await fd.close();
  }
}
async function enabled(state) {
  try { return (await smallFile(join(state, marker))) === '1\n'; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}
async function publish(path, text) {
  const temp = join(dirname(path), `.pending-${randomUUID()}`);
  const handle = await fs.open(temp, 'wx', 0o600);
  try {
    try { await handle.writeFile(text); await handle.sync(); }
    finally { await handle.close(); }
    // Same-directory hard link publishes the complete file and refuses to replace a prior attempt.
    await fs.link(temp, path);
    return true;
  } catch (error) {
    if (error.code === 'EEXIST') return false;
    throw error;
  } finally {
    await fs.unlink(temp);
  }
}
async function loadEvent(path, id, task, now) {
  try {
    const raw = await smallFile(path);
    if (!raw) return null;
    const { schema_version, stage, timestamp, ...attempt } = JSON.parse(raw);
    const time = typeof timestamp === 'string' ? Date.parse(timestamp) : NaN;
    if (schema_version !== 1 || stage !== 'verified_result' || !(time >= now - retention && time <= now) ||
        attempt.attempt_id !== id || attempt.task_id !== task) return null;
    return { schema_version, stage, timestamp: new Date(time).toISOString(), ...validateAttempt(attempt) };
  } catch (error) {
    if (error instanceof UserInputError || error instanceof SyntaxError || error.code === 'ENOENT' || error instanceof TypeError) return null;
    throw error;
  }
}
async function taskFiles(state, task, pending = false) {
  if (!TASK_ID.test(task)) throw new UserInputError('invalid_task_directory');
  try {
    const dir = await privateDir(join(state, task), false);
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries.filter(entry => entry.isFile() && (pending
      ? entry.name.startsWith('.pending-') && UUID.test(entry.name.slice(9))
      : entry.name.endsWith('.json') && UUID.test(entry.name.slice(0, -5))))
      .map(entry => ({ id: entry.name.slice(0, -5), path: join(dir, entry.name) }))
      .sort((a, b) => a.id.localeCompare(b.id));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

export function interpretExperience(eligible, events, policy = 'observe') {
  if (policy !== 'observe') throw new UserInputError('unknown_policy');
  return eligible.slice(0, 3).map(route => {
    const counts = { verified_success: 0, partial: 0, failed: 0 };
    let last = null;
    for (const event of events) {
      if (event.route_id !== route) continue;
      counts[event.outcome]++;
      if (!last || event.timestamp > last.timestamp) last = event;
    }
    return last ? { route_id: route, counts, last: last.timestamp, evidence_kind: last.evidence_kind } : null;
  }).filter(Boolean);
}
async function readInput() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > maxInput) throw new UserInputError('input_too_large');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new UserInputError('invalid_json'); }
}
async function run(argv) {
  const args = argv.slice();
  let profile = 'default';
  if (args[0] === '--profile') {
    args.shift();
    profile = args.shift() || '';
  }
  const [command, ...params] = args;
  if (!['enable', 'disable', 'status', 'record', 'recall', 'export', 'prune', 'clear'].includes(command)) {
    throw new UserInputError('unknown_command');
  }
  if (command === 'clear' ? params.join(' ') !== '--confirm' :
      command === 'record' ? params.join(' ') !== '--stdin' :
      command !== 'recall' && params.length > 0) throw new UserInputError('invalid_arguments');
  if (command === 'recall') {
    const [task, ...eligible] = params;
    requireTask(task);
    if (eligible.length < 1 || eligible.length > 3 || eligible.some(route => !acceptedRoute(task, route))) {
      throw new UserInputError('invalid_routes');
    }
  }
  let state;
  try { state = await workspaceState(profile, command === 'enable'); }
  catch (error) {
    if (error.code === 'ENOENT' && command !== 'enable') return { status: 'disabled' };
    throw error;
  }
  const active = await enabled(state);
  const now = Date.now();
  if (command === 'status') return { status: active ? 'enabled' : 'disabled' };
  if (command === 'enable') {
    if (!active && !await publish(join(state, marker), '1\n')) {
      if (!await enabled(state)) throw new UserInputError('invalid_state_marker');
    }
    return { status: 'enabled' };
  }
  if (command === 'disable') {
    await fs.unlink(join(state, marker)).catch(error => { if (error.code !== 'ENOENT') throw error; });
    return { status: 'disabled' };
  }
  if (command === 'clear') {
    // A newer task inventory can omit a task whose events still belong to this profile.
    const directories = await fs.readdir(state, { withFileTypes: true });
    for (const { name } of directories.filter(entry => entry.isDirectory() && TASK_ID.test(entry.name))) {
      const files = [...await taskFiles(state, name), ...await taskFiles(state, name, true)];
      for (const entry of files) await removeEvent(entry.path);
    }
    return { status: 'cleared' };
  }
  if (command === 'export') {
    const events = [];
    for (const task of routes.keys()) {
      for (const entry of await taskFiles(state, task)) {
        const event = await loadEvent(entry.path, entry.id, task, now);
        if (event) events.push(event);
      }
    }
    events.sort((a, b) => a.timestamp.localeCompare(b.timestamp) || a.attempt_id.localeCompare(b.attempt_id));
    return { status: 'exported', schema_version: 1, events };
  }
  if (!active) return { status: 'disabled' };
  if (command === 'record') {
    const attempt = validateAttempt(await readInput());
    const dir = await privateDir(join(state, attempt.task_id), true);
    const path = join(dir, `${attempt.attempt_id}.json`);
    const files = await taskFiles(state, attempt.task_id);
    const prior = files.find(entry => entry.id === attempt.attempt_id);
    if (prior) return checkReplay(path, attempt, Date.now());
    if (files.length >= maxEventsPerTask) return { status: 'unavailable', reason: 'task_capacity' };
    const event = { schema_version: 1, stage: 'verified_result', timestamp: new Date().toISOString(), ...attempt };
    if (!await enabled(state)) return { status: 'disabled' };
    return await publish(path, JSON.stringify(event) + '\n') ? { status: 'recorded' } : checkReplay(path, attempt, Date.now());
  }
  if (command === 'recall') {
    const [task, ...eligible] = params;
    const events = [];
    for (const entry of (await taskFiles(state, task)).slice(0, maxEventsPerTask)) {
      const event = await loadEvent(entry.path, entry.id, task, now);
      if (event) events.push(event);
    }
    return { status: 'enabled', policy: 'observe', candidates: interpretExperience([...new Set(eligible)], events) };
  }
  let removed = 0;
  for (const task of routes.keys()) {
    for (const entry of await taskFiles(state, task, true)) {
      const stat = await fs.lstat(entry.path).catch(error => {
        if (error.code === 'ENOENT') return null;
        throw error;
      });
      if (stat && stat.mtimeMs < now - millisecondsPerDay) {
        await removeEvent(entry.path);
        removed++;
      }
    }
    for (const entry of await taskFiles(state, task)) {
      if (!await loadEvent(entry.path, entry.id, task, now)) {
        await removeEvent(entry.path);
        removed++;
      }
    }
  }
  return { status: 'pruned', removed };
}
async function removeEvent(path) {
  await fs.unlink(path).catch(error => { if (error.code !== 'ENOENT') throw error; });
}
async function checkReplay(path, attempt, now) {
  const previous = await loadEvent(path, attempt.attempt_id, attempt.task_id, now);
  if (previous && Object.keys(attempt).every(key => previous[key] === attempt[key])) return { status: 'duplicate' };
  return { status: 'rejected', reason: 'attempt_conflict' };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log(JSON.stringify(await run(process.argv.slice(2)))); }
  catch (error) {
    const inputError = error instanceof UserInputError;
    console.log(JSON.stringify({ status: inputError ? 'rejected' : 'unavailable', reason: inputError ? error.message : 'state_unavailable' }));
    process.exitCode = 1;
  }
}
