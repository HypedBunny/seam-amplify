// SEAM-HOST-1: the hosting beta's work, run by the schedule's tick on the Amplify server only (it loads node:zlib and
// node:crypto, as learn.js does). One tick does at most one start, then checks the deploys under way, then meters
// each hosted app once an hour and pauses an app at a limit (hosting.js holds the rules).
//
// A start: the code of the system's branch at its head (learn.js's download, with the repository application's read
// token), the check of hosting.js, the app (made once, in SCOPED mode, with the role seam-hosted-apps), a zip of the
// files as they are, the upload Amplify asks for, and a deployment to the app's production environment. Amplify
// installs and builds it in its own build service: Seam runs none of the system's code.

import { createHash } from "node:crypto";
import { crc32, deflateRawSync } from "node:zlib";
import { jobToken } from "./appauth.js";
import { REPOSITORY_APP } from "./facts.js";
import { answersOf, appName, APP_PREFIX, estimate, hostingPlan, MOST_APPS, MOST_DATABASES, monthOf, overLimit, runsOn, uploadFiles } from "./hosting.js";
import { archive, headOf } from "./learn.js";

export const HOSTED_ROLE = "seam-hosted-apps";
const METER_EVERY = 3600_000;

// --- A zip of [{ path, data }] (stored with deflate), as Amplify's upload wants. Every file gets the time 1980-01-01, so
// the same code gives the same zip and the same digest.
export function zip(files) {
  const parts = [];
  const central = [];
  let at = 0;
  for (const file of files) {
    const name = Buffer.from(file.path, "utf8");
    const packed = deflateRawSync(file.data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6); // the name is UTF-8
    head.writeUInt16LE(8, 8); // deflate
    head.writeUInt16LE(0, 10);
    head.writeUInt16LE(0x21, 12); // 1980-01-01
    head.writeUInt32LE(crc32(file.data), 14);
    head.writeUInt32LE(packed.length, 18);
    head.writeUInt32LE(file.data.length, 22);
    head.writeUInt16LE(name.length, 26);
    head.writeUInt16LE(0, 28);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(0x0314, 4); // made on Unix, version 2.0
    head.copy(entry, 6, 4, 30); // the same fields as the local header
    entry.writeUInt32LE(0o100644 * 0x10000, 38); // a plain file, rw-r--r--
    entry.writeUInt32LE(at, 42);
    central.push(entry, name);
    parts.push(head, name, packed);
    at += head.length + name.length + packed.length;
  }
  const size = central.reduce((sum, one) => sum + one.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...central, end]);
}

const missing = (error) => error?.name === "ResourceNotFoundException" || error?.name === "NotFoundException";

// A write to the app's row; with `onlyIn`, only while the row is still at that step. Two ticks can overlap (each lets the
// turn go while it waits for AWS), so a step claims its row before it waits, and writes back only if nobody moved it.
function set(ctx, app, fields, onlyIn = null) {
  const keys = Object.keys(fields);
  ctx.storage.run(`UPDATE hosted_app SET ${keys.map((key) => `${key} = ?`).join(", ")}, changed = ? WHERE id = ?${onlyIn ? " AND step = ?" : ""}`, ...keys.map((key) => fields[key]), ctx.now, app.id, ...(onlyIn ? [onlyIn] : []));
}

// The code of the system's branch, as learn.js reads it. A test passes its own `files`.
async function codeOf(ctx, app) {
  const system = ctx.storage.one("SELECT * FROM system WHERE id = ?", app.system_id);
  const repo = { repository: app.repository, branch: app.branch };
  const token = await jobToken(ctx, { installation: system.installation_id, repository: app.repository, permissions: REPOSITORY_APP.changeRead });
  const sha = await headOf(ctx, token, repo);
  return { sha, files: await archive(ctx, token, repo, sha) };
}

