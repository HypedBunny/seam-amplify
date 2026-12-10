// The server on Amplify (serve.js), on Node's SQLite. With SEAM_TEST_POSTGRES=1 the last test runs the
// database lock on the local Amplify backend.

import assert from "node:assert/strict";
import { test } from "node:test";
import { openNode } from "../../../edge/src/storage-node.js";
import { ORIGIN, SETTINGS } from "../../../edge/tests/plane.mjs";
import { BUSY, forwardedHeaders, makeServer, media, planeValues, TICK_HEADER, TICK_PATH, viewerAddress, withSlash } from "../serve.js";

const SECRET = "t".repeat(40);
const ENV = { ...SETTINGS, SEAM_TICK_SECRET: SECRET, SEAM_DEBUG: "1", OTHER: "x" };
const at = (path) => new URL(path, ORIGIN);

test("the client's address is the one the CDN saw; break: one the client wrote is never believed", () => {
  assert.equal(viewerAddress("152.110.145.72:64672"), "152.110.145.72");
  assert.equal(viewerAddress("2001:db8::1:443"), "2001:db8::1");
  assert.equal(viewerAddress("[2001:db8::1]:443"), "2001:db8::1");
  for (const odd of ["", "152.110.145.72", "evil:80", "1.2.3.4:x", "999.1.1.1:5"]) assert.equal(viewerAddress(odd), "", odd);
  const headers = forwardedHeaders({
    "cloudfront-viewer-address": "152.110.145.72:64672",
    "x-forwarded-for": "6.6.6.6",
    "x-forwarded-proto": "http",
    forwarded: "for=6.6.6.6",
    "x-real-ip": "6.6.6.6",
    "cloudfront-viewer-country": "ZA",
    host: "seam.example.com",
    cookie: "a=1",
    accept: "text/html",
  });
  assert.equal(headers.get("x-forwarded-for"), "152.110.145.72");
  assert.equal(headers.get("x-forwarded-proto"), "https");
  for (const name of ["forwarded", "x-real-ip", "cloudfront-viewer-country", "host"]) assert.equal(headers.get(name), null, name);
  assert.equal(headers.get("cookie"), "a=1");
  assert.equal(forwardedHeaders({ "x-forwarded-for": "6.6.6.6" }).get("x-forwarded-for"), null); // break: no CDN address, no address at all
});

test("only the control plane's values reach it", () => {
  assert.deepEqual(Object.keys(planeValues(ENV)).sort(), Object.keys(SETTINGS).sort());
});

test("a page is the control plane's own answer, through the server", async () => {
  const serve = makeServer({ storage: openNode(), env: ENV });
  const answer = await serve("GET", at("/"), { "cloudfront-viewer-address": "1.2.3.4:5" });
  assert.ok([200, 302].includes(answer.status), String(answer.status));
  assert.match(answer.headers.get("content-security-policy") ?? "", /default-src/);
});

test("the tick runs the alarm's steps only with its secret; break: no secret, a wrong one or a GET runs nothing", async () => {
  let runs = 0;
  const serve = makeServer({ storage: openNode(), env: ENV, alarm: async () => void runs++ });
  for (const [method, headers] of [["POST", {}], ["POST", { [TICK_HEADER]: "x".repeat(40) }], ["GET", { [TICK_HEADER]: SECRET }]]) {
    assert.equal((await serve(method, at(TICK_PATH), headers)).status, 403);
  }
  assert.equal(runs, 0);
  assert.equal((await serve("POST", at(TICK_PATH), { [TICK_HEADER]: SECRET })).status, 200);
  assert.equal(runs, 1);
  const short = makeServer({ storage: openNode(), env: { ...ENV, SEAM_TICK_SECRET: "short" }, alarm: async () => void runs++ });
  assert.equal((await short("POST", at(TICK_PATH), { [TICK_HEADER]: "short" })).status, 403); // a weak secret opens nothing
});

