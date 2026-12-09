// Seam's own scan of a system that came in through Seam's application (SEAM-APP (3), JavaScript
// only): what the system is built from, its known vulnerabilities, the support dates of what it
// runs on, and the host's own alerts, in plain words, ranked. No runner: the Durable Object's
// alarm drives it, one bounded step at a time, so that one invocation stays inside the free plan's
// 50 calls out and its small CPU, and a scan that stops half-way goes on from its last step.
//
// The host's pages are cited by their number in runner/githost/repositories.py ("page D8"). The
// open advisory service (OSV) is read at its API: its documentation's pages could not be reached
// from where this was built (STATUS.md says so); the shapes used here are the ones its API gave
// to a query by hand on 2026-11-20 (a batch query by name, ecosystem and version, or by purl, gives
// each query's ids in order, `{}` for none; /v1/vulns/{id} gives one advisory).
//
// What is kept: the findings (what, why, the fix, where, the source, when first and last seen,
// the issue filed for it), and the scan's own row: its step, when it ran and is due, the words it
// says. While one scan runs, its row also keeps the names and versions of the packages it read and
// the advisories' ids it still has to read; the row is emptied of them when the scan ends. Never
// kept: code, a lock file, an SBOM, a token, a secret's value.

import { DEMO_DIGEST } from "./demo.js";
import { HOST, REPOSITORY_APP } from "./facts.js";
import { AccessGone, jobToken } from "./appauth.js";
import { askHost, HostError, noAnswer } from "./hostapp.js";
import { note, systemRepositories } from "./model.js";
import SUPPORT from "./support.js";

export const VIA_APP = "app"; // system.via of a system that came in through Seam's application
export const ADVISORIES = "https://api.osv.dev/v1"; // the open advisory service: no account, no key
export const DAY = 24 * 3600 * 1000;
export const SPREAD = 6 * 3600 * 1000; // the daily looks of the systems are spread over six hours
export const CALLS_MOST = 30; // calls out of one alarm, every step together (the free plan allows 50)
export const LOCK_MOST = 256 * 1024; // a lock file larger than this is said, not read (measure-scan.mjs: its step's CPU)
export const SBOM_MOST = 1024 * 1024; // the host's SBOM is read up to this size; a larger one gives way to the lock files
export const PACKAGES_MOST = 2000; // packages of one system that one scan checks
export const QUERY_CHUNK = 250; // packages in one batch query of the advisory service
export const DETAILS_CHUNK = 12; // advisories read in one step
export const SBOM_WAITS = 6; // answers "not ready yet" before Seam reads the lock files instead
export const SBOM_WAIT_MS = 20 * 1000;
export const TRIES = 4; // a step that fails this many times ends the scan, said, until tomorrow
const AGENT = "seam-control-plane";

// The lock files Seam reads itself when the host gives no SBOM: at the top of the repository only.
export const LOCK_FILES = Object.freeze([
  ["composer.lock", "composer"],
  ["package-lock.json", "npm"],
  ["requirements.txt", "pypi"],
]);

// SEAM-AMPLIFY-1: the pages where a static site loads libraries from a CDN. Seam reads them and checks
// each library like a package of a lock file: jsDelivr's /npm/ and unpkg serve npm packages by their
// exact npm name and version; cdnjs has names of its own, so only those of CDNJS_NPM, whose npm
// package is the same library, are checked, and any other is said, not guessed.
export const CDN_PAGES = Object.freeze(["index.html", "public/index.html"]);
export const CDNJS_NPM = Object.freeze({
  jquery: "jquery", "twitter-bootstrap": "bootstrap", "lodash.js": "lodash", "moment.js": "moment", "underscore.js": "underscore",
  vue: "vue", react: "react", "react-dom": "react-dom", axios: "axios", d3: "d3", "font-awesome": "font-awesome", "Chart.js": "chart.js",
  "handlebars.js": "handlebars", "angular.js": "angular", "popper.js": "popper.js", select2: "select2", dompurify: "dompurify", "highlight.js": "highlight.js",
});
const CDN_SAID_MOST = 8; // the libraries named in one note; the rest are counted