async function start(ctx, app, code = codeOf) {
  const busy = ctx.storage.one("SELECT COUNT(*) AS n FROM hosted_app WHERE step IN ('deploying', 'live') AND id != ?", app.id).n;
  if (!app.address && busy >= MOST_APPS) return set(ctx, app, { step: "not-ready", said: `The beta hosts at most ${MOST_APPS} apps at a time.` }, "deploying");
  const { sha, files } = await code(ctx, app);
  const answers = answersOf(app);
  const plan = hostingPlan(files, answers);
  // SEAM-HOST-2: what Seam learned is kept with the owner's answers: its guess of where the site runs now, a question
  // (which website people visit), a change in the code to prepare, and the settings Seam chose (for "Details")
  const keep = () => JSON.stringify({ ...answers, guess: runsOn(files), ask: plan.ask ?? null, change: plan.change ?? "", settings: plan.ok ? { folder: plan.folder ?? "", ...plan.build, fallback: Boolean(plan.spa) } : null });
  if (!plan.ok) return set(ctx, app, { step: plan.ask ? "question" : "not-ready", said: plan.why, answers: keep() }, "deploying");
  if (plan.database && ctx.storage.one("SELECT COUNT(*) AS n FROM hosted_app WHERE has_database = 1 AND id != ?", app.id).n >= MOST_DATABASES) return set(ctx, app, { step: "not-ready", said: `The free plan allows one hosted app with a database, and one is in use.` }, "deploying");
  const account = ctx.settings.hostingAccount;
  const build = { InstallCommand: plan.build.install, BuildCommand: plan.build.build, OutputDirectory: plan.build.output };
  try {
    await ctx.aws("amplify", "GetApp", { AppName: app.app });
    await ctx.aws("amplify", "UpdateApp", { AppName: app.app, Web: { BuildConfig: build } }); // the newest plan, for a deploy again
  } catch (error) {
    if (!missing(error)) throw error;
    const role = { ExecutionRoleArn: `arn:aws:iam::${account}:role/${HOSTED_ROLE}`, PermissionMode: "SCOPED" };
    await ctx.aws("amplify", "CreateApp", {
      AppName: app.app,
      Web: { BuildConfig: build },
      ...(plan.database ? { Backend: { MigrationsDirectory: plan.migrations || "" } } : {}),
      DefaultEnvironmentsConfiguration: ["PRODUCTION", "PREVIEW"].map((type) => ({ EnvironmentType: type, EnvironmentPermissionsConfig: role })),
      Tags: { seam: "hosting-beta", "seam-system": String(app.system_id), "seam-owner": String(app.person_id) },
    });
  }
  const source = await upload(ctx, uploadFiles(files, plan, app.app));
  const made = await ctx.aws("amplify", "CreateDeployment", { AppName: app.app, EnvironmentName: "production", SourceConfig: source, Description: `Seam: ${app.repository} at ${String(sha).slice(0, 7)}` });
  set(ctx, app, { kind: plan.kind, has_database: plan.database ? 1 : 0, deployment: made.DeploymentId, said: "", answers: keep() }, "deploying");
}

async function follow(ctx, app) {
  if (!app.deployment) {
    if (app.changed < ctx.now - 30 * 60_000) set(ctx, app, { step: "failed", said: "Seam stopped while it started this app. Press Deploy again." }, "deploying");
    return; // a start under way, in another tick
  }
  const got = await ctx.aws("amplify", "GetDeployment", { AppName: app.app, EnvironmentName: "production", DeploymentId: app.deployment });
  if (got.Status === "SUCCEEDED") set(ctx, app, { step: "live", address: (got.Aliases ?? []).find((one) => one.Type === "ENVIRONMENT")?.Url ?? app.address, said: "" }, "deploying");
  else if (["FAILED", "CANCELLED", "EXPIRED"].includes(got.Status)) set(ctx, app, { step: "failed", said: `Amplify could not put it live: ${String(got.StatusReason ?? got.Status).slice(0, 300)}` }, "deploying");
}

// --- Metering: this month's use, from Amplify's metrics, its deployments and its backend.

const sum = (result, id) => (result.MetricDataResults.find((one) => one.Id === id)?.Values ?? []).reduce((a, b) => a + b, 0);
const peak = (result, id) => Math.max(0, ...(result.MetricDataResults.find((one) => one.Id === id)?.Values ?? []));