test("one request's local work at a time; its turn is let go while it waits for an outbound call", async () => {
  const log = [];
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const handle = async (request, context) => {
    const name = new URL(request.url).pathname;
    log.push(`${name} in`);
    if (name === "/a") await context.fetch("https://outside.example.com/");
    log.push(`${name} out`);
    return new Response("ok");
  };
  const serve = makeServer({ storage: openNode(), env: ENV, handle, fetcher: () => gate.then(() => new Response("x")) });
  const a = serve("GET", at("/a"), {});
  await new Promise((resolve) => setTimeout(resolve, 10));
  const b = serve("GET", at("/b"), {});
  await b; // /b ran while /a waited for its outbound call
  release();
  await a;
  assert.deepEqual(log, ["/a in", "/b in", "/b out", "/a out"]);

  // break: without letting go around the call, /b would wait for /a
  const strict = [];
  const hold = async (request) => {
    const name = new URL(request.url).pathname;
    strict.push(`${name} in`);
    if (name === "/a") await new Promise((resolve) => setTimeout(resolve, 30));
    strict.push(`${name} out`);
    return new Response("ok");
  };
  const serve2 = makeServer({ storage: openNode(), env: ENV, handle: hold });
  await Promise.all([serve2("GET", at("/a"), {}), new Promise((r) => setTimeout(r, 5)).then(() => serve2("GET", at("/b"), {}))]);
  assert.deepEqual(strict, ["/a in", "/a out", "/b in", "/b out"]);
});

test("a database lock that cannot be had in time is a 503 in Seam's own words", async () => {
  const serve = makeServer({ storage: openNode(), env: ENV, take: () => { throw Object.assign(new Error("lock timeout"), { code: "55P03" }); } });
  const answer = await serve("GET", at("/"), {});
  assert.equal(answer.status, 503);
  assert.equal(await answer.text(), BUSY);
});

test("on Postgres, the lock holds across two connections (two instances)", { skip: process.env.SEAM_TEST_POSTGRES !== "1" }, async () => {
  const { openPostgres } = await import("../../../edge/src/storage-pg.js");
  const url = process.env.SEAM_TEST_POSTGRES_URL ?? "http://localhost:3001";
  const one = await openPostgres({ backendUrl: url, lockTimeoutMs: 1000 });
  const two = await openPostgres({ backendUrl: url, lockTimeoutMs: 1000 });
  const LOCK = 7265736;
  one.run("SELECT pg_advisory_lock(?)", LOCK);
  assert.throws(() => two.run("SELECT pg_advisory_lock(?)", LOCK), (error) => error.code === "55P03");
  one.run("SELECT pg_advisory_unlock(?)", LOCK);
  two.run("SELECT pg_advisory_lock(?)", LOCK); // free now
  two.run("SELECT pg_advisory_unlock(?)", LOCK);
  one.close();
  two.close();
});

test("the slash the platform removed is put back by the control plane's own rule; break: without it a page sends the browser to itself", async () => {
  assert.equal(withSlash(at("/systems")).pathname, "/systems/");
  assert.equal(withSlash(at("/systems?x=1")).search, "?x=1");
  assert.equal(withSlash(at("/terms")).pathname, "/terms"); // a route without a slash stays as it is
  assert.equal(withSlash(at("/no-such-page")).pathname, "/no-such-page");
  const serve = makeServer({ storage: openNode(), env: ENV });
  const answer = await serve("GET", at("/systems"), { "cloudfront-viewer-address": "1.2.3.4:5" }); // the platform's form of /systems/
  assert.notEqual(answer.headers.get("location"), "/systems/");
  const { handle } = await import("../../../edge/src/handle.js");
  const bare = makeServer({ storage: openNode(), env: ENV, handle: (request, context) => handle(new Request(request.url.replace("/systems/", "/systems"), request), context) });
  assert.equal((await bare("GET", at("/systems"), {})).headers.get("location"), "/systems/"); // break: the loop
});

