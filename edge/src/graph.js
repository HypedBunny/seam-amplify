// The graph of one repository (SEAM-LEARN-1, slice 2, design D2, D3, D4): the facts of every file (extract.js)
// become nodes and links in graphify's schema, and are then condensed. Pure functions: no storage, no host.
//
// graphify's way, read from graphify 0.9.102 (extractors/base.py, ids.py, extractors/engine.py):
//   - a node id is `make_id(parts)`: each part stripped of `_` and `.` at its ends, joined with `_`, folded
//     to lower case, NFKC-normalised, every run of characters that are not letters, digits or `_` made one `_`;
//   - a file's stem is its whole path without its extension (the first design said "parent folder and stem";
//     graphify changed it to the whole path so that two files with one name do not collide);
//   - a node has `id`, `label`, `file_type`, `source_file`, `source_location` ("L12"); a link has `source`,
//     `target`, `relation`, `confidence` (EXTRACTED or INFERRED), `confidence_score`, `source_file`,
//     `source_location`, `weight`; the file is node-link JSON with `nodes` and `links`.
//   - Seam adds `repo` and `layer` to a node, and `layer` to a link. Seam prefixes every id with the
//     repository's short name, as `graphify merge-graphs` keeps repositories apart by `repo`.
// ponytail: lower-casing stands in for Python's full case folding (they differ for a few letters such as
// the German sharp s). Upgrade path: `s.toLowerCase().normalize("NFKC")` until it is a fixed point is what
// this does; add a fold table if a real repository shows a collision.

import { createHash } from "node:crypto";
import { isTest } from "./extract.js";

export function normalizeId(text) {
  let current = String(text);
  for (let round = 0; round < 6; round++) {
    const next = current.toLowerCase().normalize("NFKC");
    if (next === current) break;
    current = next;
  }
  return current.replace(/[^\p{L}\p{N}_]+/gu, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "");
}
export const makeId = (...parts) => normalizeId(parts.filter((part) => part !== "" && part != null).map((part) => String(part).replace(/^[_.]+|[_.]+$/g, "")).join("_"));

const stemOf = (path) => (path.lastIndexOf(".") > path.lastIndexOf("/") ? path.slice(0, path.lastIndexOf(".")) : path);
const baseOf = (path) => path.slice(path.lastIndexOf("/") + 1);
const dirOf = (path) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const joinDir = (dir, rest) => {
  const out = dir === "" ? [] : dir.split("/");
  for (const part of rest.split("/")) {
    if (part === "..") out.pop();
    else if (part !== "." && part !== "") out.push(part);
  }
  return out.join("/");
};
const clip = (text, most) => (String(text).length > most ? String(text).slice(0, most) : String(text));

// --- The names of outside services that an import tells of (SDK imports), and what is built in.

const SERVICES = [
  [/^(stripe|@stripe\/.+)$/, "Stripe"],
  [/^(boto3|botocore|aws-sdk|@aws-sdk\/.+|aws-cdk-lib)$/, "AWS"],
  [/^(psycopg2?|asyncpg|pg|postgres|pg-promise)$/, "Postgres"],
  [/^(mysql|mysql2|pymysql|mysqlclient)$/, "MySQL"],
  [/^(redis|ioredis|aioredis)$/, "Redis"],
  [/^(pymongo|mongodb|mongoose|motor)$/, "MongoDB"],
  [/^(sendgrid|@sendgrid\/.+)$/, "SendGrid"],
  [/^twilio$/, "Twilio"],
  [/^(sentry[-_]sdk|@sentry\/.+)$/, "Sentry"],
  [/^(firebase|firebase-admin|@firebase\/.+)$/, "Firebase"],
  [/^(supabase|@supabase\/.+)$/, "Supabase"],
  [/^(kafka-python|kafkajs|confluent[-_]kafka)$/, "Kafka"],
  [/^(slack[-_]sdk|@slack\/.+)$/, "Slack"],
  [/^(elasticsearch|@elastic\/.+)$/, "Elasticsearch"],
  [/^(sqlalchemy|knex|sequelize|typeorm|prisma|@prisma\/.+)$/, "SQL database"],
];
const PYTHON_STDLIB = new Set("abc argparse array ast asyncio base64 binascii bisect builtins bz2 calendar cgi cmath codecs collections colorsys concurrent configparser contextlib copy csv ctypes dataclasses datetime decimal difflib dis email enum errno fcntl fileinput fnmatch fractions ftplib functools gc getopt getpass gettext glob graphlib gzip hashlib heapq hmac html http imaplib importlib inspect io ipaddress itertools json keyword linecache locale logging lzma math mimetypes multiprocessing numbers operator optparse os pathlib pickle pkgutil platform pprint profile queue random re readline reprlib resource sched secrets select selectors shelve shlex shutil signal site smtplib socket socketserver sqlite3 ssl stat statistics string struct subprocess sys sysconfig tarfile tempfile textwrap threading time timeit tkinter token tokenize traceback types typing unicodedata unittest urllib uuid venv warnings weakref xml zipfile zlib zoneinfo __future__".split(" "));
const NODE_BUILTINS = new Set("assert buffer child_process cluster crypto dgram dns events fs http http2 https net os path perf_hooks process querystring readline stream string_decoder timers tls tty url util v8 vm worker_threads zlib".split(" "));
const PYPI_NAMES = { yaml: "pyyaml", PIL: "pillow", cv2: "opencv-python", sklearn: "scikit-learn", bs4: "beautifulsoup4", jwt: "pyjwt", dateutil: "python-dateutil", dotenv: "python-dotenv", MySQLdb: "mysqlclient", psycopg2: "psycopg2-binary", Crypto: "pycryptodome", magic: "python-magic", serial: "pyserial" };