// One app's metrics, or the whole account's when `app` is null. Exact dimension sets, so a split series is not counted twice.
async function metrics(ctx, app, from) {
  const where = app ? ` AppName="${app}"` : "";
  const q = (id, schema, metric, stat) => ({ Id: id, Expression: `${stat === "Maximum" ? "MAX" : "SUM"}(SEARCH('{AWS/AmplifyGen3,${schema}} MetricName="${metric}"${where}', '${stat}', 3600))`, Period: 3600 });
  const result = await ctx.aws("cloudwatch", "GetMetricData", {
    StartTime: new Date(from),
    EndTime: new Date(ctx.now),
    MetricDataQueries: [
      q("cpu", "AppName", "ComputeCpuTime", "Sum"),
      q("up", "AppName", "ComputeDuration", "Sum"),
      q("mem", "AppName", "ComputeMaxMemoryUsed", "Maximum"),
      q("req", "AppName,EnvironmentName", "WebRequests", "Sum"),
      q("out", "AppName,EnvironmentName", "WebDataTransferOut", "Sum"),
    ],
  });
  return { cpu_ms: sum(result, "cpu"), memory_mb_ms: sum(result, "up") * peak(result, "mem"), requests: sum(result, "req"), bytes_out: sum(result, "out") };
}

async function meter(ctx, app, from, month) {
  const use = await metrics(ctx, app.app, from);
  const listed = await ctx.aws("amplify", "ListDeploymentsForEnvironment", { AppName: app.app, EnvironmentName: "production" });
  use.build_ms = (listed.Deployments ?? []).filter((one) => one.StartedAt && one.EndedAt && new Date(one.StartedAt).getTime() >= from).reduce((all, one) => all + (new Date(one.EndedAt) - new Date(one.StartedAt)), 0);
  use.bcu_milli = app.has_database ? Math.round(1000 * ((await ctx.aws("amplify", "GetApp", { AppName: app.app })).Backend?.DatabaseUsage?.MonthlyBackendCapacityUnitHours ?? 0)) : 0;
  const cost = estimate(use);
  ctx.storage.run(
    "INSERT INTO hosting_usage (hosted_app_id, month, person_id, requests, bytes_out, cpu_ms, memory_mb_ms, build_ms, bcu_milli, cost, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (hosted_app_id, month) DO UPDATE SET requests = excluded.requests, bytes_out = excluded.bytes_out, cpu_ms = excluded.cpu_ms, memory_mb_ms = excluded.memory_mb_ms, build_ms = excluded.build_ms, bcu_milli = excluded.bcu_milli, cost = excluded.cost, at = excluded.at",
    app.id, month, app.person_id, Math.round(use.requests), Math.round(use.bytes_out), Math.round(use.cpu_ms), Math.round(use.memory_mb_ms), use.build_ms, use.bcu_milli, cost, ctx.now,
  );
  set(ctx, app, { metered: ctx.now });
  return cost;
}

// A pause: a one-page site in the app's place, built by nothing, so no server runs. Resume deploys the code again (start).
const PAUSED_PAGE = new TextEncoder().encode('<!doctype html><html lang="en"><meta charset="utf-8"><title>Paused</title><p>This site is paused for now.</p></html>');
export async function upload(ctx, files) {
  const body = zip(files);
  const digest = createHash("sha256").update(body).digest("base64");
  const made = await ctx.aws("amplify", "CreateSourceUpload", { ZipUpload: { Digest: digest } });
  const put = await ctx.fetch(made.ZipUpload.UploadUrl, { method: "PUT", body, headers: { "content-type": "application/zip", "x-amz-checksum-sha256": digest }, signal: AbortSignal.timeout(60_000) });
  await put.body?.cancel().catch(() => {});
  if (put.status !== 200) throw new Error(`the upload was refused (${put.status})`);
  return { ManualUploadSource: { SourceUploadId: made.SourceUploadId, SourceType: "SOURCE_CODE" } };
}

