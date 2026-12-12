// SEAM-HOST-1: the hosting beta, for the operator of this Seam only (AJ, 10 Dec 2026). Seam puts a connected system live on
// AWS Amplify Gen 3 in Seam's own AWS account, with its own role, and records what each hosted app uses against the
// system's owner, each month, with an estimated cost. Nothing is charged. The address is the app's own *.amplify.app.
//
// This file holds the page, its actions, and the rules (what Seam can host, the cost estimate, the limits). It imports no
// node: module, so the old Worker front can still load the routes. The work itself (download, zip, deploy, meter, pause)
// is hosting-run.js, which only the Amplify server loads (as learn.js).
//
// The page is each system's "Look after it" (AJ, 10 Dec 2026): the owner and admins host the system's own repositories.
// While it is a beta, the server answers "not found" to anyone but the operator.

import { html } from "./html.js";
import { base, csrf } from "./pages.js";
import { MODEL } from "./facts.js";
import { serviceKind } from "./link.js";
import { systemRepositories } from "./model.js";
import { ADMINS, NotFoundError, OPERATOR } from "./roles.js";
import { notAllowed, redirect, text } from "./web.js";

export const APP_PREFIX = "seam-hosted-"; // the control role may act on apps of this name only (hosting/amplify/hosting-roles.sh)
export const appName = (systemId) => `${APP_PREFIX}${systemId}`;

// The limits (AJ, 10 Dec 2026): $5 an app and $10 for all hosted apps, each calendar month (UTC), as estimated. At a
// limit Seam pauses the app: it deploys a one-page "paused" site in its place (no server, so no compute), and nothing
// else until the operator presses Resume. ponytail: not access control, which needs an IAM Identity Center instance in
// this account (Sud0ops has its own in the organization's management account).
export const CAPS = Object.freeze({ app: 5, all: 10 });
// The account's Basic plan is shared with Seam itself (the competition entry must stay on it). Its monthly allowances
// are for the whole account: when one runs out, Seam's own site stops or its server pauses. So Seam pauses every hosted
// app once the account has used GUARD of any allowance, and keeps the rest for itself. Source: Amplify user guide,
// "Pricing and spend limits" and "Quotas for AWS Amplify Gen 3", read 10 Dec 2026.
export const ALLOWANCES = Object.freeze({ cpuHours: 5, memoryGbHours: 400, requests: 1_000_000, bytesOut: 100 * 1024 ** 3 });
export const GUARD = 0.8;
// SEAM-HOST-2 (AJ, 12 Dec 2026): open to every owner, one app each (the operator excepted). ponytail: the account's
// Basic plan is the real ceiling; the money caps and GUARD pause apps before it runs out.
export const MOST_APPS = 5; // live or on the way, at one time
export const ONE_EACH = 1; // the apps that one owner may host with Seam during the beta
export const MOST_DATABASES = 1; // Basic allows 2 backends in an account; Seam has one
// The overage rates of the Pro plan, the price this usage would have (USD). Data out and requests have no rate.
// ponytail: builds are not in the metrics; they are priced as BUILD_VCPU vCPU and BUILD_GB GB for their length, an
// assumption until Amplify says the size of a build. The real use of memory is the peak memory times the hours an
// instance was up, a lower bound of what Amplify counts.
export const RATES = Object.freeze({ vcpuHour: 0.12, gbHour: 0.0159, bcuHour: 0.1, BUILD_VCPU: 2, BUILD_GB: 4 });

const HOUR = 3600_000;

// --- What Seam can host, from the repository's own files (Learn keeps no HTML files and no amplify.jsonc, so the
// check reads the files that the deploy uploads). The answer: { ok, kind, build, database } or { ok: false, why }.

const SERVERS = ["express", "fastify", "koa", "hono", "@hono/node-server"];