test("the film: whole, or a part for a player that seeks; kept by the CDN; nothing else is served from /media/", async () => {
  const bytes = Buffer.from("0123456789abcdefghij");
  const read = () => bytes;
  const whole = media("GET", "/media/seam-ad-poster.jpg", undefined, read);
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get("content-length"), "20");
  assert.match(whole.headers.get("cache-control"), /public, .*s-maxage=31536000/);
  assert.equal(whole.headers.get("set-cookie"), null); // a response with a cookie is never kept by the CDN
  const part = media("GET", "/media/seam-ad.mp4", "bytes=2-5", read);
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 2-5/20");
  assert.equal(Buffer.from(await part.arrayBuffer()).toString(), "2345");
  const tail = media("GET", "/media/seam-ad.mp4", "bytes=-4", read);
  assert.equal(Buffer.from(await tail.arrayBuffer()).toString(), "ghij");
  assert.equal(media("GET", "/media/seam-ad.mp4", "bytes=30-40", read).status, 416);
  assert.equal(media("GET", "/media/seam-ad.mp4", "items=1-2", read).status, 416);
  assert.equal(media("POST", "/media/seam-ad.mp4", undefined, read).status, 404);
  assert.equal(media("GET", "/media/../serve.js", undefined, read).status, 404); // break: only the listed files
  assert.equal((await media("HEAD", "/media/seam-ad.mp4", undefined, read).arrayBuffer()).byteLength, 0);
  const real = media("GET", "/media/seam-ad.mp4", "bytes=4-11"); // the file in the repository is an MP4
  assert.equal(Buffer.from(await real.arrayBuffer()).toString("latin1").slice(0, 4), "ftyp"); // bytes 4 to 7 of an MP4
});

test("the control plane gets Bedrock's Converse, and the request's turn is let go while the call waits; the Bedrock values reach it", async () => {
  const held = [];
  let locked = 0;
  let seen = null;
  const serve = makeServer({
    storage: openNode(),
    env: { ...ENV, BEDROCK_REGION: "eu-west-1", BEDROCK_MODEL_ID: "eu.amazon.nova-2-lite-v1:0" },
    take: () => void locked++,
    give: () => void locked--,
    converse: async (input) => {
      held.push(locked);
      return { asked: input.modelId };
    },
    handle: async (request, context) => {
      seen = { settings: context.settings, answer: await context.converse({ modelId: "m" }) };
      return new Response("ok");
    },
  });
  assert.equal((await serve("GET", at("/"), {})).status, 200);
  assert.deepEqual(seen.answer, { asked: "m" });
  assert.deepEqual(held, [0]); // no lock held during the call
  assert.equal(locked, 0);
  assert.equal(seen.settings.BEDROCK_MODEL_ID, "eu.amazon.nova-2-lite-v1:0");
});

test("the tick's steps are the alarm's, then Learn's, then the hosting beta's; a request's own steps never include Learn", async () => {
  const { runLearn } = await import("../../../edge/src/learn.js");
  const { runHosting } = await import("../../../edge/src/hosting-run.js");
  const { ALARM_STEPS } = await import("../../../edge/src/durable.js");
  const { TICK_STEPS } = await import("../serve.js");
  assert.deepEqual(TICK_STEPS, [...ALARM_STEPS, runLearn, runHosting]);
  const seen = [];
  const serve = makeServer({ storage: openNode(), env: ENV, alarm: async (ctx, which) => void seen.push(which) });
  await serve("POST", at(TICK_PATH), { [TICK_HEADER]: SECRET });
  assert.deepEqual(seen, [TICK_STEPS], "the tick passes the whole list");
  // break: the old front's list has no Learn, so the old Worker never loads node:zlib or web-tree-sitter
  assert.ok(!ALARM_STEPS.includes(runLearn) && !ALARM_STEPS.includes(runHosting));
});