export async function pause(ctx, app, why) {
  set(ctx, app, { step: "paused", paused: app.paused ?? ctx.now, said: why }); // claimed before any wait
  try {
    await ctx.aws("amplify", "UpdateApp", { AppName: app.app, Web: { BuildConfig: { InstallCommand: "true", BuildCommand: "true", OutputDirectory: "." } } });
    const source = await upload(ctx, [{ path: "index.html", data: PAUSED_PAGE }]);
    await ctx.aws("amplify", "CreateDeployment", { AppName: app.app, EnvironmentName: "production", SourceConfig: source, Description: "Seam: paused" });
  } catch (error) {
    set(ctx, app, { step: "pausing" }, "paused"); // the next tick tries again
    throw error;
  }
}

// The tick's step. Each part catches its own failure, so one app never stops the others.
export async function runHosting(ctx, { code = codeOf } = {}) {
  if (typeof ctx.aws !== "function" || !ctx.settings.hostingAccount) return;
  for (const app of ctx.storage.all("SELECT * FROM hosted_app WHERE step = 'pausing'")) {
    try {
      await pause(ctx, app, app.said);
    } catch (error) {
      console.error(`Seam: hosting could not pause an app: ${error?.name}`);
    }
  }
  const one = ctx.storage.one("SELECT * FROM hosted_app WHERE step = 'waiting' AND paused IS NULL ORDER BY changed, id LIMIT 1");
  if (one) {
    set(ctx, one, { step: "deploying", deployment: "" }, "waiting"); // the claim, before any wait: another tick no longer sees it waiting
    const claimed = ctx.storage.one("SELECT * FROM hosted_app WHERE id = ? AND step = 'deploying' AND deployment = ''", one.id);
    if (claimed) {
      try {
        await start(ctx, claimed, code);
      } catch (error) {
        set(ctx, claimed, { step: "failed", said: `Seam could not start it: ${String(error?.message ?? error).slice(0, 300)}` }, "deploying");
      }
    }
  }
  for (const app of ctx.storage.all("SELECT * FROM hosted_app WHERE step = 'deploying'")) {
    try {
      await follow(ctx, app);
    } catch (error) {
      console.error(`Seam: hosting could not read a deployment: ${error?.name}`);
    }
  }
  const due = ctx.storage.all("SELECT * FROM hosted_app WHERE step IN ('live', 'deploying', 'failed', 'paused') AND (metered IS NULL OR metered <= ?)", ctx.now - METER_EVERY);
  if (due.length === 0) return;
  const month = monthOf(ctx.now);
  const from = Date.parse(`${month}-01T00:00:00Z`);
  const failed = "Seam could not measure its use";
  try {
    for (const app of due) await meter(ctx, app, from, month);
    ctx.storage.run("UPDATE hosted_app SET said = '' WHERE said LIKE ?", `${failed}%`);
    const account = await metrics(ctx, null, from);
    const all = Number(ctx.storage.one("SELECT COALESCE(SUM(cost), 0) AS cost FROM hosting_usage WHERE month = ?", month).cost);
    for (const app of ctx.storage.all("SELECT hosted_app.*, COALESCE(hosting_usage.cost, 0) AS cost FROM hosted_app LEFT JOIN hosting_usage ON hosting_usage.hosted_app_id = hosted_app.id AND hosting_usage.month = ? WHERE hosted_app.paused IS NULL AND hosted_app.step IN ('live', 'deploying')", month)) {
      const why = overLimit(Number(app.cost), all, account);
      if (why) await pause(ctx, app, `${why} Paused: a paused page is in its place, and Seam deploys nothing until you press Resume.`);
    }
  } catch (error) {
    // shown on the page: the limits depend on it
    console.error(`Seam: hosting could not meter: ${error?.name}`);
    ctx.storage.run("UPDATE hosted_app SET said = ? WHERE paused IS NULL AND (said = '' OR said LIKE ?)", `${failed} (${error?.name ?? "error"}: ${String(error?.message ?? "").slice(0, 160)}). Its limits cannot be checked until it can.`, `${failed}%`);
  }
}

export { appName, APP_PREFIX, start, follow, metrics, PAUSED_PAGE }; // also for a check by hand against real AWS
