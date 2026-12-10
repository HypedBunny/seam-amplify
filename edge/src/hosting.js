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
import { systemRepositories } from "./model.js";
import { ADMINS, NotFoundError } from "./roles.js";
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
export const MOST_APPS = 2; // live or on the way, at one time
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
const NEEDS_ADAPTER = { nuxt: "Nuxt", astro: "Astro", "@sveltejs/kit": "SvelteKit" };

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

export function hostingPlan(files) {
  const read = (path) => {
    const one = files.find((file) => file.path === path);
    return one ? new TextDecoder().decode(one.data) : null;
  };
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
  const manifest = read("package.json");
  if (manifest === null) {
    if (files.some((file) => file.path === "index.html")) return { ok: true, kind: "Static site", build: { install: "true", build: "true", output: "." }, database: false };
    return { ok: false, why: "It has no package.json and no index.html at the top." };
  }
  let pkg;
  try {
    pkg = JSON.parse(manifest);
  } catch {
    return { ok: false, why: "Its package.json could not be read." };
  }
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  const scripts = pkg.scripts ?? {};
  if (deps.next) return { ok: true, kind: "Next.js", build: { install, build: "npx @aws-amplifygen3/adapter-nextjs@1.1.0", output: ".amplify" }, database: false };
  for (const [dep, name] of Object.entries(NEEDS_ADAPTER)) if (deps[dep]) return { ok: false, why: `${name} needs Amplify's adapter in its code first. Seam can add it as a change later.` };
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
  if (deps.vite && scripts.build) return { ok: true, kind: "Static site (Vite)", build: { install, build: "npm run build", output: "dist" }, database: false };
  return { ok: false, why: "Seam does not know how to build it yet." };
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

const STEP_WORDS = { waiting: ["Starting", "sx-wait"], deploying: ["Going live", "sx-wait"], live: ["Live", "sx-good"], failed: ["Did not go live", "sx-bad"], "not-ready": ["Not ready for hosting yet", "sx-idle"], pausing: ["Pausing", "sx-wait"], paused: ["Paused", "sx-warn"] };
const dollars = (micro) => `$${(micro / 1_000_000).toFixed(2)}`;
const mb = (bytes) => `${(bytes / 1024 ** 2).toFixed(1)} MB`;
const repoName = (repository) => repository.split("/").at(-1);

// The app's name for one repository of a system: the first keeps seam-hosted-<system>, as the beta's first app has.
export const appFor = (systemId, repo) => (repo.suffix ? `${appName(systemId)}-r${repo.id}` : appName(systemId));

export const hostingOn = (req) => req.settings.hostingAccount !== "" && req.settings.operator !== null && req.person?.hostId === req.settings.operator;

function lookAfterPage(f, c) {
  const system = f.system;
  const row = (one) => {
    const app = one.app;
    const [words, cls] = app ? STEP_WORDS[app.step] : ["Not hosted yet", "sx-idle"];
    const action = (todo, label, danger = false) => html`<form method="post" action="/systems/${system.id}/look-after">${csrf(f)}<input type="hidden" name="repository" value="${one.id}"><button class="sx-btn sx-btn-small${danger ? " sx-btn-danger" : ""}" type="submit" name="do" value="${todo}">${label}</button></form>`;
    const acts = !app
      ? action("host", "Put it live")
      : html`${app.step === "paused" ? action("resume", "Resume") : ["live", "deploying"].includes(app.step) ? action("pause", "Pause", true) : ""}${["live", "failed", "not-ready"].includes(app.step) ? action("again", "Deploy again") : ""}`;
    const use = one.use;
    return html`<li class="sx-host"><p><b>${repoName(one.repository)}</b> <span class="sx-status ${cls}">${words}</span>${app?.address ? html` <a href="${app.address}" rel="noopener">${app.address.replace("https://", "")}</a>` : ""}</p>
${app?.said ? html`<p class="sx-small">${app.said}</p>` : ""}
${use ? html`<p class="sx-small sx-muted">This month: ${use.requests} visits · about ${dollars(use.cost)}, not charged in the beta</p>` : ""}
<div class="fx-acts">${acts}</div>
${app ? html`<details class="sx-small sx-muted"><summary>For your developer</summary><p>${one.repository}, branch ${one.branch}${app.kind ? html` · ${app.kind}${app.has_database ? " with a database" : ""}` : ""} · AWS Amplify app ${app.app} in Seam's account${use ? html` · ${mb(use.bytes_out)} sent, ${(use.build_ms / 60000).toFixed(1)} build minutes, ${(use.cpu_ms / 1000).toFixed(1)} CPU seconds, ${(use.bcu_milli / 1000).toFixed(2)} database hours` : ""}</p></details>` : ""}</li>`;
  };
  return base(f, c, {
    title: `Look after it · ${system.name} · Seam`,
    body: html`<main class="sx-body">
  <div class="sx-head"><h1>Look after it <span class="sx-tag">Beta</span></h1><p class="sx-lead">Seam puts each part of your system live and looks after where it runs. You need no hosting account of your own.</p></div>
  ${c.said ? html`<p class="sx-small" role="status">${c.said}</p>` : ""}
  <ul class="sx-stack-s">${c.repos.map(row)}</ul>
  <p class="sx-small sx-muted">This month: about ${dollars(c.total)} for this system, not charged in the beta. Seam pauses a part at $${CAPS.app} a month, and all hosted parts at $${CAPS.all}.</p>
</main>`,
  });
}

const SAID = "hosting_said";

export const lookAfter = {
  rule: ADMINS,
  run: (req) => {
    if (!hostingOn(req)) throw new NotFoundError(); // the beta: the operator only
    const system = req.system;
    const repos = systemRepositories(req.storage, system);
    const appOf = (repo) => req.storage.one("SELECT * FROM hosted_app WHERE system_id = ? AND repository = ?", system.id, repo.repository);
    if (req.method === "GET" || req.method === "HEAD") {
      const month = monthOf(req.now);
      const rows = repos.map((repo) => {
        const app = appOf(repo);
        return { ...repo, app, use: app && req.storage.one("SELECT * FROM hosting_usage WHERE hosted_app_id = ? AND month = ?", app.id, month) };
      });
      const total = req.storage.one("SELECT COALESCE(SUM(hosting_usage.cost), 0) AS cost FROM hosting_usage JOIN hosted_app ON hosted_app.id = hosting_usage.hosted_app_id WHERE hosted_app.system_id = ? AND hosting_usage.month = ?", system.id, month).cost;
      return req.page(lookAfterPage, { place: "look-after", repos: rows, total: Number(total), said: req.session.pop(SAID, "") });
    }
    if (req.method !== "POST") return notAllowed(["GET", "POST"]);
    const form = req.form();
    const todo = form.get("do", "");
    const repo = repos.find((one) => String(one.id) === form.get("repository", ""));
    if (!repo) return text(404, "This repository is not in this system.");
    const app = appOf(repo);
    const back = `/systems/${system.id}/look-after`;
    const say = (words) => (req.session.set(SAID, words), redirect(back));
    if (todo === "host" && app === null) {
      const owner = req.storage.one("SELECT person_id FROM membership WHERE system_id = ? AND role = 'owner' ORDER BY id LIMIT 1", system.id).person_id; // the use is the owner's, whoever pressed
      req.storage.run("INSERT INTO hosted_app (system_id, person_id, app, repository, branch, step, made, changed) VALUES (?, ?, ?, ?, ?, 'waiting', ?, ?)", system.id, owner, appFor(system.id, repo), repo.repository, repo.branch, req.now, req.now);
      return say("Seam starts within 5 minutes. It checks the code, then puts it live.");
    }
    if (todo === "again" && app && ["live", "failed", "not-ready"].includes(app.step)) {
      req.storage.run("UPDATE hosted_app SET step = 'waiting', branch = ?, said = '', changed = ? WHERE id = ?", repo.branch, req.now, app.id);
      return say("Seam puts the newest code live within 5 minutes.");
    }
    if (todo === "pause" && app && ["live", "deploying"].includes(app.step)) {
      req.storage.run("UPDATE hosted_app SET step = 'pausing', paused = ?, said = ?, changed = ? WHERE id = ?", req.now, `Paused by ${req.person.login}.`, req.now, app.id);
      return say("Seam puts a paused page in its place within 5 minutes.");
    }
    if (todo === "resume" && app && app.step === "paused") {
      req.storage.run("UPDATE hosted_app SET step = 'waiting', paused = NULL, said = '', changed = ? WHERE id = ?", req.now, app.id);
      return say("Seam puts it live again within 5 minutes.");
    }
    return text(400, "This action does not apply to this repository now.");
  },
};