// F5: Learn's archive read, unpack and parse run with the turn let go, so the database lock is held for database work only.
test("F5: a tick of Learn holds the database lock only for its database work: the longest hold is measured; break: without `away` the hold is the whole read", async () => {
  const { API_FILES } = await import("../../../edge/tests/madeuprepo.mjs");
  const { connect, DOWNLOADS, makeApp, repository, runScans, setUp } = await import("../../../edge/tests/madeuphost.mjs");
  const { runLearn } = await import("../../../edge/src/learn.js");
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const run = async (broken) => {
    const w = await setUp();
    await makeApp(w);
    w.host.repositories[11] = [repository("ada/shop")];
    const repo = w.host.repo("ada/shop");
    repo.sbom = null;
    Object.assign(repo.files, API_FILES);
    w.p.context.settings = { ...w.p.context.settings, SEAM_LEARN: "1", SEAM_TICK_SECRET: SECRET };
    await connect(w);
    await runScans(w);
    // the archive comes slowly: four chunks, 100 ms apart, 400 ms for each read
    const slow = async (address, init) => {
      const reply = await w.p.context.fetch(address, init);
      if (!address.startsWith(DOWNLOADS) || reply.status !== 200) return reply;
      const bytes = Buffer.from(await reply.arrayBuffer());
      const size = Math.ceil(bytes.length / 4);
      let sent = 0;
      return new Response(new ReadableStream({ async pull(controller) {
        await sleep(100);
        controller.enqueue(bytes.subarray(sent, sent + size));
        sent += size;
        if (sent >= bytes.length) controller.close();
      } }), { status: 200, headers: { "content-type": "application/x-gzip" } });
    };
    const holds = [];
    let since = 0;
    const serve = makeServer({
      storage: w.p.storage,
      env: w.p.context.settings,
      clock: () => w.p.state.now,
      fetcher: slow,
      take: () => void (since = performance.now()),
      give: () => void holds.push(performance.now() - since),
      alarm: async (ctx) => void (await runLearn(broken ? { ...ctx, away: undefined } : ctx)),
    });
    const began = performance.now();
    assert.equal((await serve("POST", at(TICK_PATH), { [TICK_HEADER]: SECRET })).status, 200);
    const rows = w.p.storage.all("SELECT step FROM repo_graph");
    return { longest: Math.max(...holds), total: performance.now() - began, steps: rows.map((one) => one.step).join(), holds: holds.length };
  };
  const bad = await run(true);
  assert.equal(bad.steps, "done");
  assert.ok(bad.longest >= 400, `${bad.longest} ms: a read under the turn holds the lock for all of it`);
  const good = await run(false);
  console.log(`F5 measured: the longest hold of the database lock was ${good.longest.toFixed(0)} ms over ${good.holds} holds, in a tick of ${good.total.toFixed(0)} ms (two archive reads of 400 ms each); without away it was ${bad.longest.toFixed(0)} ms`);
  assert.equal(good.steps, "done");
  assert.ok(good.total >= 800, "the archive was read slowly, twice");
  assert.ok(good.longest < bad.longest / 2, `${good.longest} ms against ${bad.longest} ms`); // relative to the same machine's broken run, so that a slow machine does not fail it
});

test("3.2: Learn gets its own Converse (the region of its integration) on a request and in the tick, with the turn let go while it waits; the first integration's is another", async () => {
  let locked = 0;
  const held = [];
  const calls = [];
  const serve = makeServer({
    storage: openNode(),
    env: { ...ENV, LEARN_BEDROCK_REGION: "eu-west-1", LEARN_BEDROCK_MODEL_ID: "eu.amazon.nova-2-lite-v1:0" },
    take: () => void locked++,
    give: () => void locked--,
    converse: async () => void calls.push("explain"),
    learnConverse: async (input) => (held.push(locked), calls.push("learn"), { asked: input.modelId }),
    handle: async (request, context) => {
      assert.notEqual(context.converseLearn, context.converse);
      assert.deepEqual(await context.converseLearn({ modelId: "m" }), { asked: "m" });
      assert.equal(context.settings.LEARN_BEDROCK_REGION, "eu-west-1");
      return new Response("ok");
    },
    alarm: async (ctx) => void (await ctx.converse({ modelId: "t" })),
  });
  assert.equal((await serve("GET", at("/"), {})).status, 200);
  assert.equal((await serve("POST", at(TICK_PATH), { [TICK_HEADER]: SECRET })).status, 200);
  assert.deepEqual(calls, ["learn", "learn"]);
  assert.deepEqual(held, [0, 0], "no lock is held while the call waits");
});