// --- Resolving an import to a file of the repository, or to the name of an outside package.

const SCRIPT_EXT = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"];

function resolveScript(from, spec, paths) {
  let bases = [];
  if (spec.startsWith(".")) bases = [joinDir(dirOf(from), spec)];
  else if (spec.startsWith("@/") || spec.startsWith("~/")) bases = [joinDir("src", spec.slice(2)), spec.slice(2)];
  else {
    const name = spec.startsWith("node:") ? "" : spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0];
    return name === "" || NODE_BUILTINS.has(name) ? { files: [], pkg: "" } : { files: [], pkg: name };
  }
  for (const base of bases) {
    const bare = SCRIPT_EXT.some((ext) => base.endsWith(ext)) ? base.slice(0, base.lastIndexOf(".")) : base;
    const candidates = [base, ...SCRIPT_EXT.map((ext) => bare + ext), ...SCRIPT_EXT.map((ext) => `${base}/index${ext}`)];
    const found = candidates.find((candidate) => paths.has(candidate));
    if (found) return { files: [found], pkg: "" };
  }
  return { files: [], pkg: "" };
}

function resolvePython(from, spec, names, paths) {
  const dots = /^\.*/.exec(spec)[0].length;
  const rest = spec.slice(dots).replace(/\./g, "/");
  let roots = [""];
  let dir = "";
  if (dots > 0) {
    dir = dirOf(from);
    for (let up = 1; up < dots; up++) dir = dirOf(dir);
    roots = [dir];
  } else roots = ["", "src"];
  const files = [];
  for (const root of roots) {
    const base = joinDir(root, rest);
    for (const name of ["", ...names]) {
      const module = name === "" ? base : joinDir(base, name);
      const hit = [`${module}.py`, `${module}/__init__.py`].find((candidate) => paths.has(candidate) && module !== "");
      if (hit && !files.includes(hit)) files.push(hit);
    }
    if (files.length) break;
  }
  if (files.length || dots > 0) return { files, pkg: "" };
  const top = spec.split(".")[0];
  return PYTHON_STDLIB.has(top) ? { files: [], pkg: "" } : { files: [], pkg: PYPI_NAMES[top] ?? top };
}

function resolvePhp(spec, classes) {
  if (spec.includes("/") || spec.endsWith(".php")) return { files: [], pkg: "" };
  const name = spec.split("\\").at(-1);
  const found = classes.get(name);
  if (found && found.length === 1) return { files: [found[0]], pkg: "" };
  const vendor = spec.split("\\")[0];
  return vendor === "App" || vendor === "" ? { files: [], pkg: "" } : { files: [], pkg: vendor };
}

// --- Entry points by the path of a file (Next.js).

const NEXT_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"]);
export function nextRoute(path) {
  const found = /(?:^|\/)(app|pages)\/((?:.*\/)?)(route|page|[^/]+)\.(?:[cm]?[jt]sx?)$/.exec(path);
  if (!found) return null;
  const [, kind, folder, file] = found;
  const clean = (segments) => `/${segments.filter((segment) => segment !== "" && !/^\(.*\)$/.test(segment)).join("/")}`.replace(/\[\[?\.{0,3}[^\][]*\]?\]/g, "{}");
  if (kind === "app" && (file === "route" || file === "page")) return { kind: file === "route" ? "route" : "page", path: clean(folder.split("/")) };
  if (kind === "pages" && !file.startsWith("_")) {
    const api = folder.startsWith("api/");
    return { kind: api ? "route" : "page", path: clean([...folder.split("/"), file === "index" ? "" : file]) };
  }
  return null;
}

// --- The graph.

const LAYERS = ["structure", "entry", "data", "connections", "runs", "safety", "risk"];