export function stripJsonc(source) {
  let out = "";
  for (let at = 0; at < source.length; at++) {
    const c = source[at];
    if (c === '"') {
      const start = at;
      for (at++; at < source.length && source[at] !== '"'; at++) if (source[at] === "\\") at++;
      out += source.slice(start, at + 1);
    } else if (c === "/" && source[at + 1] === "/") {
      while (at < source.length && source[at] !== "\n") at++;
      out += "\n";
    } else if (c === "/" && source[at + 1] === "*") {
      at = source.indexOf("*/", at + 2);
      if (at < 0) break;
      at++;
    } else out += c;
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}

// SEAM-HOST-2 (AJ, 12 Dec 2026): a website is often not at the top. A built site sits in a folder that its host serves
// (public/, named by wrangler.jsonc or netlify.toml), and in a monorepo the website is one package of several. Seam
// looks there too, before it says it found nothing.
const SITE_FOLDERS = ["public", "dist", "build", "site", "www", "docs"];
const WEBSITE = /^(?:frontend|web|client|app|site|www|ui)$/;
const SPA_ROUTERS = ["react-router-dom", "react-router", "@tanstack/react-router", "vue-router", "wouter"];
const readOf = (files) => (path) => {
  const one = files.find((file) => file.path === path);
  return one ? new TextDecoder().decode(one.data) : null;
};
const parsed = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

// A website built by a bundler, in `dir` ("" for the top): its build and its output, or null.
function bundled(pkg, dir, files, member) {
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  const scripts = pkg.scripts ?? {};
  const tool = deps.vite ? ["Vite", "dist", "npx vite build"] : deps["react-scripts"] ? ["Create React App", "build", "npx react-scripts build"] : null;
  if (!tool) return null;
  const [name, out, fallback] = tool;
  const at = dir ? `${dir}/` : "";
  const lock = files.some((file) => file.path === `${at}package-lock.json` || (member && file.path === "package-lock.json"));
  const install = lock ? "npm ci" : "npm install";
  const run = scripts.build ? "npm run build" : fallback;
  const build = !dir ? { install, build: run, output: out } : member ? { install, build: scripts.build ? `npm run build --workspace=${dir}` : `cd ${dir} && ${fallback}`, output: `${at}${out}` } : { install: `cd ${dir} && ${install}`, build: `cd ${dir} && ${run}`, output: `${at}${out}` };
  return { ok: true, kind: `Static site (${name})`, build, database: false, spa: SPA_ROUTERS.some((one) => deps[one]), folder: dir };
}

// The workspace folders of a top package.json ("packages/*" and "apps/web" forms), as a test of one folder.
function inWorkspace(pkg, dir) {
  const globs = Array.isArray(pkg?.workspaces) ? pkg.workspaces : Array.isArray(pkg?.workspaces?.packages) ? pkg.workspaces.packages : [];
  return globs.some((glob) => typeof glob === "string" && (glob === dir || (glob.endsWith("/*") && dir.startsWith(glob.slice(0, -1)) && !dir.slice(glob.length - 1).includes("/"))));
}

// The one website package below the top, or null: a package.json at most three folders down whose packages build a
// site. Several: the one the owner chose (`answers.folder`; "?" is "I don't know": the first in path order), else the
// one whose folder is named like a website (frontend, web, client), else a question.
function websitePackage(files, top, answers) {
  const read = readOf(files);
  const found = [];
  for (const file of files) {
    const m = /^((?:[^/]+\/){0,2}[^/]+)\/package\.json$/.exec(file.path);
    if (!m || m[1].split("/").includes("node_modules")) continue;
    const pkg = parsed(read(file.path));
    const plan = pkg && bundled(pkg, m[1], files, inWorkspace(top, m[1]));
    if (plan) found.push(plan);
  }
  if (found.length <= 1) return found[0] ?? null;
  found.sort((a, b) => (a.folder < b.folder ? -1 : 1));
  const chosen = answers.folder === "?" ? found[0] : found.find((one) => one.folder === answers.folder);
  if (chosen) return chosen;
  const named = found.filter((one) => WEBSITE.test(one.folder.split("/").at(-1)));
  return named.length === 1 ? named[0] : { ok: false, why: "Seam found more than one website in it.", ask: found.map((one) => one.folder) };
}

// What a repository with no website is, in one plain sentence (AJ: "say so plainly, with no jargon").
const LANGUAGES = [
  [/(^|\/)composer\.json$|\.php$/, "a PHP app"],
  [/(^|\/)(requirements[^/]*\.txt|pyproject\.toml|manage\.py)$/, "a Python app"],
  [/(^|\/)Gemfile$/, "a Ruby app"],
  [/(^|\/)(pom\.xml|build\.gradle(\.kts)?)$/, "a Java app"],
  [/(^|\/)go\.mod$/, "a Go app"],
  [/(^|\/)(Dockerfile|compose\.ya?ml|docker-compose\.ya?ml)$/, "an app that runs in a container"],
];
export function notSupported(files) {
  const what = LANGUAGES.find(([test]) => files.some((file) => test.test(file.path)))?.[1];
  return what ? `Seam cannot host this on Amplify: it is ${what}, and Amplify runs JavaScript websites.` : NOTHING;
}

// Where a site runs now, guessed from its files, for "It already runs somewhere" (one of WHERE's keys, or "").
export function runsOn(files) {
  const has = (test) => files.some((file) => test.test(file.path));
  if (has(/^wrangler\.jsonc?$|^wrangler\.toml$/)) return "cloudflare";
  if (has(/^vercel\.json$/)) return "vercel";
  if (has(/^netlify\.toml$/)) return "netlify";
  if (has(/(^|\/)cdk\.json$|\.tf$|(^|\/)template\.ya?ml$|(^|\/)amplify\.yml$/)) return "aws";
  return "";
}
export const WHERE = Object.freeze({ aws: "Amazon Web Services", cloudflare: "Cloudflare", vercel: "Vercel", netlify: "Netlify", server: "Its own server", other: "Somewhere else", "?": "I don't know" });
export const WHO = Object.freeze({ developer: "A developer", agency: "An agency", me: "Me", "?": "I don't know" });

// A site with nothing to build: index.html at the top, or in the folder that its host serves.
function builtSite(files) {
  const read = readOf(files);
  const has = (dir) => files.some((file) => file.path === (dir ? `${dir}/index.html` : "index.html"));
  if (has("")) return ".";
  const wrangler = read("wrangler.jsonc") ?? read("wrangler.json");
  const named = [
    wrangler !== null ? parsed(stripJsonc(wrangler))?.pages_build_output_dir : null,
    /^\s*publish\s*=\s*["']([^"']+)["']/m.exec(read("netlify.toml") ?? "")?.[1],
  ].map((one) => (typeof one === "string" ? one.replace(/^\.\//, "").replace(/\/$/, "") : ""));
  return [...named, ...SITE_FOLDERS].find((dir) => dir && !dir.split("/").includes("..") && has(dir)) ?? null;
}

const NOTHING = "Seam found no website in it: no package.json and no index.html.";
const ADAPTERS = { nuxt: ["Nuxt", "@aws-amplifygen3/adapter-nuxt", "nuxt.config"], astro: ["Astro", "@aws-amplifygen3/adapter-astro", "astro.config"], "@sveltejs/kit": ["SvelteKit", "@aws-amplifygen3/adapter-sveltekit", "svelte.config or vite.config"] };

// The plan: { ok, kind, build, database, spa, folder }, or { ok: false, why } with `ask` (the website folders to choose
// from) or `change` (the request Seam prepares for "Ask for a change"). `answers` are the owner's (hosted_app.answers).
export function hostingPlan(files, answers = {}) {
  const read = readOf(files);
  const install = files.some((file) => file.path === "package-lock.json") ? "npm ci" : "npm install";
  const config = read("amplify.jsonc");
  if (config !== null) {
    let value;
    try {
      value = JSON.parse(stripJsonc(config));
    } catch {
      return { ok: false, why: "Its amplify.jsonc could not be read." };
    }
    const d = value?.deploy ?? {};
    if (typeof d.build !== "string" || typeof d.output_directory !== "string") return { ok: false, why: "Its amplify.jsonc has no deploy block with a build and an output folder." };
    return { ok: true, kind: "Amplify app", build: { install: typeof d.install === "string" ? d.install : install, build: d.build, output: d.output_directory }, database: value.backend !== undefined && value.backend !== null, migrations: value.backend?.migrationsDir ?? "" };
  }
  // A server app in another language, even one with a package.json for its styles (Laravel, Django): not a website to build here
  const top = LANGUAGES.slice(0, 5).find(([test]) => files.some((file) => !file.path.includes("/") && test.test(file.path)));
  if (top) return { ok: false, why: notSupported(files.filter((file) => !file.path.includes("/"))) };
  const manifest = read("package.json");
  const site = () => {
    const dir = builtSite(files);
    return dir === null ? null : { ok: true, kind: "Static site", build: { install: "true", build: "true", output: dir }, database: false, spa: false, folder: dir === "." ? "" : dir };
  };
  if (manifest === null) return websitePackage(files, null, answers) ?? site() ?? { ok: false, why: notSupported(files) };
  const pkg = parsed(manifest);
  if (pkg === null) return { ok: false, why: "Its package.json could not be read." };
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  const scripts = pkg.scripts ?? {};
  if (deps.next) return { ok: true, kind: "Next.js", build: { install, build: "npx @aws-amplifygen3/adapter-nextjs@1.1.0", output: ".amplify" }, database: false };
  for (const [dep, [name, adapter, config]] of Object.entries(ADAPTERS)) {
    if (deps[dep]) return { ok: false, why: `This ${name} app needs one small change in its code before it can go live.`, change: `Add Amplify Gen 3's ${name} adapter so that this app can be hosted on AWS Amplify: install the package ${adapter} as its documentation says, and set it as the adapter in ${config}. Change nothing else, and keep the app working as it does now.` };
  }
  const server = SERVERS.find((dep) => deps[dep]);
  if (server) {
    const entry = /^node\s+([\w./-]+\.(?:m?js|cjs))\s*$/.exec(scripts.start ?? "")?.[1] ?? (typeof pkg.main === "string" ? pkg.main : null);
    if (!entry || !files.some((file) => file.path === entry.replace(/^\.\//, ""))) return { ok: false, why: "Seam could not find which file starts its server (a start script \"node <file>\")." };
    const start = entry.replace(/^\.\//, "");
    // Amplify's Node.js adapter copies only the JavaScript the server needs, and does not change the working folder, so a
    // server that sends files from public/ finds none there. The adapter's static-plus-API mode serves public/ itself and
    // sends the server's own path prefixes to the server. ponytail: the prefixes are read from the start file's routes
    // (app.get("/api/..."), router.use("/x")); a server whose routes are elsewhere keeps the whole server and no public/.
    const prefixes = [...new Set([...(read(start) ?? "").matchAll(/\b(?:app|router|server)\.(?:get|post|put|patch|delete|all|use)\(\s*["'`](\/[A-Za-z0-9_-]+)/g)].map((one) => one[1]))];
    const split = files.some((file) => file.path.startsWith("public/")) && prefixes.length > 0 ? ` ${prefixes.map((one) => `--route ${one}`).join(" ")} --static-dir public` : "";
    return { ok: true, kind: "Node.js server", build: { install, build: `npx @aws-amplifygen3/adapter-nodejs@1.0.0 build --entrypoint ${start}${split}`, output: ".amplify" }, database: false };
  }
  return bundled(pkg, "", files, false) ?? websitePackage(files, pkg, answers) ?? site() ?? { ok: false, why: "Seam does not know how to build this website yet." };
}

// The files Seam uploads: the repository's own, and, for an app with its own routes and no amplify.jsonc, one that Seam
// writes into the upload only (the repository is not changed) with the plan's build and the fallback page, so a reload
// on /menu shows the app and not "Not Found".
export function uploadFiles(files, plan, name) {
  if (!plan.spa || files.some((file) => file.path === "amplify.jsonc")) return files;
  const value = { name, deploy: { install: plan.build.install, build: plan.build.build, output_directory: plan.build.output }, spa_fallback: "/index.html" };
  return [...files, { path: "amplify.jsonc", data: new TextEncoder().encode(`${JSON.stringify(value, null, 2)}\n`) }];
}

// --- The month's estimated cost (USD) of one app's usage row, and which limit, if any, stops it.

export function estimate(use) {
  const cpu = (use.cpu_ms / HOUR) * RATES.vcpuHour;
  const memory = (use.memory_mb_ms / 1024 / HOUR) * RATES.gbHour;
  const build = (use.build_ms / HOUR) * (RATES.BUILD_VCPU * RATES.vcpuHour + RATES.BUILD_GB * RATES.gbHour);
  const backend = (use.bcu_milli / 1000) * RATES.bcuHour;
  return Math.round((cpu + memory + build + backend) * 1_000_000); // micro-dollars, to keep whole numbers in the database
}

// The reason to pause, or null. `account` is the whole account's use this month (Seam's own included).
export function overLimit(appCost, allCost, account) {
  if (appCost >= CAPS.app * 1_000_000) return `This app reached its limit of $${CAPS.app} this month.`;
  if (allCost >= CAPS.all * 1_000_000) return `Hosted apps reached their limit of $${CAPS.all} this month.`;
  if (account) {
    const used = {
      cpuHours: account.cpu_ms / HOUR,
      memoryGbHours: account.memory_mb_ms / 1024 / HOUR,
      requests: account.requests,
      bytesOut: account.bytes_out,
    };
    for (const [key, most] of Object.entries(ALLOWANCES)) if (used[key] >= most * GUARD) return `The AWS account used ${Math.round((100 * used[key]) / most)}% of its free ${key === "bytesOut" ? "data out" : key === "requests" ? "requests" : key === "cpuHours" ? "compute" : "memory"} this month. Seam keeps the rest for itself.`;
  }
  return null;
}

export const monthOf = (now) => new Date(now).toISOString().slice(0, 7);

// --- "Look after it", the stage of each system: one row for each of its repositories. The owner and the admins of the
// system act on it (ADMINS, checked by roles.js on the server). While it is a beta, the page exists only for the
// operator of this Seam: anyone else gets "not found", and the bar shows the tab to the operator only (shell.js).

const STEP_WORDS = { waiting: ["Starting", "sx-wait"], deploying: ["Going live", "sx-wait"], live: ["Live", "sx-good"], failed: ["Did not go live", "sx-bad"], "not-ready": ["Not ready yet", "sx-idle"], question: ["Seam needs one answer", "sx-warn"], elsewhere: ["Runs elsewhere", "sx-idle"], pausing: ["Pausing", "sx-wait"], paused: ["Paused", "sx-warn"] };
const dollars = (micro) => `$${(micro / 1_000_000).toFixed(2)}`;
const mb = (bytes) => `${(bytes / 1024 ** 2).toFixed(1)} MB`;
const repoName = (repository) => repository.split("/").at(-1);
const ADDRESS_MOST = 200;

// The owner's answers and what Seam learned (hosting-run.js keeps them): where it runs now, the web address, who puts
// changes live, the website folder, Seam's guess, a question, a change to prepare, the settings Seam chose.
export const answersOf = (app) => {
  const value = app?.answers ? parsed(app.answers) : null;
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
};

// The app's name for one repository of a system: the first keeps seam-hosted-<system>, as the beta's first app has.
export const appFor = (systemId, repo) => (repo.suffix ? `${appName(systemId)}-r${repo.id}` : appName(systemId));

export const hostingOn = (req) => req.settings.hostingAccount !== ""; // every owner and admin (the rule ADMINS)
const isOperator = (req, personId) => req.settings.operator !== null && req.storage.one("SELECT host_id FROM person WHERE id = ?", personId)?.host_id === req.settings.operator;

// SEAM-HOST-2: the questions of "It already runs somewhere", with Seam's guess chosen.
function elsewhereForm(f, system, one, answers, label) {
  const pick = (name, words, chosen) => html`<select id="lw-${name}-${one.id}" name="${name}">${Object.entries(words).map(([key, word]) => html`<option value="${key}"${key === chosen ? " selected" : ""}>${word}</option>`)}</select>`;
  return html`<details class="fx-more"><summary>${label}</summary><form method="post" action="/systems/${system.id}/look-after" class="sx-form">${csrf(f)}<input type="hidden" name="repository" value="${one.id}">
<label for="lw-where-${one.id}">Where does it run now?</label>${pick("where", WHERE, answers.where ?? answers.guess ?? "?")}
<label for="lw-address-${one.id}">Its web address (if you know it)</label><input id="lw-address-${one.id}" type="text" name="address" inputmode="url" maxlength="${ADDRESS_MOST}" value="${answers.address ?? ""}" placeholder="https://">
<label for="lw-who-${one.id}">Who puts changes live?</label>${pick("who", WHO, answers.who ?? "?")}
<p><button class="sx-btn sx-btn-small" type="submit" name="do" value="elsewhere">Save</button></p></form></details>`;
}

// SEAM-HOST-2 (AJ, 12 Dec 2026: "dashboard view with relevant information for a non tech person, like what Amplify has
// provisioned"): one part of the system at a time, as a dashboard. How it is, in one sentence, with the link; its
// environments, each with its own address; four figures; one card for each thing Seam set up (and what its code uses
// elsewhere, from Learn's graph); the controls last and quiet; the developer's facts behind "Details".
const AI = new RegExp(["bedrock", "openai", "gemini", "vertex", "mistral", "cohere", MODEL.agents.provider.toLowerCase()].join("|"), "i"); // the model layer names its own provider (runner/model/)
export function usesOf(graph) {
  const nodes = graph?.nodes ?? [];
  const services = [...new Set(nodes.filter((one) => one.kind === "service").map((one) => one.label))].map((label) => ({ label, ...serviceKind(label) }));
  return {
    schedules: [...new Set(nodes.filter((one) => one.kind === "job" && ["cron", "schedule"].includes(one.job)).map((one) => one.label.replace(/^(cron|schedule) /, "")))],
    ai: services.filter((one) => AI.test(one.label)).map((one) => one.name),
    database: services.filter((one) => one.kind === "database").map((one) => one.name),
    other: services.filter((one) => !AI.test(one.label) && ["payments", "email", "files", "sign-in"].includes(one.kind)).map((one) => one.name),
  };
}

const VERDICT = {
  live: ["is live and working.", "good"], waiting: ["is on its way live.", "wait"], deploying: ["is on its way live.", "wait"], failed: ["did not go live.", "bad"],
  "not-ready": ["is not live yet.", "idle"], question: ["needs one answer from you.", "warn"], pausing: ["is being paused.", "warn"], paused: ["is paused.", "warn"],
};
const ENV_WORDS = { live: ["Live", "sx-good"], waiting: ["Going live", "sx-wait"], deploying: ["Going live", "sx-wait"], failed: ["Did not go live", "sx-bad"], "not-ready": ["Not ready", "sx-idle"], pausing: ["Pausing", "sx-wait"], paused: ["Paused", "sx-warn"], question: ["Needs an answer", "sx-warn"] };
const day = (at) => new Date(at).toISOString().slice(0, 10);

function card(icon, name, job, [chip, cls], fact = "", off = false) {
  return html`<article class="lk-svc${off ? " lk-off" : ""}"><div class="lk-svc-top"><span class="lk-svc-name"><span class="lk-ico" aria-hidden="true">${icon}</span>${name}</span><span class="sx-status ${cls}">${chip}</span></div><p>${job}</p>${fact ? html`<span class="lk-fact">${fact}</span>` : ""}</article>`;
}
const I = (d) => html`<svg viewBox="0 0 24 24">${d}</svg>`;
const ICONS = {
  web: I(html`<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/>`),
  server: I(html`<rect x="4" y="4" width="16" height="6" rx="1.5"/><rect x="4" y="14" width="16" height="6" rx="1.5"/>`),
  db: I(html`<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>`),
  clock: I(html`<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`),
  ai: I(html`<path d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/>`),
  plug: I(html`<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>`),
  link: I(html`<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>`),
};

function lookAfterPage(f, c) {
  const system = f.system;
  const one = c.part;
  const app = one.app;
  const answers = answersOf(app);
  const step = app?.step ?? "";
  const name = repoName(one.repository);
  const action = (todo, label, kind = "") => html`<form method="post" action="/systems/${system.id}/look-after">${csrf(f)}<input type="hidden" name="repository" value="${one.id}">${todo.startsWith("env:") ? html`<input type="hidden" name="environment" value="${todo.slice(4).split(":")[0]}">` : ""}<button class="sx-btn sx-btn-small${kind}" type="submit" name="do" value="${todo.startsWith("env:") ? todo.split(":")[2] : todo}">${label}</button></form>`;
  const support = action("support", "Request professional support", " sx-btn-quiet");
  const parts = c.repos.length > 1 ? html`<nav class="lk-parts" aria-label="Parts of this system">${c.repos.map((r) => html`<a class="lk-part" href="?part=${r.id}"${r.id === one.id ? html` aria-current="page"` : ""}>${repoName(r.repository)}</a>`)}</nav>` : "";
  const head = html`<div class="lk-head"><h1>Look after it <span class="sx-tag">Beta</span></h1>${parts}</div>${c.said ? html`<p class="sx-small" role="status">${c.said}</p>` : ""}`;
  let body;
  if (!app || step === "elsewhere") {
    const where = step === "elsewhere" ? html`<p>It runs on ${WHERE[answers.where] ?? WHERE["?"]}${answers.address ? html` at <a href="${answers.address}" rel="noopener">${answers.address.replace(/^https?:\/\//, "")}</a>` : ""}. Changes go live by: ${(WHO[answers.who] ?? WHO["?"]).toLowerCase()}. Seam keeps looking after its code.</p>` : "";
    body = html`<section class="lk-verdict"><span class="lk-dot lk-idle" aria-hidden="true"></span><div><b>${step === "elsewhere" ? `${name} runs elsewhere.` : `${name} is not live with Seam yet.`}</b>${where || html`<p>Seam works out how to put it live. Or tell Seam where it runs now.</p>`}</div></section>
<div class="lk-ways"><section class="lk-way"><h2>Host it with Seam</h2><p>Seam checks the code, sets up what it needs on AWS and puts it live. Every merge into ${one.branch} goes live by itself. You need no hosting account. Free in the beta, up to $${CAPS.app} a month.</p><div>${action("host", step === "elsewhere" ? "Host it with Seam instead" : "Host it with Seam", " sx-btn-primary")}</div></section>
<section class="lk-way"><h2>It already runs somewhere</h2><p>Three short questions${answers.guess ? ". Seam guessed from your code" : ""}.</p>${elsewhereForm(f, system, one, answers, step === "elsewhere" ? "Change the answers" : "Answer the questions")}</section></div>
<div class="lk-foot"><div class="fx-acts">${support}</div></div>`;
  } else {
    const [verdict, tone] = VERDICT[step] ?? ["", "idle"];
    const use = one.use;
    const envs = [app, ...one.others];
    const u = c.uses;
    const s = answers.settings;
    const server = ["Node.js server", "Next.js"].includes(app.kind);
    const live = step === "live";
    const question = step === "question" && Array.isArray(answers.ask) ? html`<form method="post" action="/systems/${system.id}/look-after" class="sx-form">${csrf(f)}<input type="hidden" name="repository" value="${one.id}"><fieldset><legend>Which part is the website people visit?</legend>${[...answers.ask, "?"].map((folder, at) => html`<p class="sx-choice"><input id="lw-f-${one.id}-${at}" type="radio" name="folder" value="${folder}"${at === 0 ? " checked" : ""}> <label for="lw-f-${one.id}-${at}">${folder === "?" ? "I don't know: Seam chooses" : folder}</label></p>`)}</fieldset><p><button class="sx-btn sx-btn-small sx-btn-primary" type="submit" name="do" value="answer">Answer</button></p></form>` : "";
    body = html`<section class="lk-verdict"><span class="lk-dot lk-${tone}" aria-hidden="true"></span><div><b>${name} ${verdict}</b><p>${app.said || (live ? `Live since ${day(app.changed)}. Seam puts every merge live by itself.` : "Seam works on it. This page shows each step.")}</p>${question}</div>${app.address && step !== "paused" ? html`<a class="sx-btn sx-btn-primary" href="${app.address}" rel="noopener">Open your site</a>` : ""}</section>
${step === "not-ready" && answers.change ? html`<div class="fx-acts">${action("prepare", "Prepare this change", " sx-btn-primary")}</div>` : ""}
<section class="lk-envs" aria-label="Where it runs">${envs.map((env) => {
      const [w, cls] = ENV_WORDS[env.step] ?? ["", "sx-idle"];
      return html`<div class="lk-env"><div class="lk-env-top"><b>${env.environment === "production" ? "Production" : "Staging"}</b><span class="sx-status ${cls}">${w}</span></div><p class="sx-small sx-muted">From ${env.branch}. Every merge into it goes live here.</p>${env.environment !== "production" && env.said ? html`<p class="sx-small">${env.said}</p>` : ""}${env.address ? html`<a class="lk-addr" href="${env.address}" rel="noopener">${env.address.replace("https://", "")}</a>` : html`<span class="sx-small sx-muted">Its address shows when it is live.</span>`}</div>`;
    })}${one.others.length === 0 ? html`<div class="lk-env lk-off"><div class="lk-env-top"><b>Staging</b><span class="sx-status sx-idle">Not set up</span></div><p class="sx-small sx-muted">Seam adds a staging site with its own address when the code has a develop or staging branch.</p></div>` : ""}</section>
<section class="lk-figs"><div class="lk-fig"><span class="lk-k">Visits this month</span><span class="lk-v">${use ? use.requests.toLocaleString("en") : 0}</span><span class="sx-small sx-muted">Since the 1st</span></div>
<div class="lk-fig"><span class="lk-k">Cost this month</span><span class="lk-v">${dollars(use?.cost ?? 0)}</span><progress class="lk-meter" max="${CAPS.app * 1e6}" value="${Math.min(use?.cost ?? 0, CAPS.app * 1e6)}" aria-label="Cost against the $${CAPS.app} limit">${Math.round(((use?.cost ?? 0) / (CAPS.app * 1e6)) * 100)}%</progress><span class="sx-small sx-muted">Not charged in the beta</span></div>
<div class="lk-fig"><span class="lk-k">Limit</span><span class="lk-v">$${CAPS.app}</span><span class="sx-small sx-muted">Seam pauses it there, so it never surprises you</span></div>
<div class="lk-fig"><span class="lk-k">Runs on</span><span class="lk-v">AWS</span><span class="sx-small sx-muted">Amplify, in Ireland. You need no account.</span></div></section>
<h2 class="lk-h2">What Seam set up for you</h2>
<section class="lk-svcs">${card(ICONS.web, "Website", s?.build === "true" ? "Shows your pages to visitors. Nothing to build: the pages are ready." : "Shows your pages to visitors.", live ? ["Live", "sx-good"] : ENV_WORDS[step] ?? ["", "sx-idle"], use ? `${use.requests} visits · ${mb(use.bytes_out)} sent` : "")}
${server ? card(ICONS.server, "App server", "Runs your app's code when someone visits.", live ? ["Live", "sx-good"] : ["Waiting", "sx-wait"], use ? `${(use.cpu_ms / 1000).toFixed(1)} seconds of work this month` : "") : card(ICONS.server, "App server", "Runs code when someone visits.", ["Not needed", "sx-idle"], "Your site is pages only", true)}
${app.has_database ? card(ICONS.db, "Database", "Keeps your app's data. AWS backs it up.", live ? ["Live", "sx-good"] : ["Waiting", "sx-wait"], use ? `${(use.bcu_milli / 1000).toFixed(2)} hours in use this month` : "") : u.database.length ? card(ICONS.db, "Database", `Your code uses ${u.database.join(", ")}. It keeps running where it is now.`, ["Elsewhere", "sx-idle"]) : card(ICONS.db, "Database", "Keeps data such as orders and customers.", ["Not used", "sx-idle"], "", true)}
${u.schedules.length ? card(ICONS.clock, "Scheduled jobs", "Your code runs tasks on a timetable. Seam does not run them here yet: ask for professional support.", ["Not set up yet", "sx-warn"], u.schedules.slice(0, 3).join(" · ")) : card(ICONS.clock, "Scheduled jobs", "Runs tasks on a timetable, such as a nightly report.", ["Not used", "sx-idle"], "", true)}
${u.ai.length ? card(ICONS.ai, "AI", `Your code uses ${u.ai.join(", ")}. It keeps running at that provider.`, ["Elsewhere", "sx-idle"]) : card(ICONS.ai, "AI", "Writes or answers with AI.", ["Not used", "sx-idle"], "", true)}
${u.other.length ? card(ICONS.plug, "Other services", `Your code also uses ${u.other.join(", ")}. They keep running where they are.`, ["Elsewhere", "sx-idle"]) : ""}
${card(ICONS.link, "Your own address", "Shows your site at a name you own, such as shop.co.za.", ["Coming soon", "sx-wait"], "", true)}</section>
<div class="lk-foot"><div class="fx-acts">${envs.map((env) => {
      const label = envs.length > 1 ? (env.environment === "production" ? " production" : " staging") : "";
      return html`${env.step === "paused" ? action(`env:${env.environment}:resume`, `Resume${label}`) : ["live", "deploying"].includes(env.step) ? action(`env:${env.environment}:pause`, `Pause${label}`, " sx-btn-danger") : ""}${["live", "failed", "not-ready"].includes(env.step) ? action(`env:${env.environment}:again`, `Put the newest code live${label}`) : ""}`;
    })}${["not-ready", "failed"].includes(step) ? elsewhereForm(f, system, one, answers, "It already runs somewhere") : ""}${support}</div>
<details class="sx-small sx-muted"><summary>Details for your developer</summary><p>Platform: AWS Amplify Gen 3, in Seam's AWS account (app ${app.app}). ${one.repository}${app.kind ? html` · ${app.kind}${app.has_database ? " with a database" : ""}` : ""}. ${envs.map((env) => `${env.environment} from ${env.branch}${env.sha ? ` at ${env.sha.slice(0, 7)}` : ""}`).join("; ")}.</p>${s ? html`<p>${s.build === "true" ? html`Nothing to build: Seam serves the folder ${s.output === "." ? "at the top" : html`<code>${s.output}</code>`} as it is.` : html`Folder ${s.folder || "the top"} · install <code>${s.install}</code> · build <code>${s.build}</code> · output <code>${s.output}</code>${s.fallback ? " · fallback page /index.html for the app's own routes" : ""}.`} Seam keeps these settings; the repository is not changed.</p>` : ""}${use ? html`<p>This month: ${mb(use.bytes_out)} sent, ${(use.build_ms / 60000).toFixed(1)} build minutes, ${(use.cpu_ms / 1000).toFixed(1)} CPU seconds, ${(use.bcu_milli / 1000).toFixed(2)} database hours.</p>` : ""}</details></div>`;
  }
  return base(f, c, {
    title: `Look after it · ${system.name} · Seam`,
    body: html`<main class="sx-body lk">${head}${body}<p class="sx-small sx-muted">This month: about ${dollars(c.total)} for this system, not charged in the beta. Seam pauses a part at $${CAPS.app} a month, and all hosted parts at $${CAPS.all}.</p></main>`,
  });
}

const SAID = "hosting_said";
export const KEPT_TEXT = "change_text"; // views.js's session key of the Ask for a change box: the box opens with these words

// What the operator reads about a request for support: the row's state, in Seam's words.
const supportSaid = (app) => (app ? `${STEP_WORDS[app.step]?.[0] ?? app.step}${app.said ? `: ${app.said}` : ""}` : "Not live yet").slice(0, 600);

export const lookAfter = {
  rule: ADMINS,
  run: (req) => {
    if (!hostingOn(req)) throw new NotFoundError(); // hosting is off on this Seam
    const system = req.system;
    const repos = systemRepositories(req.storage, system);
    const appOf = (repo, environment = "production") => req.storage.one("SELECT * FROM hosted_app WHERE system_id = ? AND repository = ? AND environment = ?", system.id, repo.repository, environment);
    if (req.method === "GET" || req.method === "HEAD") {
      const month = monthOf(req.now);
      const chosen = repos.find((one) => String(one.id) === req.query().get("part", "")) ?? repos[0];
      const app = appOf(chosen);
      const others = req.storage.all("SELECT * FROM hosted_app WHERE system_id = ? AND repository = ? AND environment != 'production' ORDER BY id", system.id, chosen.repository);
      const graph = req.storage.one("SELECT repo_graph.graph FROM repo_graph JOIN system_repository ON system_repository.id = repo_graph.system_repository_id WHERE system_repository.system_id = ? AND system_repository.repository = ? AND system_repository.removed IS NULL AND repo_graph.step = 'done' ORDER BY repo_graph.id DESC LIMIT 1", system.id, chosen.repository);
      const part = { ...chosen, app, others, use: app && req.storage.one("SELECT * FROM hosting_usage WHERE hosted_app_id = ? AND month = ?", app.id, month) };
      const total = req.storage.one("SELECT COALESCE(SUM(hosting_usage.cost), 0) AS cost FROM hosting_usage JOIN hosted_app ON hosted_app.id = hosting_usage.hosted_app_id WHERE hosted_app.system_id = ? AND hosting_usage.month = ?", system.id, month).cost;
      return req.page(lookAfterPage, { place: "look-after", repos, part, uses: usesOf(graph ? parsed(graph.graph) : null), total: Number(total), said: req.session.pop(SAID, "") });
    }
    if (req.method !== "POST") return notAllowed(["GET", "POST"]);
    const form = req.form();
    const todo = form.get("do", "");
    const repo = repos.find((one) => String(one.id) === form.get("repository", ""));
    if (!repo) return text(404, "This repository is not in this system.");
    const app = appOf(repo);
    const environment = form.get("environment", "production");
    if (!["production", "staging"].includes(environment)) return text(400, "This environment does not exist.");
    const row = environment === "production" ? app : appOf(repo, environment); // Pause, Resume and Deploy again act on one environment
    const back = `/systems/${system.id}/look-after?part=${repo.id}`;
    const say = (words) => (req.session.set(SAID, words), redirect(back));
    const owner = () => req.storage.one("SELECT person_id FROM membership WHERE system_id = ? AND role = 'owner' ORDER BY id LIMIT 1", system.id).person_id; // the use is the owner's, whoever pressed
    const answers = answersOf(app);
    const keep = (more) => JSON.stringify({ ...answers, ...more });
    if (todo === "host" && (app === null || app.step === "elsewhere")) {
      const person = owner();
      if (!isOperator(req, person) && req.storage.one("SELECT COUNT(*) AS n FROM hosted_app WHERE person_id = ? AND step != 'elsewhere' AND environment = 'production'", person).n >= ONE_EACH) return say(`During the beta, Seam hosts ${ONE_EACH} app for each owner, and this owner has one. Pause that one, or ask for professional support.`);
      if (app === null) req.storage.run("INSERT INTO hosted_app (system_id, person_id, app, repository, branch, step, made, changed) VALUES (?, ?, ?, ?, ?, 'waiting', ?, ?)", system.id, person, appFor(system.id, repo), repo.repository, repo.branch, req.now, req.now);
      else req.storage.run("UPDATE hosted_app SET step = 'waiting', branch = ?, said = '', changed = ? WHERE id = ?", repo.branch, req.now, app.id);
      return say("Seam starts within 5 minutes. It works out how to host it, then puts it live.");
    }
    if (todo === "elsewhere" && (app === null || ["elsewhere", "not-ready", "failed"].includes(app.step))) {
      const where = form.get("where", "?");
      const who = form.get("who", "?");
      const address = form.get("address", "").trim();
      if (!(where in WHERE) || !(who in WHO) || address.length > ADDRESS_MOST || (address !== "" && !/^https?:\/\/[^\s"'<>]+$/.test(address))) return text(400, "Seam could not read these answers. A web address starts with https://.");
      const value = keep({ where, who, address });
      if (app === null) req.storage.run("INSERT INTO hosted_app (system_id, person_id, app, repository, branch, step, answers, made, changed) VALUES (?, ?, ?, ?, ?, 'elsewhere', ?, ?, ?)", system.id, owner(), appFor(system.id, repo), repo.repository, repo.branch, value, req.now, req.now);
      else req.storage.run("UPDATE hosted_app SET step = 'elsewhere', said = '', answers = ?, changed = ? WHERE id = ?", value, req.now, app.id);
      return say("Saved. Seam keeps looking after the code, and knows where it runs.");
    }
    if (todo === "answer" && app?.step === "question") {
      const folder = form.get("folder", "");
      if (folder !== "?" && !(Array.isArray(answers.ask) && answers.ask.includes(folder))) return text(400, "Choose one of the parts on the page.");
      req.storage.run("UPDATE hosted_app SET step = 'waiting', said = '', answers = ?, changed = ? WHERE id = ?", keep({ folder, ask: null }), req.now, app.id);
      return say("Thank you. Seam puts it live within 5 minutes.");
    }
    if (todo === "prepare" && app?.step === "not-ready" && answers.change) {
      req.session.set(KEPT_TEXT, answers.change);
      return redirect(`/systems/${system.id}/change#ask`);
    }
    if (todo === "support") {
      req.storage.run("INSERT INTO support_request (system_id, person_id, repository, said, made) VALUES (?, ?, ?, ?, ?)", system.id, req.person.id, repo.repository, supportSaid(app), req.now);
      return say("Seam told the operator. They will get in touch with you.");
    }
    if (todo === "again" && row && ["live", "failed", "not-ready"].includes(row.step)) {
      req.storage.run("UPDATE hosted_app SET step = 'waiting', branch = ?, said = '', changed = ? WHERE id = ?", environment === "production" ? repo.branch : row.branch, req.now, row.id);
      return say("Seam puts the newest code live within 5 minutes.");
    }
    if (todo === "pause" && row && ["live", "deploying"].includes(row.step)) {
      req.storage.run("UPDATE hosted_app SET step = 'pausing', paused = ?, said = ?, changed = ? WHERE id = ?", req.now, `Paused by ${req.person.login}.`, req.now, row.id);
      return say("Seam puts a paused page in its place within 5 minutes.");
    }
    if (todo === "resume" && row && row.step === "paused") {
      req.storage.run("UPDATE hosted_app SET step = 'waiting', paused = NULL, said = '', changed = ? WHERE id = ?", req.now, row.id);
      return say("Seam puts it live again within 5 minutes.");
    }
    return text(400, "This action does not apply to this repository now.");
  },
};

// SEAM-HOST-2 (AJ, 12 Dec 2026: "only inside Seam"): the operator's list of requests for professional support.
function supportPage(f, c) {
  const when = (at) => new Date(at).toISOString().slice(0, 16).replace("T", " ");
  return base(f, c, {
    title: "Support requests · Seam",
    body: html`<main class="sx-body"><div class="sx-head"><h1>Support requests</h1><p class="sx-lead">${c.open.length === 0 ? "Nobody is waiting for you." : `${c.open.length} waiting for you.`}</p></div>
${c.said ? html`<p class="sx-small" role="status">${c.said}</p>` : ""}
<ul class="sx-stack-s">${c.open.map((one) => html`<li class="sx-panel"><p><b>${one.login}</b> · ${one.name}${repoName(one.repository) === one.name ? "" : ` · ${repoName(one.repository)}`} · ${when(one.made)} UTC</p><p class="sx-small">${one.said}</p><div class="fx-acts"><a class="sx-btn sx-btn-small" href="/systems/${one.system_id}/look-after">Open</a><form method="post" action="/operator/support">${csrf(f)}<button class="sx-btn sx-btn-small sx-btn-quiet" type="submit" name="done" value="${one.id}">Mark as done</button></form></div></li>`)}</ul></main>`,
  });
}

export const supportRequests = {
  rule: OPERATOR,
  run: (req) => {
    if (req.method === "POST") {
      req.storage.run("UPDATE support_request SET done = ? WHERE id = ? AND done IS NULL", req.now, Number(req.form().get("done", "0")));
      req.session.set(SAID, "Marked as done.");
      return redirect("/operator/support");
    }
    if (req.method !== "GET" && req.method !== "HEAD") return notAllowed(["GET", "POST"]);
    const open = req.storage.all("SELECT support_request.*, person.login, system.name FROM support_request JOIN person ON person.id = support_request.person_id JOIN system ON system.id = support_request.system_id WHERE support_request.done IS NULL ORDER BY support_request.made DESC LIMIT 100");
    return req.page(supportPage, { place: "", open, said: req.session.pop(SAID, "") });
  },
};