// The libraries a page loads from jsDelivr (/npm/name@version), unpkg (name@version) or cdnjs
// (/ajax/libs/name/version/), each once, in the order of the page: [{ name, version, npm }], `npm`
// the npm package's name, or "" for a cdnjs library Seam cannot match.
export function cdnLibraries(html) {
  const found = new Map();
  const add = (name, version, npm) => {
    if (name && version && !found.has(`${name}@${version}`)) found.set(`${name}@${version}`, { name, version, npm });
  };
  const text = String(html);
  for (const m of text.matchAll(/https?:\/\/cdn\.jsdelivr\.net\/npm\/((?:@[a-z0-9._-]+\/)?[a-z0-9._-]+)@([0-9][0-9A-Za-z.+-]*)/gi)) add(m[1], m[2], m[1]);
  for (const m of text.matchAll(/https?:\/\/unpkg\.com\/((?:@[a-z0-9._-]+\/)?[a-z0-9._-]+)@([0-9][0-9A-Za-z.+-]*)/gi)) add(m[1], m[2], m[1]);
  for (const m of text.matchAll(/https?:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/([A-Za-z0-9._-]+)\/([0-9][0-9A-Za-z.+-]*)\//gi)) add(m[1], m[2], Object.hasOwn(CDNJS_NPM, m[1]) ? CDNJS_NPM[m[1]] : "");
  return [...found.values()];
}

const listed = (libraries) => {
  const named = libraries.slice(0, CDN_SAID_MOST).map((one) => `${one.name} ${one.version}`).join(", ");
  return libraries.length > CDN_SAID_MOST ? `${named}, and ${libraries.length - CDN_SAID_MOST} more` : named;
};
const libs = (n) => `${n} librar${n === 1 ? "y" : "ies"}`;

// What Seam says of one page: the libraries it checks, and those it could not match.
export function cdnNotes(path, libraries) {
  const checked = libraries.filter((one) => one.npm);
  const unmatched = libraries.filter((one) => !one.npm);
  const out = [];
  if (checked.length) out.push(`${path} loads ${libs(checked.length)} from a CDN (${listed(checked)}); Seam checks them like the packages of a lock file.`);
  if (unmatched.length) out.push(`${path} loads ${libs(unmatched.length)} from cdnjs that Seam cannot match to a package (${listed(unmatched)}), so check their versions by hand.`);
  return out;
}

// The kinds of a package address (purl) that the advisory service knows, and its name for each.
const ECOSYSTEMS = Object.freeze({ npm: "npm", composer: "Packagist", pypi: "PyPI", maven: "Maven", gem: "RubyGems", golang: "Go", cargo: "crates.io", nuget: "NuGet", hex: "Hex", pub: "Pub" });

// --- Scheduling: the alarm is set to the earliest scan due.

// The system's scan is due at `at`: its row made or set back to its start, and the alarm told.
export function scheduleScan(req, systemId, at) {
  req.storage.run(
    "INSERT INTO scan (system_id, state, step, cursor, next_at) VALUES (?, 'waiting', 'start', '{}', ?) ON CONFLICT (system_id) DO UPDATE SET state = 'waiting', step = 'start', cursor = '{}', error = '', next_at = excluded.next_at",
    systemId,
    at,
  );
  if (typeof req.wake === "function") req.wake(at);
}

// The earliest time a scan is due, or null.
export function nextDue(storage) {
  const row = storage.one(
    "SELECT min(scan.next_at) AS at FROM scan JOIN system ON system.id = scan.system_id WHERE scan.state IN ('waiting', 'running', 'done') AND system.removed IS NULL AND system.access_lost IS NULL AND system.pairing_digest NOT LIKE ?", `${DEMO_DIGEST}%`,
  );
  return row?.at ?? null;
}

// Where in the six hours a system's daily look falls: always the same for one system.
export const spreadOf = (systemId) => ((systemId * 2654435761) % 4294967296) % SPREAD;

// --- Package addresses and versions.

export function fromPurl(purl) {
  if (typeof purl !== "string" || !purl.startsWith("pkg:") || purl.length > 500) return null;
  const plain = purl.slice(4).split("?")[0].split("#")[0];
  const at = plain.lastIndexOf("@");
  const slash = plain.indexOf("/");
  if (slash < 1 || at <= slash) return null;
  const type = plain.slice(0, slash).toLowerCase();
  const path = plain.slice(slash + 1, at);
  let version;
  try {
    version = decodeURIComponent(plain.slice(at + 1));
  } catch {
    return null;
  }
  const ecosystem = ECOSYSTEMS[type];
  if (!ecosystem || !version) return null;
  let parts;
  try {
    parts = path.split("/").map((part) => decodeURIComponent(part));
  } catch {
    return null;
  }
  const name = type === "maven" ? parts.join(":") : parts.join("/");
  return made(type, ecosystem, name, version);
}

function made(type, ecosystem, name, version) {
  const clean = String(version).replace(/^[vV](?=[0-9])/, "");
  if (!name || name.length > 214 || !clean || clean.length > 100 || /[\s\u0000-\u001f]/.test(name + clean)) return null;
  return { type, ecosystem, name, version: clean };
}

// "1.2.10" after "1.2.9": the leading numbers, then the rest as text.
export function compareVersions(a, b) {
  const split = (text) => {
    const found = /^([0-9]+(?:\.[0-9]+)*)(.*)$/.exec(text) ?? [text, "", text];
    return { numbers: found[1] ? found[1].split(".").map(Number) : [], rest: found[2] };
  };
  const x = split(a);
  const y = split(b);
  for (let at = 0; at < Math.max(x.numbers.length, y.numbers.length); at++) {
    const d = (x.numbers[at] ?? 0) - (y.numbers[at] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  if (x.rest === y.rest) return 0;
  if (x.rest === "") return 1; // 1.0.0 after 1.0.0-beta
  if (y.rest === "") return -1;
  return x.rest < y.rest ? -1 : 1;
}

// --- Reading what a system is built from.

// The host's SBOM (SPDX JSON, page D8): every package with an address the advisory service knows.
export function readSbom(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const list = value?.sbom?.packages ?? value?.packages;
  if (!Array.isArray(list)) return null;
  const found = [];
  for (const one of list) {
    const refs = Array.isArray(one?.externalRefs) ? one.externalRefs : [];
    for (const ref of refs) {
      if (ref?.referenceType !== "purl") continue;
      const parsed = fromPurl(ref.referenceLocator);
      if (parsed) found.push({ ...parsed, file: "" });
    }
  }
  return found;
}

export function readComposerLock(text) {
  const value = JSON.parse(text);
  const found = [];
  for (const group of ["packages", "packages-dev"]) {
    for (const one of Array.isArray(value?.[group]) ? value[group] : []) {
      const parsed = typeof one?.name === "string" && typeof one?.version === "string" ? made("composer", ECOSYSTEMS.composer, one.name.toLowerCase(), one.version) : null;
      if (parsed) found.push({ ...parsed, file: "composer.lock" });
    }
  }
  return found;
}

export function readNpmLock(text) {
  const value = JSON.parse(text);
  const found = [];
  if (value?.packages && typeof value.packages === "object") {
    for (const [path, one] of Object.entries(value.packages)) {
      const at = path.lastIndexOf("node_modules/");
      if (at < 0 || one?.link === true || typeof one?.version !== "string") continue;
      const parsed = made("npm", ECOSYSTEMS.npm, path.slice(at + "node_modules/".length), one.version);
      if (parsed) found.push({ ...parsed, file: "package-lock.json" });
    }
    return found;
  }
  const walk = (dependencies, depth) => {
    if (!dependencies || typeof dependencies !== "object" || depth > 30) return;
    for (const [name, one] of Object.entries(dependencies)) {
      const parsed = typeof one?.version === "string" ? made("npm", ECOSYSTEMS.npm, name, one.version) : null;
      if (parsed) found.push({ ...parsed, file: "package-lock.json" });
      walk(one?.dependencies, depth + 1);
    }
  };
  walk(value?.dependencies, 0);
  return found;
}

// requirements.txt: only the lines that pin one exact version ("name==1.2.3") can be checked.
export function readRequirements(text) {
  const found = [];
  let loose = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split("#")[0].trim();
    if (!line || line.startsWith("-")) continue;
    const pinned = /^([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*===?\s*([A-Za-z0-9.!+_-]+)\s*(?:;.*)?$/.exec(line);
    if (!pinned) {
      loose++;
      continue;
    }
    const parsed = made("pypi", ECOSYSTEMS.pypi, pinned[1].toLowerCase().replace(/[._]+/g, "-"), pinned[2]);
    if (parsed) found.push({ ...parsed, file: "requirements.txt" });
  }
  return { found, loose };
}

const READERS = { composer: readComposerLock, npm: readNpmLock };

// A package as the scan's row keeps it between steps: five plain values, to keep the row small.
const packed = (one) => [one.type, one.ecosystem, one.name, one.version, one.file];
const unpacked = ([type, ecosystem, name, version, file]) => ({ type, ecosystem, name, version, file });

function unique(packages) {
  const seen = new Set();
  const kept = [];
  for (const one of packages) {
    const key = `${one.ecosystem}\u0000${one.name}\u0000${one.version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(one);
  }
  return kept;
}

// --- Support dates (runner/tools/support.py, judge): a release line that ended, or ends within half a year.

const NEAR = 183 * DAY;
const BY_PACKAGE = new Map();
for (const [name, product] of Object.entries(SUPPORT.products)) for (const purl of product.purls) BY_PACKAGE.set(packageKey(purl), name);

function packageKey(purl) {
  const plain = purl.split("?")[0].split("#")[0];
  const at = plain.lastIndexOf("@");
  const head = at < 0 || plain.slice(at + 1).includes("/") ? plain : plain.slice(0, at);
  try {
    return decodeURIComponent(head).toLowerCase();
  } catch {
    return head.toLowerCase();
  }
}

const numbers = (version) => {
  const found = /^[0-9]+(?:\.[0-9]+)*/.exec(version.replace(/^[vV]/, ""));
  return found ? found[0].split(".").map(Number) : null;
};
const sameNumbers = (a, b) => a.length === b.length && a.every((n, at) => n === b[at]);

function stateOf(release, today) {
  const [, end, ended] = release;
  if (end === null) return ended ? "ended" : "supported";
  const when = Date.parse(`${end}T00:00:00Z`);
  if (when <= today) return "ended";
  return when <= today + NEAR ? "ending" : "supported";
}

export function supportOf(one, today) {
  const typed = one.type === "maven" ? one.name.replace(":", "/") : one.name;
  const name = BY_PACKAGE.get(`pkg:${one.type}/${typed}`.toLowerCase());
  if (!name) return null;
  const product = SUPPORT.products[name];
  const mine = numbers(one.version);
  if (!mine) return null;
  const lines = product.releases.filter((release) => /^[0-9]+(?:\.[0-9]+)*$/.test(release[0]));
  for (let length = mine.length; length > 0; length--) {
    const release = lines.find((line) => sameNumbers(numbers(line[0]), mine.slice(0, length)));
    if (release) {
      const state = stateOf(release, today);
      const newest = lines.find((line) => stateOf(line, today) === "supported");
      // the lowest later line that still gets fixes (SEAM-JOBS-1: where a move that needs a person would go)
      const later = lines.filter((line) => stateOf(line, today) !== "ended" && compareVersions(line[0], release[0]) > 0).sort((a, b) => compareVersions(a[0], b[0]));
      return { product: name, label: product.label, line: release[0], end: release[1], state, newest: newest ? newest[0] : null, next: later.length ? later[0][0] : null };
    }
  }
  return null;
}

// The support of a package named as a finding's key names it (its ecosystem, as the advisory service calls it).
const TYPES = Object.fromEntries(Object.entries(ECOSYSTEMS).map(([type, ecosystem]) => [ecosystem, type]));
export const supportOfPackage = (ecosystem, name, version, today) => (TYPES[ecosystem] ? supportOf({ type: TYPES[ecosystem], name, version }, today) : null);

// --- Plain words, ranked.

const SEVERITY = { critical: 4, high: 3, moderate: 2, medium: 2, low: 1 };
const WHY = {
  4: "Critical: an attacker may be able to use this from the outside, and how is public. Fix it first.",
  3: "High: a serious weakness that is publicly known.",
  2: "Moderate: a known weakness that matters in some uses of it.",
  1: "Low: a minor known weakness.",
};
const SEVERITY_NAME = { 4: "critical", 3: "high", 2: "moderate", 1: "low" };
const clip = (text, most) => {
  const plain = String(text ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  return plain.length > most ? `${plain.slice(0, most - 1)}…` : plain;
};

export const SOURCES = Object.freeze({
  advisories: "the open advisory database (OSV)",
  support: "the support dates of endoflife.date",
  alerts: `${HOST}'s dependency alerts`,
  secrets: `${HOST}'s secret scanning`,
});

// One advisory of one package, in a founder's words.
export function advisoryFinding(one, advisory) {
  const rank = SEVERITY[String(advisory?.database_specific?.severity ?? "").toLowerCase()] ?? 2;
  const fixes = [];
  for (const affected of Array.isArray(advisory?.affected) ? advisory.affected : []) {
    if (affected?.package?.ecosystem !== one.ecosystem || String(affected?.package?.name ?? "").toLowerCase() !== one.name.toLowerCase()) continue;
    for (const range of Array.isArray(affected.ranges) ? affected.ranges : []) {
      for (const event of Array.isArray(range?.events) ? range.events : []) {
        if (typeof event?.fixed === "string" && event.fixed.length <= 100 && compareVersions(event.fixed, one.version) > 0) fixes.push(event.fixed);
      }
    }
  }
  fixes.sort(compareVersions);
  const id = clip(advisory?.id, 60);
  // The public CVE ids stay in the finding's source text (no new column): "the open advisory database (OSV), CVE-2019-10744".
  const cves = (Array.isArray(advisory?.aliases) ? advisory.aliases : []).filter((alias) => typeof alias === "string" && /^CVE-[0-9]{4}-[0-9]{4,7}$/.test(alias)).slice(0, 3);
  return {
    key: `vuln:${one.ecosystem}:${one.name}:${id}`,
    kind: "vulnerability",
    severity: SEVERITY_NAME[rank],
    rank,
    title: clip(advisory?.summary || `A known vulnerability in ${one.name}`, 160),
    what: `${one.name} ${one.version} has a known security problem (${id}).`,
    why: WHY[rank],
    fix: fixes.length ? `Move ${one.name} to version ${clip(fixes[0], 60)} or later.` : `No fixed version of ${one.name} is out yet: watch it, or replace it.`,
    place: one.file || "what the system is built from",
    source: cves.length ? `${SOURCES.advisories}, ${cves.join(", ")}` : SOURCES.advisories,
    aliases: (Array.isArray(advisory?.aliases) ? advisory.aliases : []).filter((alias) => typeof alias === "string").slice(0, 20),
  };
}

export function supportFinding(one, verdict) {
  const rank = verdict.state === "ended" ? 3 : 2;
  const when = verdict.end ? ` on ${verdict.end}` : "";
  return {
    key: `support:${verdict.product}:${verdict.line}`,
    kind: "support",
    severity: SEVERITY_NAME[rank],
    rank,
    title: verdict.state === "ended" ? `${verdict.label} ${verdict.line} no longer gets security fixes` : `${verdict.label} ${verdict.line} stops getting security fixes${when}`,
    what: verdict.state === "ended" ? `This system uses ${verdict.label} ${verdict.line}, whose support ended${when}.` : `This system uses ${verdict.label} ${verdict.line}, whose support ends${when}.`,
    why: "Problems found in it from then on are not fixed, by anyone: each one stays open.",
    fix: verdict.newest ? `Move to ${verdict.label} ${verdict.newest}, a line that is still supported.` : `Move to a line of ${verdict.label} that is still supported.`,
    place: one.file || "what the system is built from",
    source: SOURCES.support,
    aliases: [],
  };
}

export function alertFinding(alert) {
  const advisory = alert?.security_advisory ?? {};
  const rank = SEVERITY[String(advisory.severity ?? alert?.security_vulnerability?.severity ?? "").toLowerCase()] ?? 2;
  const name = clip(alert?.dependency?.package?.name ?? alert?.security_vulnerability?.package?.name, 120);
  const ecosystem = clip(alert?.dependency?.package?.ecosystem, 40);
  const fixed = alert?.security_vulnerability?.first_patched_version?.identifier;
  const ghsa = clip(advisory.ghsa_id, 60);
  return {
    key: `alert:${Number(alert?.number)}`,
    match: ghsa,
    kind: "vulnerability",
    severity: SEVERITY_NAME[rank],
    rank,
    title: clip(advisory.summary || `A known vulnerability in ${name}`, 160),
    what: `${name} has a known security problem (${ghsa || "an alert"}), which ${HOST} found too.`,
    why: WHY[rank],
    fix: typeof fixed === "string" && fixed ? `Move ${name} to version ${clip(fixed, 60)} or later.` : `No fixed version of ${name} is out yet: watch it, or replace it.`,
    place: clip(alert?.dependency?.manifest_path, 200) || ecosystem,
    source: SOURCES.alerts,
    aliases: [],
  };
}

// A secret left in the code: its kind and its file, never its value (Seam asks with hide_secret and reads no other field).
export function secretFinding(alert) {
  const kind = clip(alert?.secret_type_display_name || alert?.secret_type || "secret", 100);
  const path = clip(alert?.first_location_detected?.path, 300);
  return {
    key: `secret:${Number(alert?.number)}`,
    kind: "secret",
    severity: "critical",
    rank: 4,
    title: `A ${kind} was left in the code`,
    what: path ? `${HOST} found a ${kind} in ${path}.` : `${HOST} found a ${kind} in the code.`,
    why: "Anyone who can read the code, or an old copy of it, can use it as if they were you.",
    fix: `Revoke it where it was made, make a new one, and keep it out of the code (in ${HOST}'s secrets). Then close the alert on ${HOST}.`,
    place: path,
    source: SOURCES.secrets,
    aliases: [],
  };
}

// --- The steps.

class Calls {
  constructor(most) {
    this.left = most;
  }
  take(count) {
    if (count > this.left) return false;
    this.left -= count;
    return true;
  }
}

const rowOf = (storage, systemId) => storage.one("SELECT * FROM scan WHERE system_id = ?", systemId);
const hostHeaders = (token, accept = REPOSITORY_APP.accept) => ({ Accept: accept, Authorization: `Bearer ${token}`, "User-Agent": AGENT, [REPOSITORY_APP.apiVersion[0]]: REPOSITORY_APP.apiVersion[1] });

// One call to the host or the advisory service: the reply itself (for 202, 302, 404), bounded by the caller.
// `call` names it in the log when it fails.
export async function reach(fetcher, address, init, timeout, call) {
  try {
    return await fetcher(address, { ...init, redirect: "manual", signal: AbortSignal.timeout(timeout) });
  } catch (error) {
    throw Object.assign(noAnswer(error, timeout), { call });
  }
}

// The reply's bytes, or null when it holds more than `most` (the declared length is checked first, then the bytes as they come).
export async function bytesOf(reply, most) {
  const declared = Number(reply.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > most) {
    await reply.body?.cancel().catch(() => {});
    return null;
  }
  const reader = reply.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const chunks = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > most) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}

export async function textOf(reply, most) {
  const bytes = await bytesOf(reply, most);
  if (bytes === null) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

const COST = { start: 2, sbom: 3, locks: 1 + LOCK_FILES.length, pages: 1 + CDN_PAGES.length, advisories: 1, details: DETAILS_CHUNK, support: 0, alerts: 3, finish: 0 };

// F6: the look ends: what was not seen in it is gone (a finding of a repository that could not be read is kept, see `unreadable`).
function endLook(ctx, system, said) {
  const started = rowOf(ctx.storage, system.id).started;
  ctx.storage.run("UPDATE finding SET gone = ? WHERE system_id = ? AND gone IS NULL AND last_seen < ?", ctx.now, system.id, started);
  ctx.storage.run("UPDATE scan SET state = 'done', step = 'start', cursor = '{}', finished = ?, next_at = ?, error = '', said = ? WHERE system_id = ?", ctx.now, nextDaily(ctx.now, system.id), JSON.stringify(said), system.id);
}

// F6: Seam could not get a pass for one repository of a system of several (the host answers 404, 403 or 422: the repository is no
// longer given to Seam). The look says which repository, keeps that repository's findings as they were, and goes on with the others.
export class Unreadable extends Error {
  constructor(repository, cause) {
    super(`${repository} could not be read`);
    this.repository = repository;
    this.cause = cause;
  }
}
const GONE_STATUS = [403, 404, 422];

// Returns true when the look went on; false when every repository of the system is unreadable (the caller then stops the look as before).
function unreadable(ctx, system, scan, error) {
  const repos = systemRepositories(ctx.storage, system);
  const cursor = JSON.parse(scan.cursor);
  const at = repos.find((one) => one.repository === error.repository);
  if (at === undefined) return false;
  const lost = (cursor.lost ?? 0) + 1;
  if (lost >= repos.length) return false;
  let said = JSON.parse(scan.said);
  if (scan.step === "start" && at.id === repos[0].id) {
    ctx.storage.run("UPDATE scan SET started = ?, runs = runs + 1, said = '[]' WHERE system_id = ?", ctx.now, system.id);
    said = [];
  }
  said.push(`${at.repository}: Seam could not read this repository, because ${HOST} no longer gives Seam access to it. Its earlier findings stay as they were. Seam tries again at the next look.`);
  ctx.storage.run("UPDATE finding SET last_seen = ? WHERE system_id = ? AND repository_id = ? AND gone IS NULL AND last_seen < ?", rowOf(ctx.storage, system.id).started, system.id, at.id, rowOf(ctx.storage, system.id).started);
  note(ctx.storage, system.id, "Seam", `Seam could not read ${at.repository}: ${HOST} no longer gives Seam access to it. The look went on with the other repositories.`, ctx.now);
  const next = repos.find((one) => one.id > at.id);
  if (next === undefined) {
    endLook(ctx, system, said);
    return true;
  }
  ctx.storage.run("UPDATE scan SET step = 'start', cursor = ?, said = ?, error = '', next_at = ?, state = 'running' WHERE system_id = ?", JSON.stringify({ r: next.id, lost }), JSON.stringify(said), ctx.now, system.id);
  return true;
}

// One step of one system's scan, when the calls left allow it. Returns false when it must wait.
async function step(ctx, system, scan, calls) {
  if (!calls.take(COST[scan.step] ?? 0)) return false;
  const cursor = JSON.parse(scan.cursor);
  delete cursor.tries; // saved only when the step succeeds: the count of failures starts again
  const said = JSON.parse(scan.said);
  // SEAM-LEARN-1: with Learn on, one look reads every repository of the system, one after the other. `cursor.r`
  // is the id of the one it is on (absent for the first). With Learn off, or with one repository, nothing differs.
  const all = systemRepositories(ctx.storage, system);
  const repos = ctx.settings.learn ? all : all.slice(0, 1);
  const repo = cursor.r === undefined ? repos[0] : (repos.find((one) => one.id === cursor.r) ?? null); // null: removed during the look
  const say = (words) => said.push(repos.length > 1 ? `${repo.repository}: ${words}` : words);
  const save = (fields) => {
    const merged = { cursor: JSON.stringify(cursor), said: JSON.stringify(said), error: "", ...fields };
    ctx.storage.run("UPDATE scan SET step = ?, cursor = ?, said = ?, error = ?, next_at = ?, state = ? WHERE system_id = ?", merged.step, merged.cursor, merged.said, merged.error, merged.next_at ?? ctx.now, merged.state ?? "running", system.id);
  };
  const timeout = ctx.settings.SEAM_HOST_TIMEOUT_MS;
  // The look goes on to the repository after `from`, with a cursor of its own; false when there is none.
  const onward = (from) => {
    const next = repos.find((one) => one.id > from);
    if (next === undefined) return false;
    const lost = cursor.lost;
    for (const name of Object.keys(cursor)) delete cursor[name];
    cursor.r = next.id;
    if (lost) cursor.lost = lost; // F6: the count of repositories that could not be read stays for the look
    save({ step: "start" });
    return true;
  };
  const end = () => {
    endLook(ctx, system, said);
  };
  if (repo === null) {
    if (!onward(cursor.r)) end();
    return true;
  }
  const token = async (permissions) => {
    try {
      return await jobToken(ctx, { installation: system.installation_id, repository: repo.repository, permissions });
    } catch (error) {
      error.call ??= "token-mint";
      if (repos.length > 1 && error instanceof HostError && GONE_STATUS.includes(error.status)) throw new Unreadable(repo.repository, error); // F6
      throw error;
    }
  };

  if (scan.step === "start") {
    const scanToken = await token(REPOSITORY_APP.scan);
    if (repo.id === repos[0].id) {
      ctx.storage.run("UPDATE scan SET started = ?, runs = runs + 1, said = '[]' WHERE system_id = ?", ctx.now, system.id);
      said.length = 0;
    }
    const reply = await reach(ctx.fetch, REPOSITORY_APP.sbomRequest(repo.repository), { method: "GET", headers: hostHeaders(scanToken) }, timeout, "sbom-request");
    const text = reply.status === 201 || reply.status === 200 ? await textOf(reply, 64 * 1024) : (await reply.body?.cancel().catch(() => {}), null);
    let address = null;
    try {
      address = text === null ? null : JSON.parse(text)?.sbom_url;
    } catch {
      address = null;
    }
    // The report's own address must be the host's fetch address of this repository (page D8).
    if (typeof address === "string" && address.startsWith(REPOSITORY_APP.sbomFetch(repo.repository)) && /^[A-Za-z0-9-]{1,100}$/.test(address.slice(REPOSITORY_APP.sbomFetch(repo.repository).length))) {
      cursor.sbom = address;
      cursor.waits = 0;
      save({ step: "sbom", next_at: ctx.now + SBOM_WAIT_MS });
    } else {
      say(`${HOST} did not make its list of what this system is built from, so Seam reads the lock files itself.`);
      save({ step: "locks" });
    }
    return true;
  }

  if (scan.step === "sbom") {
    const scanToken = await token(REPOSITORY_APP.scan);
    const reply = await reach(ctx.fetch, cursor.sbom, { method: "GET", headers: hostHeaders(scanToken) }, timeout, "sbom-report");
    if (reply.status === 202) {
      await reply.body?.cancel().catch(() => {});
      cursor.waits = (cursor.waits ?? 0) + 1;
      if (cursor.waits >= SBOM_WAITS) {
        say(`${HOST}'s list of what this system is built from was not ready in time, so Seam read the lock files itself.`);
        save({ step: "locks" });
      } else save({ step: "sbom", next_at: ctx.now + SBOM_WAIT_MS });
      return true;
    }
    const location = reply.status === 302 ? reply.headers.get("location") : null;
    await reply.body?.cancel().catch(() => {});
    let packages = null;
    if (typeof location === "string" && location.startsWith("https://") && location.length <= 4096) {
      // A temporary address of the report: asked without Seam's token, which goes to the host's API alone.
      const report = await reach(ctx.fetch, location, { method: "GET", headers: { Accept: "application/json", "User-Agent": AGENT } }, timeout, "sbom-download");
      const text = report.status === 200 ? await textOf(report, SBOM_MOST) : (await report.body?.cancel().catch(() => {}), null);
      packages = text === null ? null : readSbom(text);
    }
    delete cursor.sbom;
    if (packages && packages.length) {
      const kept = unique(packages);
      if (kept.length > PACKAGES_MOST) say(`This system is built from more than ${PACKAGES_MOST} packages; Seam checked the first ${PACKAGES_MOST}.`);
      cursor.packages = kept.slice(0, PACKAGES_MOST).map(packed);
      save({ step: "pages" });
    } else {
      say(`${HOST}'s list of what this system is built from could not be read, so Seam read the lock files itself.`);
      save({ step: "locks" });
    }
    return true;
  }

  if (scan.step === "locks") {
    const scanToken = await token(REPOSITORY_APP.scan);
    const packages = [];
    const read = [];
    for (const [path, kind] of LOCK_FILES) {
      const reply = await reach(ctx.fetch, REPOSITORY_APP.contents(repo.repository, path), { method: "GET", headers: hostHeaders(scanToken, REPOSITORY_APP.raw) }, timeout, "lock-files");
      if (reply.status === 404) {
        await reply.body?.cancel().catch(() => {});
        continue;
      }
      if (reply.status !== 200) {
        await reply.body?.cancel().catch(() => {});
        say(`Seam could not read ${path} (the host answered ${reply.status}).`);
        continue;
      }
      const text = await textOf(reply, LOCK_MOST);
      if (text === null) {
        say(`${path} is larger than ${LOCK_MOST / 1024} KB, so Seam did not read it.`);
        continue;
      }
      try {
        if (kind === "pypi") {
          const { found, loose } = readRequirements(text);
          packages.push(...found);
          if (loose) say(`${loose} line${loose === 1 ? " of requirements.txt names" : "s of requirements.txt name"} no exact version, so Seam could not check ${loose === 1 ? "it" : "them"}.`);
        } else packages.push(...READERS[kind](text));
        read.push(path);
      } catch {
        say(`${path} is not what Seam reads, so Seam did not check it.`);
      }
    }
    if (!read.length) say("Seam found no composer.lock, package-lock.json or requirements.txt that it could read at the top of the repository, so it could not check the packages this system is built from.");
    else say(`Seam read ${read.join(", ")} itself.`);
    const kept = unique(packages);
    if (kept.length > PACKAGES_MOST) say(`This system is built from more than ${PACKAGES_MOST} packages; Seam checked the first ${PACKAGES_MOST}.`);
    cursor.packages = kept.slice(0, PACKAGES_MOST).map(packed);
    save({ step: "pages" });
    return true;
  }

  // SEAM-AMPLIFY-1: the libraries a page loads from a CDN, checked with the rest (CDN_PAGES).
  if (scan.step === "pages") {
    const scanToken = await token(REPOSITORY_APP.scan);
    const found = [];
    for (const path of CDN_PAGES) {
      const reply = await reach(ctx.fetch, REPOSITORY_APP.contents(repo.repository, path), { method: "GET", headers: hostHeaders(scanToken, REPOSITORY_APP.raw) }, timeout, "pages");
      if (reply.status !== 200) {
        await reply.body?.cancel().catch(() => {});
        continue;
      }
      const html = await textOf(reply, LOCK_MOST);
      if (html === null) {
        say(`${path} is larger than ${LOCK_MOST / 1024} KB, so Seam did not read it.`);
        continue;
      }
      const libraries = cdnLibraries(html);
      for (const line of cdnNotes(path, libraries)) say(line);
      for (const one of libraries) {
        const parsed = one.npm ? made("npm", ECOSYSTEMS.npm, one.npm, one.version) : null;
        if (parsed) found.push({ ...parsed, file: path });
      }
    }
    const kept = unique([...(cursor.packages ?? []).map(unpacked), ...found]);
    if (found.length && kept.length > PACKAGES_MOST) say(`This system is built from more than ${PACKAGES_MOST} packages; Seam checked the first ${PACKAGES_MOST}.`);
    cursor.packages = kept.slice(0, PACKAGES_MOST).map(packed);
    save({ step: cursor.packages.length ? "support" : "alerts" });
    return true;
  }

  if (scan.step === "advisories") {
    cursor.at ??= 0;
    cursor.hits ??= [];
    const chunk = cursor.packages.slice(cursor.at, cursor.at + QUERY_CHUNK).map(unpacked);
    const body = JSON.stringify({ queries: chunk.map((one) => ({ package: { name: one.name, ecosystem: one.ecosystem }, version: one.version })) });
    const value = await askHost(ctx.fetch, `${ADVISORIES}/querybatch`, { method: "POST", body, headers: { "Content-Type": "application/json", "User-Agent": AGENT } }, { timeout, most: 2 * 1024 * 1024 });
    const results = Array.isArray(value.results) ? value.results : [];
    if (results.length !== chunk.length) throw new HostError("the advisory service's answer has another shape");
    results.forEach((result, at) => {
      const ids = (Array.isArray(result?.vulns) ? result.vulns : []).map((one) => one?.id).filter((id) => typeof id === "string" && /^[A-Za-z0-9._:-]{1,80}$/.test(id));
      if (ids.length) cursor.hits.push({ p: cursor.at + at, ids: ids.slice(0, 50) });
    });
    cursor.at += chunk.length;
    const all = cursor.at >= cursor.packages.length;
    if (all) {
      // From here on only the packages with an advisory are kept in the row.
      cursor.packages = cursor.hits.map((hit) => cursor.packages[hit.p]);
      cursor.hits = cursor.hits.map((hit, at) => ({ p: at, ids: hit.ids }));
      cursor.todo = [...new Set(cursor.hits.flatMap((hit) => hit.ids))];
      cursor.made = {};
      delete cursor.at;
    }
    save({ step: all ? (cursor.todo.length ? "details" : "alerts") : "advisories" });
    return true;
  }

  if (scan.step === "details") {
    const ids = cursor.todo.splice(0, DETAILS_CHUNK);
    for (const id of ids) {
      const advisory = await askHost(ctx.fetch, `${ADVISORIES}/vulns/${encodeURIComponent(id)}`, { method: "GET", headers: { "User-Agent": AGENT } }, { timeout, most: 1024 * 1024 });
      for (const hit of cursor.hits.filter((one) => one.ids.includes(id))) {
        const one = unpacked(cursor.packages[hit.p]);
        const finding = advisoryFinding(one, advisory);
        const seen = (cursor.made[hit.p] ??= []);
        if (seen.includes(id) || finding.aliases.some((alias) => seen.includes(alias))) continue; // one problem under two names
        seen.push(id, ...finding.aliases);
        keep(ctx, system.id, finding, repo);
      }
    }
    save({ step: cursor.todo.length ? "details" : "alerts" });
    return true;
  }

  if (scan.step === "support") {
    for (const one of cursor.packages.map(unpacked)) {
      const verdict = supportOf(one, ctx.now);
      if (verdict && verdict.state !== "supported") keep(ctx, system.id, supportFinding(one, verdict), repo);
    }
    save({ step: "advisories" });
    return true;
  }

  if (scan.step === "alerts") {
    const scanToken = await token(REPOSITORY_APP.scan);
    const dependency = await reach(ctx.fetch, `${REPOSITORY_APP.dependencyAlerts(repo.repository)}?state=open&per_page=100`, { method: "GET", headers: hostHeaders(scanToken) }, timeout, "dependency-alerts");
    if (dependency.status === 200) {
      const text = await textOf(dependency, 4 * 1024 * 1024);
      const list = text === null ? null : safeList(text);
      if (list === null) say(`${HOST}'s dependency alerts could not be read this time.`);
      else for (const alert of list.slice(0, 100)) keepAlert(ctx, system.id, alertFinding(alert), rowOf(ctx.storage, system.id).started, repo);
    } else {
      await dependency.body?.cancel().catch(() => {});
      say(`${HOST}'s own dependency alerts are off for this repository, so Seam's own look is all there is. You can turn them on in the repository's settings on ${HOST}.`);
    }
    const secrets = await reach(ctx.fetch, `${REPOSITORY_APP.secretAlerts(repo.repository)}?state=open&per_page=100&hide_secret=true`, { method: "GET", headers: hostHeaders(scanToken) }, timeout, "secret-scanning");
    if (secrets.status === 200) {
      const text = await textOf(secrets, 4 * 1024 * 1024);
      const list = text === null ? null : safeList(text);
      if (list === null) say(`${HOST}'s secret scanning could not be read this time.`);
      else for (const alert of list.slice(0, 100)) keep(ctx, system.id, secretFinding(alert), repo);
    } else {
      await secrets.body?.cancel().catch(() => {});
      say(`${HOST}'s secret scanning is off for this repository, so nobody is watching for passwords and keys left in the code. You can turn it on in the repository's settings on ${HOST}.`);
    }
    save({ step: "finish" });
    return true;
  }

  if (scan.step === "finish") {
    if (!onward(repo.id)) end();
    return true;
  }
  throw new HostError(`a step that Seam does not know (${scan.step})`);
}

export function safeList(text) {
  try {
    const value = JSON.parse(text);
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

// The next daily look: the next time of this system's own place in the six hours after midnight
// (UTC) after `now`. That is today when the time is still ahead (a look by hand before it), else tomorrow.
export function nextDaily(now, systemId) {
  const today = now - (now % DAY) + spreadOf(systemId);
  return today > now ? today : today + DAY;
}

// A finding found again keeps its first day and its issue; one found for the first time is new.
// SEAM-LEARN-1: it names its repository, and the key of a repository that the system did not begin with
// ends in that repository's mark, so that the same package in two repositories is two findings.
function keep(ctx, systemId, finding, repo) {
  ctx.storage.run(
    `INSERT INTO finding (system_id, key, kind, severity, rank, mark, source, title, what, why, fix, place, first_seen, last_seen, repository_id)
     VALUES (?, ?, ?, ?, ?, 'Checked', ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (system_id, key) DO UPDATE SET severity = excluded.severity, rank = excluded.rank, source = excluded.source, title = excluded.title, what = excluded.what, why = excluded.why, fix = excluded.fix, place = excluded.place, last_seen = excluded.last_seen, repository_id = excluded.repository_id, gone = NULL`,
    systemId,
    finding.key + repo.suffix,
    finding.kind,
    finding.severity,
    finding.rank,
    finding.source,
    finding.title,
    finding.what,
    finding.why,
    finding.fix,
    finding.place,
    ctx.now,
    ctx.now,
    repo.id,
  );
}

// A dependency alert of the host that Seam's own look found too is the same finding, with both sources.
function keepAlert(ctx, systemId, finding, started, repo) {
  const same = finding.match
    ? ctx.storage.one("SELECT id, source FROM finding WHERE system_id = ? AND kind = 'vulnerability' AND key LIKE ? AND last_seen >= ?", systemId, `vuln:%:${finding.match}${repo.suffix}`, started)
    : null;
  if (same !== null) {
    if (!same.source.includes(SOURCES.alerts)) ctx.storage.run("UPDATE finding SET source = ? WHERE id = ?", `${same.source}; ${SOURCES.alerts}`, same.id);
    return;
  }
  keep(ctx, systemId, finding, repo);
}

// --- The alarm: the scans that are due, one bounded step after another, inside one invocation's calls.

export async function runDue(ctx, { calls = CALLS_MOST, steps = 40 } = {}) {
  const budget = new Calls(calls);
  let done = 0;
  for (let round = 0; round < steps; round++) {
    const due = ctx.storage.all(
      "SELECT scan.* FROM scan JOIN system ON system.id = scan.system_id WHERE scan.state IN ('waiting', 'running', 'done') AND scan.next_at <= ? AND system.removed IS NULL AND system.access_lost IS NULL AND system.pairing_digest NOT LIKE ? ORDER BY scan.next_at, scan.system_id LIMIT 1",
      ctx.now,
      `${DEMO_DIGEST}%`, // SEAM-AMPLIFY-1: the demo system is never looked at
    );
    if (!due.length) break;
    const scan = due[0];
    const system = ctx.storage.one("SELECT * FROM system WHERE id = ?", scan.system_id);
    if (scan.state !== "running") ctx.storage.run("UPDATE scan SET state = 'running', step = 'start', cursor = '{}' WHERE system_id = ?", system.id); // a new look: the day's, or one asked for
    if (scan.state !== "running") Object.assign(scan, { step: "start", cursor: "{}" });
    try {
      if (!(await step(ctx, system, { ...scan, state: "running" }, budget))) break;
      done++;
    } catch (caught) {
      let error = caught;
      if (error instanceof Unreadable) {
        if (unreadable(ctx, system, scan, error)) continue;
        error = error.cause; // every repository of the system is unreadable: as before
      }
      if (error instanceof AccessGone) {
        // Access taken away at the host: said, and stopped. No retry: a person gives it back on the host.
        ctx.storage.run("UPDATE system SET access_lost = ? WHERE id = ?", ctx.now, system.id);
        ctx.storage.run("UPDATE scan SET state = 'stopped', cursor = '{}', error = ? WHERE system_id = ?", `Seam's access to this repository was taken away on ${HOST}, so Seam stopped looking at it.`, system.id);
        note(ctx.storage, system.id, "Seam", `Seam's access to this repository was taken away on ${HOST}, so Seam stopped looking at it.`, ctx.now);
        continue;
      }
      if (!(error instanceof HostError)) throw error;
      const tries = (JSON.parse(scan.cursor).tries ?? 0) + 1;
      // SEAM-FIX-1: which call, what happened, the try and the wait; never a token or an address.
      const call = error.call ?? (scan.step === "advisories" || scan.step === "details" ? "advisory-service" : "a call");
      console.warn(`Seam scan: step ${scan.step}, call ${call} failed: ${error.how ?? error.message}; try ${tries} of ${TRIES}; ${tries >= TRIES ? "the look ends until tomorrow" : `next try in ${5 ** tries} minutes`}`);
      if (tries >= TRIES) {
        ctx.storage.run("UPDATE scan SET state = 'done', step = 'start', cursor = '{}', finished = ?, next_at = ?, error = ? WHERE system_id = ?", ctx.now, nextDaily(ctx.now, system.id), `Seam could not finish this look (${error.message}). It tries again at the next daily look.`, system.id);
      } else {
        const cursor = { ...JSON.parse(scan.cursor), tries };
        ctx.storage.run("UPDATE scan SET cursor = ?, error = ?, next_at = ? WHERE system_id = ?", JSON.stringify(cursor), error.message, ctx.now + 60 * 1000 * 5 ** tries, system.id);
      }
    }
  }
  return { steps: done, callsLeft: budget.left };
}