// `files`: [{ path, facts }] (facts are extract.js's); `findings`: [{ id, key, kind, severity, title, place }] of this repository.
export function buildGraph({ repository, sha, files, findings = [] }) {
  const short = repository.slice(repository.indexOf("/") + 1);
  const nodes = new Map();
  const links = [];
  const seen = new Set();
  const node = (id, label, layer, extra = {}) => {
    if (!nodes.has(id)) nodes.set(id, { id, label: clip(label, 200), file_type: "concept", source_file: "", source_location: "", repo: short, layer, ...extra });
    return id;
  };
  const link = (source, target, relation, layer, { confidence = "EXTRACTED", score = 1.0, file = "", line = 0 } = {}) => {
    if (source === target || !nodes.has(source) || !nodes.has(target)) return;
    const key = `${source}\u0000${target}\u0000${relation}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push({ source, target, relation, confidence, confidence_score: score, source_file: file, source_location: line ? `L${line}` : "", weight: 1.0, layer });
  };
  const unique = (id, name) => {
    if (!nodes.has(id)) return id;
    const salted = makeId(id, createHash("sha1").update(name).digest("hex").slice(0, 12));
    let candidate = salted;
    for (let count = 2; nodes.has(candidate); count++) candidate = makeId(salted, count);
    return candidate;
  };

  const code = files.filter((one) => one.facts && one.kind === "code");
  const config = files.filter((one) => one.facts && one.kind === "config");
  const paths = new Set(files.map((one) => one.path));
  const classes = new Map();
  for (const one of code.filter((entry) => entry.path.endsWith(".php"))) for (const def of one.facts.defs) if (def.kind === "class") classes.set(def.name, [...(classes.get(def.name) ?? []), one.path]);

  // Structure: files, definitions, imports, calls.
  const fileId = new Map();
  const defIds = new Map(); // path -> Map(key -> id); key is "name" or "Class.method"
  const byName = new Map(); // path -> Map(name -> [ids])
  for (const one of code) {
    const test = isTest(one.path);
    const id = node(unique(makeId(short, stemOf(one.path)), one.path), baseOf(one.path), "structure", { file_type: "code", source_file: one.path, source_location: "L1", kind: test ? "test" : "file" });
    fileId.set(one.path, id);
    const keys = new Map();
    const names = new Map();
    const classIds = new Map();
    for (const def of one.facts.defs) {
      const parent = def.cls ? classIds.get(def.cls) ?? makeId(id, def.cls) : "";
      const made = unique(def.kind === "method" && parent ? makeId(parent, def.name) : makeId(id, def.name), def.name);
      node(made, def.cls ? `${def.cls}.${def.name}` : def.name, "structure", { file_type: "code", source_file: one.path, source_location: `L${def.line}`, kind: def.kind });
      keys.set(def.cls ? `${def.cls}.${def.name}` : def.name, made);
      names.set(def.name, [...(names.get(def.name) ?? []), made]);
      if (def.kind === "class") classIds.set(def.name, made);
      if (def.kind === "method" && classIds.has(def.cls)) link(classIds.get(def.cls), made, "method", "structure", { file: one.path, line: def.line });
      else link(id, made, "contains", "structure", { file: one.path, line: def.line });
    }
    defIds.set(one.path, keys);
    byName.set(one.path, names);
  }

  const imported = new Map(); // path -> Set(paths)
  const packages = new Map(); // path -> Set(package names)
  for (const one of code) {
    const from = fileId.get(one.path);
    const targets = new Set();
    const used = new Set();
    for (const entry of one.facts.imports) {
      const language = one.path.slice(one.path.lastIndexOf(".") + 1).toLowerCase();
      const resolved = language === "py" ? resolvePython(one.path, entry.spec, entry.names, paths) : language === "php" ? resolvePhp(entry.spec, classes) : resolveScript(one.path, entry.spec, paths);
      for (const path of resolved.files) {
        targets.add(path);
        if (fileId.has(path)) link(from, fileId.get(path), "imports_from", "structure", { file: one.path });
      }
      if (resolved.pkg) {
        used.add(resolved.pkg);
        const pkg = node(makeId(short, "pkg", resolved.pkg), resolved.pkg, "connections", { kind: "package" });
        link(from, pkg, "imports_from", "connections", { file: one.path });
        for (const [pattern, name] of SERVICES) {
          if (pattern.test(resolved.pkg)) {
            const service = node(makeId(short, "service", name), name, "connections", { kind: "service" });
            link(from, service, "uses_service", "connections", { file: one.path });
          }
        }
      }
    }
    imported.set(one.path, targets);
    packages.set(one.path, used);
  }

  for (const one of code) {
    const keys = defIds.get(one.path);
    const own = byName.get(one.path);
    for (const call of one.facts.calls) {
      const source = call.from === "" ? fileId.get(one.path) : keys.get(call.from) ?? fileId.get(one.path);
      const here = own.get(call.name);
      if (here && here.length === 1) {
        link(source, here[0], "calls", "structure", { file: one.path, line: call.line });
        continue;
      }
      for (const path of imported.get(one.path)) {
        const there = byName.get(path)?.get(call.name);
        if (there && there.length === 1) {
          link(source, there[0], "calls", "structure", { confidence: "INFERRED", score: 0.8, file: one.path, line: call.line });
          break;
        }
      }
    }
  }

  // Entry points.
  const routeOf = (one, route) => {
    const router = route.router;
    const prefix = one.facts.routers.find((entry) => entry.name === router)?.prefix ?? "";
    const stem = baseOf(stemOf(one.path));
    let include = "";
    for (const other of code) {
      const hit = other.facts.includes.find((entry) => entry.router === `${stem}.${router}` || (other.path === one.path && entry.router === router) || (router !== "" && entry.router.endsWith(`.${router}`) && entry.router.split(".").at(-2) === stem));
      if (hit) {
        include = hit.prefix;
        break;
      }
    }
    return `/${[include, prefix, route.path].join("/")}`.replace(/\/{2,}/g, "/").replace(/(.)\/$/, route.path.endsWith("/") ? "$1/" : "$1");
  };
  const addRoute = (method, path, kind, one, handlerKey, line) => {
    const id = node(makeId(short, kind, method, path), `${method} ${path}`, "entry", { kind, method, path });
    const handler = handlerKey ? defIds.get(one.path).get(handlerKey) : null;
    link(handler ?? fileId.get(one.path), id, "serves", "entry", { file: one.path, line });
  };
  for (const one of code) {
    for (const route of one.facts.routes) addRoute(route.method, routeOf(one, route).replace(/\{[^{}]*\}/g, "{}"), "route", one, route.handler, route.line);
    const next = nextRoute(one.path);
    if (next) {
      const methods = next.kind === "route" && /\/route\.[cm]?[jt]sx?$/.test(one.path) ? one.facts.defs.filter((def) => NEXT_METHODS.has(def.name)).map((def) => def.name) : ["GET"];
      for (const method of next.kind === "route" && methods.length === 0 ? ["ANY"] : methods) addRoute(method, next.path, next.kind, one, one.facts.defs.some((def) => def.name === method) ? method : "", 1);
    }
    for (const job of one.facts.jobs) {
      const id = node(makeId(short, "job", job.kind, job.name, stemOf(one.path)), `${job.kind} ${job.name}`, "entry", { kind: "job", job: job.kind });
      link(defIds.get(one.path).get(job.name) ?? fileId.get(one.path), id, "runs_job", "entry", { file: one.path, line: job.line });
    }
    const command = /(?:^|\/)management\/commands\/([A-Za-z0-9_]+)\.py$/.exec(one.path)?.[1] ?? /(?:^|\/)app\/Console\/Commands\/([A-Za-z0-9_]+)\.php$/.exec(one.path)?.[1];
    if (command && !command.startsWith("__")) link(fileId.get(one.path), node(makeId(short, "job", "command", command), `command ${command}`, "entry", { kind: "job", job: "command" }), "runs_job", "entry", { file: one.path });
    const queue = /(?:^|\/)app\/(Jobs|Listeners)\/([A-Za-z0-9_]+)\.php$/.exec(one.path);
    if (queue) link(fileId.get(one.path), node(makeId(short, "job", queue[1].toLowerCase(), queue[2]), `${queue[1] === "Jobs" ? "queue job" : "event handler"} ${queue[2]}`, "entry", { kind: "job", job: queue[1] === "Jobs" ? "queue" : "handler" }), "runs_job", "entry", { file: one.path });
  }

  // Data: tables of models and of migrations, and the files that use a model.
  const modelOf = new Map(); // class name -> { table, path }
  const table = (name, fields) => {
    const id = node(makeId(short, "table", name), name, "data", { kind: "table", fields: [] });
    const known = nodes.get(id).fields;
    for (const field of fields) if (!known.includes(field) && known.length < 60) known.push(field);
    return id;
  };
  for (const one of [...code, ...config]) {
    for (const model of one.facts.models) {
      const id = table(model.table, model.fields);
      modelOf.set(model.name, { table: id, path: one.path });
      link(defIds.get(one.path)?.get(model.name) ?? fileId.get(one.path), id, "maps_to", "data", { file: one.path });
    }
  }
  for (const one of [...code, ...config]) {
    for (const entry of one.facts.tables) {
      const id = table(entry.name, entry.fields);
      nodes.get(id).migrated = true; // 3.1: this repository holds the migrations (or the schema) of the table
      const from = fileId.get(one.path) ?? node(makeId(short, "file", one.path), baseOf(one.path), "runs", { file_type: "document", source_file: one.path, source_location: "L1", kind: "migration" });
      link(from, id, "defines", "data", { file: one.path });
    }
  }
  for (const one of code) {
    const mentioned = new Set([...one.facts.calls.map((call) => call.name), ...one.facts.imports.flatMap((entry) => [...entry.names, entry.spec.split("\\").at(-1)])]);
    for (const [name, model] of modelOf) {
      if (mentioned.has(name) && model.path !== one.path && !isTest(one.path)) link(fileId.get(one.path), model.table, "uses_table", "data", { confidence: "INFERRED", score: 0.8, file: one.path });
    }
  }

  // Connections: names of settings, URLs called, hosts, outside services.
  const setting = (name) => node(makeId(short, "setting", name), name, "connections", { kind: "setting" });
  for (const one of code) {
    for (const name of one.facts.settings) link(fileId.get(one.path), setting(name), "reads_setting", "connections", { file: one.path });
    for (const url of one.facts.urls) {
      const label = `${url.method} ${url.host}${url.path}`;
      const id = node(makeId(short, "url", url.method, url.host, url.path), label, "connections", { kind: "url", method: url.method, host: url.host, path: url.path });
      const key = [...(defIds.get(one.path)?.keys() ?? [])].find((name) => one.facts.calls.some((call) => call.line === url.line && call.from === name));
      link(defIds.get(one.path).get(key) ?? fileId.get(one.path), id, "calls_url", "connections", { file: one.path, line: url.line });
      if (url.host) link(fileId.get(one.path), node(makeId(short, "host", url.host), url.host, "connections", { kind: "service" }), "uses_service", "connections", { file: one.path, line: url.line });
    }
  }

  // How it runs: workflows, containers, compose services, infrastructure files, runtime versions.
  const configNode = new Map();
  for (const one of config) {
    const c = one.facts.config;
    if (!c) continue;
    const id = node(makeId(short, "file", one.path), baseOf(one.path), "runs", { file_type: "document", source_file: one.path, source_location: "L1", kind: c.kind });
    configNode.set(one.path, id);
    for (const name of c.settings ?? []) link(id, setting(name), "declares_setting", "connections", { file: one.path });
    if (c.kind === "workflow") {
      for (const job of c.jobs) link(id, node(makeId(short, "ci_job", one.path, job.name), `${job.name}${job.environment ? ` (${job.environment})` : ""}`, "runs", { kind: "ci_job", environment: job.environment }), "contains", "runs", { file: one.path });
    } else if (c.kind === "container") {
      for (const image of c.images) link(id, node(makeId(short, "image", image), image, "runs", { kind: "image" }), "uses_image", "runs", { file: one.path });
      if (c.ports.length) nodes.get(id).ports = c.ports;
    } else if (c.kind === "compose") {
      for (const service of c.services) {
        const sid = node(makeId(short, "compose", service.name), service.name, "runs", { kind: "compose_service", ports: service.ports });
        link(id, sid, "contains", "runs", { file: one.path });
        if (service.image) link(sid, node(makeId(short, "image", service.image), service.image, "runs", { kind: "image" }), "uses_image", "runs", { file: one.path });
        const pg = /^(postgres|mysql|mariadb|redis|mongo|rabbitmq|kafka|elasticsearch)\b/.exec(service.image);
        if (pg) link(sid, node(makeId(short, "service", pg[1]), pg[1], "connections", { kind: "service" }), "uses_service", "connections", { file: one.path });
      }
    } else if (c.kind === "infra") {
      for (const resource of c.resources) link(id, node(makeId(short, "infra", resource), resource, "runs", { kind: "resource" }), "contains", "runs", { file: one.path });
    } else if (c.kind === "readme") {
      nodes.get(id).text = c.text; // D6: the first 1,500 characters, the one place where prose of a file is kept
    } else if (c.kind === "manifest" || c.kind === "generator_file") {
      if (c.kind === "manifest") Object.assign(nodes.get(id), { package: c.package, dependencies: c.dependencies }); // 3.1 kind 4: what it publishes and what it depends on
      for (const generator of c.generators ?? []) {
        for (const input of generator.inputs) link(id, node(makeId(short, "generator", generator.tool, input.path), `${generator.tool} ${input.path}`, "connections", { kind: "generator", tool: generator.tool, input: input.path, remote: input.remote }), "declares_generator", "connections", { file: one.path }); // 3.1 kind 2
      }
      for (const name of c.scripts ?? []) link(id, node(makeId(short, "command", name), `npm script ${name}`, "entry", { kind: "job", job: "command" }), "runs_job", "entry", { file: one.path });
    }
  }

  // Safety net: a test file, linked to the files it imports.
  let tests = 0;
  for (const one of code) {
    if (!isTest(one.path)) continue;
    tests++;
    for (const path of imported.get(one.path)) if (fileId.has(path) && !isTest(path)) link(fileId.get(one.path), fileId.get(path), "tests", "safety", { file: one.path });
  }

  // Risk: each finding of the first look, placed on the files that import its package.
  const normalizePackage = (ecosystem, name) => (ecosystem === "PyPI" ? name.toLowerCase().replace(/[._]+/g, "-") : name.toLowerCase());
  for (const finding of findings) {
    const base = makeId(short, "finding", finding.id);
    const [, ecosystem, ...rest] = finding.key.startsWith("vuln:") ? finding.key.split(":") : [];
    const name = rest.length > 1 ? rest.slice(0, -1).join(":") : "";
    const id = node(base, finding.title, "risk", { kind: "finding", severity: finding.severity, finding: finding.id, package: name });
    if (finding.kind === "support") {
      const runtime = node(makeId(short, "runtime", finding.key), finding.title, "runs", { kind: "runtime" });
      link(id, runtime, "affects", "risk");
      continue;
    }
    if (!name) continue;
    const wanted = normalizePackage(ecosystem, name);
    let placed = 0;
    for (const one of code) {
      for (const pkg of packages.get(one.path)) {
        if (normalizePackage(ecosystem, pkg) === wanted) {
          link(id, fileId.get(one.path), "affects", "risk", { confidence: "INFERRED", score: 0.9, file: one.path });
          placed++;
        }
      }
    }
    if (!placed) {
      for (const one of config) {
        if (one.facts.config?.kind === "manifest" && one.facts.config.dependencies.some((dep) => normalizePackage(ecosystem, dep) === wanted)) link(id, configNode.get(one.path), "affects", "risk", { confidence: "INFERRED", score: 0.6, file: one.path });
      }
    }
  }

  const list = [...nodes.values()];
  return {
    directed: false,
    multigraph: false,
    graph: { repo: short, repository, sha, version: 1 },
    nodes: list,
    links,
    counts: { nodes: list.length, links: links.length, files: code.length, tests, routes: list.filter((one) => one.kind === "route" || one.kind === "page").length, tables: list.filter((one) => one.kind === "table").length, settings: list.filter((one) => one.kind === "setting").length, services: list.filter((one) => one.kind === "service").length, findings: list.filter((one) => one.kind === "finding").length },
  };
}

// --- D4: condense before anything is shown or sent.

export const GRAPH_MOST = 512 * 1024;
export const PARTS_MOST = 12;

const folderKey = (path, depth) => {
  const parts = path.split("/");
  return parts.length <= depth ? "." : parts.slice(0, depth).join("/");
};

// Deterministic label propagation over weighted edges: nodes in id order, each takes the label that its
// neighbours carry with the most weight, ties to the lowest label. At most `rounds` rounds.
export function propagate(ids, edges, rounds = 20) {
  const order = [...ids].sort();
  const near = new Map(order.map((id) => [id, new Map()]));
  for (const [a, b, weight] of edges) {
    if (a === b || !near.has(a) || !near.has(b)) continue;
    near.get(a).set(b, (near.get(a).get(b) ?? 0) + weight);
    near.get(b).set(a, (near.get(b).get(a) ?? 0) + weight);
  }
  const label = new Map(order.map((id) => [id, id]));
  for (let round = 0; round < rounds; round++) {
    let changed = false;
    for (const id of order) {
      const tally = new Map();
      for (const [other, weight] of near.get(id)) tally.set(label.get(other), (tally.get(label.get(other)) ?? 0) + weight);
      if (tally.size === 0) continue;
      let best = null;
      for (const [name, weight] of [...tally].sort((x, y) => (x[0] < y[0] ? -1 : 1))) if (best === null || weight > best[1]) best = [name, weight];
      if (best[0] !== label.get(id)) {
        label.set(id, best[0]);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return label;
}

// The parts of a graph: label propagation over the imports and calls between the files that are not tests,
// each community named by the folder most of its files are in, communities of one folder joined, at most
// PARTS_MOST parts (the smallest are joined into "other"). Returns [{ key, files: [path] }].
export function partsOf(graph) {
  const files = graph.nodes.filter((one) => one.kind === "file" && one.file_type === "code");
  const pathOf = new Map(files.map((one) => [one.id, one.source_file]));
  const fileOfPath = new Map(files.map((one) => [one.source_file, one.id]));
  const ownerOf = new Map(graph.nodes.filter((one) => one.source_file !== "").map((one) => [one.id, fileOfPath.get(one.source_file)]));
  const weights = new Map();
  for (const one of graph.links) {
    if (one.relation !== "imports_from" && one.relation !== "calls") continue;
    const a = ownerOf.get(one.source);
    const b = ownerOf.get(one.target);
    if (!a || !b || a === b || !pathOf.has(a) || !pathOf.has(b)) continue;
    const key = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
    weights.set(key, (weights.get(key) ?? 0) + 1);
  }
  const label = propagate(pathOf.keys(), [...weights].map(([key, weight]) => [...key.split("\u0000"), weight]));
  // The folder that names a file: its first folder, and one folder deeper in a folder that holds more than 60% of the files
  // (at most three times: "edge" holds everything, then "edge/src" does).
  const all = [...pathOf.values()];
  const open = new Set();
  const keyAt = (path) => {
    let depth = 1;
    let name = folderKey(path, depth);
    while (open.has(name) && path.split("/").length > depth + 1) name = folderKey(path, ++depth);
    return name;
  };
  for (let round = 0; round < 3; round++) {
    const counts = new Map();
    for (const path of all) counts.set(keyAt(path), (counts.get(keyAt(path)) ?? 0) + 1);
    const [big, bigCount] = [...counts].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0] ?? ["", 0];
    if (!(bigCount > all.length * 0.6 && all.length >= 6 && big !== "." && !open.has(big) && all.some((path) => keyAt(path) === big && path.split("/").length > big.split("/").length + 1))) break;
    open.add(big);
  }
  const communities = new Map();
  for (const [id, path] of pathOf) communities.set(label.get(id), [...(communities.get(label.get(id)) ?? []), id]);
  const degreeOf = new Map();
  for (const [key, weight] of weights) for (const end of key.split("\u0000")) degreeOf.set(end, (degreeOf.get(end) ?? 0) + weight);
  const named = [...communities.values()].map((unsorted) => {
    const members = [...unsorted].sort(); // the order of the input must not matter
    const votes = new Map();
    for (const id of members) votes.set(keyAt(pathOf.get(id)), (votes.get(keyAt(pathOf.get(id))) ?? 0) + 1);
    return { name: [...votes].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0][0], ids: members };
  });
  const parts = new Map();
  for (const one of named) parts.set(one.name, [...(parts.get(one.name) ?? []), one]);
  // One folder that holds most of the files would make one part with no map inside it (a flat source folder). Such a part
  // goes back to its communities of three files or more, each named by the folder and its most connected file; the smaller
  // communities join the largest.
  const grouped = new Map();
  for (const [name, group] of parts) {
    const members = group.flatMap((one) => one.ids);
    const big = group.filter((one) => one.ids.length >= 3).sort((x, y) => y.ids.length - x.ids.length || (x.ids[0] < y.ids[0] ? -1 : 1));
    if (members.length > all.length * 0.4 && members.length >= 12 && big.length >= 2) {
      const small = group.filter((one) => one.ids.length < 3).flatMap((one) => one.ids);
      big.forEach((one, at) => {
        const ids = at === 0 ? [...one.ids, ...small] : one.ids;
        const hub = [...one.ids].sort((x, y) => (degreeOf.get(y) ?? 0) - (degreeOf.get(x) ?? 0) || (x < y ? -1 : 1))[0];
        grouped.set(`${name} (${baseOf(stemOf(pathOf.get(hub)))})`, ids.map((id) => pathOf.get(id)));
      });
    } else grouped.set(name, members.map((id) => pathOf.get(id)));
  }
  let list = [...grouped].map(([name, members]) => ({ key: name, files: members.sort() })).sort((x, y) => y.files.length - x.files.length || (x.key < y.key ? -1 : 1));
  if (list.length > PARTS_MOST) {
    const rest = list.slice(PARTS_MOST - 1);
    list = [...list.slice(0, PARTS_MOST - 1), { key: "other", files: rest.flatMap((one) => one.files).sort() }];
  }
  return list;
}

const KEPT_KINDS = new Set(["readme", "openapi", "generator", "route", "page", "job", "table", "setting", "service", "url", "finding", "workflow", "ci_job", "container", "image", "compose", "compose_service", "infra", "resource", "runtime", "manifest", "settings", "migration"]);

// The condensed graph of D4, in graphify's node-link shape: one node for each part (with its files, its
// tests counted, and its top definitions), the nodes of the other layers, and links between parts and to
// those nodes. At most `most` bytes of JSON: the lists are cut, in the same order every time, until it fits.
export function condense(graph, { most = GRAPH_MOST } = {}) {
  const short = graph.graph.repo;
  const parts = partsOf(graph);
  const partOfPath = new Map();
  for (const part of parts) for (const path of part.files) partOfPath.set(path, makeId(short, "part", part.key === "." ? "root" : part.key));
  const nodeById = new Map(graph.nodes.map((one) => [one.id, one]));
  const partOf = (id) => {
    const one = nodeById.get(id);
    return one && one.source_file !== "" && one.layer !== "runs" ? partOfPath.get(one.source_file) : undefined;
  };
  const fileIdByPath = new Map(graph.nodes.filter((one) => one.kind === "file").map((one) => [one.source_file, one.id]));
  const degree = new Map();
  for (const one of graph.links) for (const end of [one.source, one.target]) degree.set(end, (degree.get(end) ?? 0) + 1);
  const testsOf = new Map(parts.map((part) => [makeId(short, "part", part.key === "." ? "root" : part.key), new Set()]));
  const aggregate = new Map();
  const add = (source, target, relation, confidence, score, layer) => {
    if (source === undefined || target === undefined || source === target) return;
    const key = `${source}\u0000${target}\u0000${relation}`;
    const have = aggregate.get(key);
    if (have) {
      have.weight += 1;
      if (confidence === "INFERRED" && have.confidence === "EXTRACTED") have.confidence = "INFERRED";
      have.confidence_score = Math.min(have.confidence_score, score);
    } else aggregate.set(key, { source, target, relation, confidence, confidence_score: score, weight: 1, layer });
  };
  const kept = new Set();
  for (const one of graph.nodes) if (KEPT_KINDS.has(one.kind)) kept.add(one.id);
  for (const one of graph.links) {
    const sourceNode = nodeById.get(one.source);
    if (one.relation === "tests") {
      const target = partOf(one.target);
      if (target && sourceNode) testsOf.get(target)?.add(sourceNode.source_file);
      continue;
    }
    if (one.relation === "contains" || one.relation === "method") continue;
    const a = partOf(one.source) ?? (kept.has(one.source) ? one.source : undefined);
    const b = partOf(one.target) ?? (kept.has(one.target) ? one.target : undefined);
    if (a === undefined || b === undefined) continue;
    if (partOf(one.source) && partOf(one.target)) add(a, b, "depends_on", one.confidence, one.confidence_score, "structure");
    else add(a, b, one.relation, one.confidence, one.confidence_score, one.layer);
  }
  const build = (fileCap, defCap) => {
    const out = [];
    for (const part of parts) {
      const id = makeId(short, "part", part.key === "." ? "root" : part.key);
      const paths = new Set(part.files);
      const defs = graph.nodes
        .filter((one) => (one.kind === "function" || one.kind === "class" || one.kind === "method") && paths.has(one.source_file))
        .sort((x, y) => (degree.get(y.id) ?? 0) - (degree.get(x.id) ?? 0) || (x.id < y.id ? -1 : 1))
        .slice(0, defCap);
      const files = [...part.files].sort((x, y) => (degree.get(fileIdByPath.get(y)) ?? 0) - (degree.get(fileIdByPath.get(x)) ?? 0) || (x < y ? -1 : 1)).slice(0, fileCap);
      out.push({ id, label: part.key === "." ? "(top folder)" : part.key, file_type: "concept", source_file: "", source_location: "", repo: short, layer: "structure", kind: "part", file_count: part.files.length, test_count: testsOf.get(id).size, files: files.sort(), defs: defs.map((one) => ({ id: one.id, label: one.label, file: one.source_file, line: Number(one.source_location.slice(1)) || 0, kind: one.kind })) });
    }
    return out;
  };
  const make = (fileCap, defCap, dropLayers) => {
    const partNodes = build(fileCap, defCap);
    const others = graph.nodes.filter((one) => kept.has(one.id) && !dropLayers.includes(one.kind));
    const ids = new Set([...partNodes, ...others].map((one) => one.id));
    const linkList = [...aggregate.values()].filter((one) => ids.has(one.source) && ids.has(one.target)).sort((x, y) => (`${x.source}${x.target}${x.relation}` < `${y.source}${y.target}${y.relation}` ? -1 : 1));
    return { directed: false, multigraph: false, graph: { ...graph.graph, condensed: true, counts: graph.counts, trimmed: dropLayers.length > 0 || fileCap < 400 || defCap < 20 }, nodes: [...partNodes, ...others], links: linkList };
  };
  // ponytail: cut in a fixed order (file lists, definitions, then whole kinds of nodes) until the JSON fits. Ceiling:
  // a repository with more than a few thousand routes or settings is cut by kind, not by rank.
  const steps = [[400, 20, []], [100, 20, []], [25, 10, []], [0, 5, []], [0, 0, []], [0, 0, ["url"]], [0, 0, ["url", "setting"]], [0, 0, ["url", "setting", "route", "page", "job"]], [0, 0, ["url", "setting", "route", "page", "job", "table", "finding"]]];
  let result = make(...steps[0]);
  for (const step of steps) {
    result = make(...step);
    if (JSON.stringify(result).length <= most) return result;
  }
  throw new RangeError("the condensed graph does not fit");
}

// --- A graph that a repository holds in `.seam/graph.json` (D11b), read as data that nobody vouches for.
//
// `readGraph` takes the text and returns the graph only when it has exactly the shape that `condense` writes: the same keys, the version 1,
// this repository's name, the caps of `buildGraph`, and no link that points at a node that is not there. Anything else gives null. It decides
// nothing about who owns the repository, and Seam never shows its text without the usual escaping.

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const hasKeys = (value, keys) => isObject(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
const fits = (value, most = 1000) => typeof value === "string" && value.length <= most && !/[\u0000-\u001f\u007f]/.test(value); // no control character: a line of a prompt or a page is one line
const count = (value) => Number.isSafeInteger(value) && value >= 0;
const level = (value) => typeof value === "number" && Number.isFinite(value);
const strings = (value, most) => Array.isArray(value) && value.length <= most && value.every((one) => fits(one, 500));
const COUNT_KEYS = ["nodes", "links", "files", "tests", "routes", "tables", "settings", "services", "findings"];
const NODE_KEYS = ["id", "label", "file_type", "source_file", "source_location", "repo", "layer", "kind"];
const LINK_KEYS = ["source", "target", "relation", "confidence", "confidence_score", "weight", "layer"];
const DEF_KEYS = ["id", "label", "file", "line", "kind"];
// the keys that a node may carry beyond NODE_KEYS (a part, a route, a setting, a finding, ...), each with the test of its value
const EXTRA = {
  file_count: count,
  test_count: count,
  files: (value) => strings(value, 400),
  defs: (value) => Array.isArray(value) && value.length <= 20 && value.every((one) => hasKeys(one, DEF_KEYS) && fits(one.id) && fits(one.label) && fits(one.file) && count(one.line) && fits(one.kind)),
  method: fits,
  path: fits,
  host: fits,
  environment: fits,
  ports: (value) => Array.isArray(value) && value.length <= 50 && value.every((one) => fits(one, 100) || count(one)),
  severity: fits,
  finding: count,
  package: fits,
  tool: fits,
  input: fits,
  remote: (value) => typeof value === "boolean" || fits(value),
  job: fits,
  fields: (value) => strings(value, 500),
  migrated: (value) => value === true,
  dependencies: (value) => strings(value, 2000),
  text: (value) => typeof value === "string" && value.length <= 3000 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value), // a README's first 1,500 characters: lines and tabs stay
};

export function readGraph(text, repository) {
  if (typeof text !== "string" || text.length > GRAPH_MOST) return null;
  let found;
  try {
    found = JSON.parse(text);
  } catch {
    return null;
  }
  if (!hasKeys(found, ["directed", "multigraph", "graph", "nodes", "links"]) || found.directed !== false || found.multigraph !== false) return null;
  const meta = found.graph;
  if (!hasKeys(meta, ["repo", "repository", "sha", "version", "condensed", "counts", "trimmed"]) || meta.version !== 1 || meta.condensed !== true || typeof meta.trimmed !== "boolean") return null;
  if (!fits(meta.repo, 200) || !fits(meta.repository, 200) || !fits(meta.sha, 64) || meta.repository.toLowerCase() !== String(repository).toLowerCase()) return null;
  if (meta.repo.toLowerCase() !== meta.repository.slice(meta.repository.indexOf("/") + 1).toLowerCase()) return null;
  if (!hasKeys(meta.counts, COUNT_KEYS) || !COUNT_KEYS.every((key) => count(meta.counts[key]))) return null;
  if (!Array.isArray(found.nodes) || !Array.isArray(found.links)) return null;
  const kinds = new Set([...KEPT_KINDS, "part"]);
  const ids = new Set();
  for (const one of found.nodes) {
    if (!isObject(one) || !NODE_KEYS.every((key) => Object.hasOwn(one, key)) || !Object.keys(one).every((key) => NODE_KEYS.includes(key) || Object.hasOwn(EXTRA, key))) return null;
    if (!NODE_KEYS.every((key) => fits(one[key], key === "label" ? 200 : 400)) || !kinds.has(one.kind) || !LAYERS.includes(one.layer) || one.repo !== meta.repo || ids.has(one.id) || normalizeId(one.id) !== one.id) return null; // an id is what makeId writes: it goes into a prompt as it is
    if (!Object.keys(one).every((key) => NODE_KEYS.includes(key) || EXTRA[key](one[key]))) return null;
    ids.add(one.id);
  }
  for (const one of found.links) {
    if (!hasKeys(one, LINK_KEYS) || !ids.has(one.source) || !ids.has(one.target) || !fits(one.relation, 100) || !fits(one.confidence, 20) || !level(one.confidence_score) || !level(one.weight) || !LAYERS.includes(one.layer)) return null;
  }
  return found;
}
