// What Seam reads from one file of a repository (SEAM-LEARN-1, slice 2, design D3). A code file is
// parsed with tree-sitter (treesitter.js); a file of settings, workflows, containers and migrations is
// read with a few patterns. The answer is a small record of NAMES ("facts"), never code:
//
//   defs      [{ name, kind, line, cls }]       classes, functions, methods
//   imports   [{ spec, names }]                 what the file imports, as written
//   calls     [{ from, name, line }]            a call to `name` from the def `from` ("" at the top)
//   routes    [{ method, path, handler, router, line }]   what the file serves
//   routers   [{ name, prefix }]                a router object and its own prefix
//   includes  [{ router, prefix }]              a router mounted under a prefix
//   urls      [{ method, host, path, line }]    what the file calls over the network (no query, no body)
//   settings  [name]                            the NAMES of settings the file reads, never a value
//   models    [{ name, table, fields }]         a class that maps to a table
//   tables    [{ name, fields }]                a table that a migration or a schema names
//   jobs      [{ kind, name, line }]            scheduled jobs, tasks, handlers, commands
//   config    { kind, ... }                     a workflow, a container file, a compose file, a manifest
//
// A value (a string that is not a route, a URL, a table or a setting NAME) is never kept, so no
// function body, no literal and no setting value reaches the database. The break test of learn.test.js
// searches the whole database for canary strings put into all three.

import { REPOSITORY_APP } from "./facts.js";
import { README_MOST } from "./model.js";
import { languageOf, parseFile } from "./treesitter.js";

export const FILE_MOST = 1024 * 1024; // a code file larger than this is counted, not read
export const CONFIG_MOST = 256 * 1024;
const LINE_MOST = 10000; // a line longer than this is a minified or generated file

// --- Which files are read.

const BINARY_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp", "ico", "bmp", "svgz", "tif", "tiff", "avif", "pdf", "zip", "gz", "tgz", "tar", "bz2", "xz", "7z", "rar", "jar", "war", "exe", "dll", "so", "dylib", "bin", "class", "o", "a", "woff", "woff2", "ttf", "otf", "eot", "mp3", "mp4", "mov", "avi", "webm", "wav", "ogg", "wasm", "sqlite", "db", "pyc", "psd", "ai", "map"]);
const LOCK_NAMES = new Set(["package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb", "bun.lock", "composer.lock", "pipfile.lock", "poetry.lock", "uv.lock", "gemfile.lock", "cargo.lock", "go.sum", "pdm.lock"]);
const SKIPPED_FOLDERS = new Set(["node_modules", "vendor", ".git", "bower_components", "__pycache__", ".venv", "venv", "site-packages", "dist", "build", ".next", ".nuxt", "coverage", ".tox", ".idea", ".vscode"]);

const CI_WORKFLOWS = `${REPOSITORY_APP.fixJob.ciFolder}workflows/`;
const ENV_FILE = /(^|\/)\.env(\.[a-z]+)?\.(example|sample|template|dist)$|(^|\/)(example|sample)\.env$/i;
const COMPOSE = /(^|\/)(docker-)?compose(\.[a-z0-9-]+)?\.ya?ml$/i;
const DOCKERFILE = /(^|\/)(Dockerfile(\.[A-Za-z0-9._-]+)?|[A-Za-z0-9._-]+\.Dockerfile)$/;
const MIGRATION = /(^|\/)(migrations?|db\/migrate|alembic\/versions)\//i;
const TEST = /(^|\/)(tests?|__tests__|specs?)\/|(^|\/)test_[^/]*\.py$|_test\.(py|php)$|\.(test|spec)\.[cm]?[jt]sx?$|Test\.php$/i;
export const isTest = (path) => TEST.test(path);
// 3.1 and 3.3: an API description, the config of a client generator, and the README.
const OPENAPI = /(^|\/)(openapi|swagger)\.(json|ya?ml)$/i;
const GENERATOR_CONFIG = /(^|\/)(orval|openapi-ts|openapi-codegen)\.config\.[cm]?[jt]s$/i;
const README = /^README(?:\.(?:md|markdown|rst|txt))?$/i;

// The kind of read a file gets, or the reason it is skipped: { use: "code" | "config" } or { skip: reason }.
// By its path alone, so that two steps that look at the same archive pick the same files.
export function classify(path) {
  const parts = path.split("/");
  const name = parts.at(-1);
  const lower = name.toLowerCase();
  if (parts.slice(0, -1).some((part) => SKIPPED_FOLDERS.has(part))) return { skip: "vendor" };
  if (OPENAPI.test(path)) return { use: "config", bare: true }; // an API description: only that it is there (it may be large, or one line)
  if (GENERATOR_CONFIG.test(path)) return { use: "config" }; // the config of a client generator, read for the file it names (before the language check: it is a script)
  if (parts.length === 1 && README.test(name)) return { use: "config" }; // the repository's own README: its first README_MOST characters (3.3)
  if (LOCK_NAMES.has(lower) || lower.endsWith(".lock")) return { skip: "lock" };
  const dot = lower.lastIndexOf(".");
  if (dot > 0 && BINARY_EXT.has(lower.slice(dot + 1))) return { skip: "binary" };
  if (languageOf(path) !== null) return { use: "code" };
  if (path.startsWith(CI_WORKFLOWS) && /\.ya?ml$/.test(lower)) return { use: "config" };
  if (ENV_FILE.test(path) || COMPOSE.test(path) || DOCKERFILE.test(path)) return { use: "config" };
  if (["package.json", "composer.json", "pyproject.toml", "schema.prisma"].includes(lower) || /^requirements[a-z0-9._-]*\.txt$/.test(lower)) return { use: "config" };
  if (lower.endsWith(".sql") || lower.endsWith(".tf")) return { use: "config" };
  return { skip: "other" };
}

// --- Small helpers over tree-sitter nodes.

export const blank = () => ({ defs: [], imports: [], calls: [], routes: [], routers: [], includes: [], urls: [], settings: [], models: [], tables: [], jobs: [] });
const line = (node) => node.startPosition.row + 1;
const field = (node, name) => node.childForFieldName(name);
const VERBS = new Set(["get", "post", "put", "patch", "delete", "options", "head"]);
const HTTP_OBJECTS = new Set(["axios", "got", "ky", "http", "https", "request", "superagent", "requests", "httpx", "session", "client", "api", "$http", "Http"]);
const clip = (text, most = 200) => (text.length > most ? text.slice(0, most) : text);

// A name that the code wrote as a name: `a`, `a.b`, `A::b`, `A\b`. Anything else (a call, an object, a string, a closure) is "",
// so that the text of an expression is never kept (the break test puts a canary in each place that takes one).
const ident = (text) => (typeof text === "string" && text.length <= 120 && /^[A-Za-z_$][\w$]*(?:(?:\.|::|\\)[A-Za-z_$][\w$]*)*$/.test(text) ? text : "");

// The text of a string literal (python, JavaScript or PHP), with its interpolations as {}, or null.
export function literal(node) {
  if (!node) return null;
  if (!["string", "string_literal", "template_string", "encapsed_string", "concatenated_string"].includes(node.type)) return null;
  const found = /^[a-zA-Z]{0,2}("""|'''|"|'|`)([\s\S]*)\1$/.exec(node.text);
  if (!found) return null;
  const fstring = node.type === "template_string" || /^[a-zA-Z]*f/i.test(node.text.slice(0, 3)) || (node.type === "encapsed_string" && /[$]/.test(found[2]));
  return fstring ? found[2].replace(/\$?\{[^{}]*\}/g, "{}").replace(/\$[A-Za-z_]\w*/g, "{}") : found[2];
}

// A URL argument: a literal, or a literal followed by something (`"/a/" + id`).
function urlOf(node) {
  if (!node) return null;
  if (node.type === "binary_expression" || node.type === "binary_operator") {
    const left = literal(field(node, "left"));
    return left === null ? null : `${left}{}`;
  }
  return literal(node);
}

// "https://host/a/b?x=1" -> { host, path }; "/a/b" -> { host: "", path }; "{}/a" (a base from a setting) -> { host: "", path: "/a" }.
export function splitUrl(raw) {
  let text = String(raw).split(/[?#]/)[0].trim();
  let host = "";
  const absolute = /^[a-z][a-z0-9+.-]*:\/\/([^/\s]*)(\/.*)?$/i.exec(text);
  if (absolute) {
    host = absolute[1].replace(/^[^@]*@/, "").toLowerCase();
    text = absolute[2] ?? "/";
  } else if (text.startsWith("{}")) text = text.slice(2);
  if (!text.startsWith("/") || /\s/.test(text) || text.length > 200 || host.includes("{}")) return null;
  return { host, path: normalizePath(text) };
}

// Route parameters of every framework as {}: ":id", "<int:id>", "[id]", "{id}", "{id:int}".
export function normalizePath(path) {
  return path
    .replace(/\{[^{}]*\}/g, "{}")
    .replace(/<[^<>]*>/g, "{}")
    .replace(/\[\[?\.{0,3}[^\][]*\]?\]/g, "{}")
    .replace(/\/:[A-Za-z_]\w*\??/g, "/{}")
    .replace(/\/{2,}/g, "/");
}

// --- Python.

const PY_MODEL_BASE = /(^|\.)(Model|Base|DeclarativeBase|SQLModel|AbstractModel)$/;
const PY_FIELD = /Column|Field|mapped_column|Mapped|ForeignKey|relationship/;
const SETTING_CALL = /^(os\.)?(environ\.get|getenv)$|^(env|config|getenv|env_var)$/;

function pythonFacts(root, path) {
  const f = blank();
  const urlsFile = /(^|\/)urls\.py$/.test(path);
  const visit = (node, scope) => {
    switch (node.type) {
      case "decorated_definition": {
        const definition = field(node, "definition");
        for (const decorator of node.namedChildren.filter((child) => child.type === "decorator")) decorate(decorator, definition, scope);
        if (definition) visit(definition, scope);
        return;
      }
      case "class_definition": {
        const name = field(node, "name")?.text;
        if (!name) break;
        if (scope.fn === "" && scope.cls === "") f.defs.push({ name, kind: "class", line: line(node), cls: "" });
        const bases = (field(node, "superclasses")?.namedChildren ?? []).map((base) => base.text);
        if (bases.some((base) => PY_MODEL_BASE.test(base))) f.models.push(modelOf(node, name));
        for (const child of field(node, "body")?.namedChildren ?? []) visit(child, { cls: name, fn: scope.fn });
        return;
      }
      case "function_definition": {
        const name = field(node, "name")?.text;
        if (!name) break;
        const nested = scope.fn !== "";
        const here = nested ? scope.fn : scope.cls ? `${scope.cls}.${name}` : name;
        if (!nested) f.defs.push({ name, kind: scope.cls ? "method" : "function", line: line(node), cls: scope.cls });
        for (const child of field(node, "body")?.namedChildren ?? []) visit(child, { cls: scope.cls, fn: here });
        return;
      }
      case "import_statement":
        for (const child of node.namedChildren) {
          const spec = child.type === "aliased_import" ? field(child, "name")?.text : child.text;
          if (spec) f.imports.push({ spec, names: [] });
        }
        return;
      case "import_from_statement": {
        const moduleNode = field(node, "module_name");
        const module = moduleNode?.text;
        if (!module) return;
        const names = node.namedChildren.filter((child) => child.id !== moduleNode.id).map((child) => (child.type === "aliased_import" ? field(child, "name")?.text : child.text)).filter(Boolean);
        f.imports.push({ spec: module, names: names.slice(0, 50) });
        return;
      }
      case "assignment": {
        const left = field(node, "left");
        const right = field(node, "right");
        if (left?.type === "identifier" && right?.type === "call") {
          const callee = field(right, "function")?.text ?? "";
          if (/(^|\.)(APIRouter|Blueprint|Router)$/.test(callee)) f.routers.push({ name: left.text, prefix: prefixArg(right) });
        }
        break;
      }
      case "subscript": {
        const value = field(node, "value")?.text;
        const key = literal(field(node, "subscript"));
        if ((value === "os.environ" || value === "environ") && key) f.settings.push(key);
        break;
      }
      case "call":
        pythonCall(node, scope);
        break;
      default:
    }
    for (const child of node.namedChildren) visit(child, scope);
  };

  const prefixArg = (call) => {
    for (const arg of field(call, "arguments")?.namedChildren ?? []) {
      if (arg.type === "keyword_argument" && ["prefix", "url_prefix"].includes(field(arg, "name")?.text)) return literal(field(arg, "value")) ?? "";
    }
    return "";
  };
  const firstArg = (call) => field(call, "arguments")?.namedChildren.find((arg) => arg.type !== "keyword_argument");

  function pythonCall(node, scope) {
    const callee = field(node, "function");
    const calleeText = callee?.text ?? "";
    const name = callee?.type === "attribute" ? field(callee, "attribute")?.text : callee?.type === "identifier" ? calleeText : null;
    if (name) f.calls.push({ from: scope.fn, name, line: line(node) });
    if (SETTING_CALL.test(calleeText)) {
      const key = literal(firstArg(node));
      if (key) f.settings.push(key);
    }
    if (name === "include_router") f.includes.push({ router: ident(firstArg(node)?.text), prefix: prefixArg(node) });
    if (callee?.type === "attribute" && VERBS.has(name)) {
      const object = field(callee, "object")?.text ?? "";
      const target = urlOf(firstArg(node));
      const parsed = target === null ? null : splitUrl(target);
      if (parsed && HTTP_OBJECTS.has(object.split(".").at(-1))) f.urls.push({ method: name.toUpperCase(), host: parsed.host, path: parsed.path, line: line(node) });
    }
    if (urlsFile && (calleeText === "path" || calleeText === "re_path")) {
      const route = literal(firstArg(node));
      const handler = field(node, "arguments")?.namedChildren.filter((arg) => arg.type !== "keyword_argument")[1];
      if (route !== null && handler && !/^include\b/.test(handler.text)) f.routes.push({ method: "ANY", path: route.replace(/^\^|\$$/g, ""), handler: ident(handler.text.replace(/\.as_view\(\)$/, "")).split(".").at(-1), router: "", line: line(node) });
    }
  }

  function decorate(decorator, definition, scope) {
    const call = decorator.namedChildren[0];
    const handler = definition ? field(definition, "name")?.text ?? "" : "";
    const calleeText = call?.type === "call" ? (field(call, "function")?.text ?? "") : (call?.text ?? "");
    const from = scope.cls ? `${scope.cls}.${handler}` : handler;
    if (call?.type === "call") {
      const found = /^(\w+)\.(get|post|put|patch|delete|options|head|route|api_route)$/.exec(calleeText);
      if (found) {
        const target = literal(firstArg(call));
        if (target !== null) {
          let methods = found[2] === "route" || found[2] === "api_route" ? ["GET"] : [found[2].toUpperCase()];
          for (const arg of field(call, "arguments").namedChildren) {
            if (arg.type === "keyword_argument" && field(arg, "name")?.text === "methods") methods = (field(arg, "value")?.namedChildren ?? []).map((item) => literal(item)?.toUpperCase()).filter(Boolean);
          }
          for (const method of methods.length ? methods : ["GET"]) f.routes.push({ method, path: target, handler: from, router: found[1], line: line(decorator) });
        }
      }
    }
    if (/(^|\.)(task|shared_task|periodic_task)$/.test(calleeText)) f.jobs.push({ kind: "task", name: handler, line: line(decorator) });
    else if (/(^|\.)(receiver|listens_for|subscribe)$/.test(calleeText)) f.jobs.push({ kind: "handler", name: handler, line: line(decorator) });
  }

  function modelOf(node, name) {
    let table = "";
    const fields = [];
    for (const statement of field(node, "body")?.namedChildren ?? []) {
      const assignment = statement.type === "expression_statement" ? statement.namedChildren[0] : statement;
      if (assignment?.type === "class_definition" && field(assignment, "name")?.text === "Meta") {
        for (const inner of field(assignment, "body")?.namedChildren ?? []) {
          const assign = inner.namedChildren[0];
          if (assign?.type === "assignment" && field(assign, "left")?.text === "db_table") table = literal(field(assign, "right")) ?? table;
        }
      }
      if (assignment?.type !== "assignment") continue;
      const left = field(assignment, "left")?.text ?? "";
      const right = field(assignment, "right");
      const annotation = field(assignment, "type")?.text ?? "";
      if (left === "__tablename__") table = literal(right) ?? table;
      else if (/^[A-Za-z_]\w*$/.test(left) && (PY_FIELD.test(annotation) || (right?.type === "call" && PY_FIELD.test(field(right, "function")?.text ?? "")))) fields.push(left);
    }
    return { name, table: table || name.toLowerCase(), fields: fields.slice(0, 40) };
  }

  visit(root, { cls: "", fn: "" });
  return f;
}

// --- JavaScript and TypeScript.

const JS_FUNCTION = new Set(["arrow_function", "function_expression", "function", "generator_function"]);

function scriptFacts(root) {
  const f = blank();
  const specifier = (node) => literal(node);
  const visit = (node, scope) => {
    switch (node.type) {
      case "class_declaration":
      case "abstract_class_declaration": {
        const name = field(node, "name")?.text;
        if (!name) break;
        if (scope.cls === "" && scope.fn === "") f.defs.push({ name, kind: "class", line: line(node), cls: "" });
        for (const child of field(node, "body")?.namedChildren ?? []) visit(child, { cls: name, fn: scope.fn });
        return;
      }
      case "method_definition": {
        const name = field(node, "name")?.text;
        if (!name) break;
        if (scope.fn === "") f.defs.push({ name, kind: "method", line: line(node), cls: scope.cls });
        const body = field(node, "body");
        if (body) visit(body, { cls: scope.cls, fn: scope.fn || (scope.cls ? `${scope.cls}.${name}` : name) });
        return;
      }
      case "function_declaration":
      case "generator_function_declaration": {
        const name = field(node, "name")?.text;
        if (!name) break;
        if (scope.fn === "") f.defs.push({ name, kind: "function", line: line(node), cls: "" });
        const body = field(node, "body");
        if (body) visit(body, { cls: scope.cls, fn: scope.fn || name });
        return;
      }
      case "variable_declarator": {
        const name = field(node, "name");
        const value = field(node, "value");
        if (name?.type === "identifier" && value && JS_FUNCTION.has(value.type) && scope.fn === "" && !scope.local && scope.cls === "") { // 5.1: not a helper that a callback declares
          f.defs.push({ name: name.text, kind: "function", line: line(node), cls: "" });
          const body = field(value, "body");
          if (body) visit(body, { cls: "", fn: name.text });
          return;
        }
        break;
      }
      case "import_statement": {
        const spec = specifier(field(node, "source"));
        if (spec) f.imports.push({ spec, names: node.descendantsOfType("identifier").map((id) => id.text).slice(0, 50) });
        return;
      }
      case "export_statement": {
        const spec = specifier(field(node, "source"));
        if (spec) {
          f.imports.push({ spec, names: [] });
          return;
        }
        break;
      }
      case "member_expression": {
        const object = field(node, "object")?.text ?? "";
        if (object === "process.env" || object === "import.meta.env") {
          const property = field(node, "property")?.text;
          if (property) f.settings.push(property);
        }
        break;
      }
      case "subscript_expression": {
        const object = field(node, "object")?.text ?? "";
        const key = literal(field(node, "index"));
        if ((object === "process.env" || object === "import.meta.env") && key) f.settings.push(key);
        break;
      }
      case "call_expression":
        scriptCall(node, scope);
        break;
      case "arrow_function":
      case "function_expression":
      case "function":
      case "generator_function": // a function that no name was given (a callback): a `const helper = () => ...` in it is local, not a definition (graphify's rule); its calls stay the file's own
        for (const child of node.namedChildren) visit(child, { ...scope, local: true });
        return;
      default:
    }
    for (const child of node.namedChildren) visit(child, scope);
  };

  const args = (call) => field(call, "arguments")?.namedChildren ?? [];

  function scriptCall(node, scope) {
    const callee = field(node, "function");
    const calleeText = callee?.text ?? "";
    const list = args(node);
    if (callee?.type === "import") {
      const spec = specifier(list[0]);
      if (spec) f.imports.push({ spec, names: [] });
      return;
    }
    if (calleeText === "require" && list[0]) {
      const spec = specifier(list[0]);
      if (spec) f.imports.push({ spec, names: [] });
      return;
    }
    const name = callee?.type === "member_expression" ? field(callee, "property")?.text : callee?.type === "identifier" ? calleeText : null;
    if (name) f.calls.push({ from: scope.fn, name, line: line(node) });
    if (calleeText === "fetch" && list[0]) {
      const parsed = splitUrlArg(list[0]);
      let method = "GET";
      for (const pair of list[1]?.namedChildren ?? []) if (pair.type === "pair" && field(pair, "key")?.text === "method") method = (literal(field(pair, "value")) ?? "GET").toUpperCase();
      if (parsed) f.urls.push({ method, host: parsed.host, path: parsed.path, line: line(node) });
      return;
    }
    if (callee?.type !== "member_expression") return;
    const object = field(callee, "object")?.text ?? "";
    const objectName = object.split(".").at(-1);
    if (VERBS.has(name) && HTTP_OBJECTS.has(objectName)) {
      const parsed = list[0] ? splitUrlArg(list[0]) : null;
      if (parsed) f.urls.push({ method: name.toUpperCase(), host: parsed.host, path: parsed.path, line: line(node) });
    } else if ((VERBS.has(name) || name === "all") && list.length >= 2) {
      const target = literal(list[0]);
      if (target !== null && target.startsWith("/")) f.routes.push({ method: name === "all" ? "ANY" : name.toUpperCase(), path: target, handler: handlerName(list.at(-1)), router: ident(object), line: line(node) });
    } else if (name === "use" && list.length >= 2) {
      const target = literal(list[0]);
      if (target !== null && target.startsWith("/") && list.at(-1).type === "identifier") f.includes.push({ router: list.at(-1).text, prefix: target });
    } else if (name === "route" && list[0] && literal(list[0])?.startsWith("/")) {
      f.routes.push({ method: "ANY", path: literal(list[0]), handler: "", router: ident(object), line: line(node) });
    } else if (name === "schedule" && /cron/i.test(object) && list[0]) {
      const when = literal(list[0]);
      f.jobs.push({ kind: "cron", name: when !== null && /^(?:@[a-z]+|(?:[\w*/,?#-]+ +){4,6}[\w*/,?#-]+)$/.test(when) ? when : "cron", line: line(node) }); // the schedule, as cron writes it
    } else if ((name === "model" && /mongoose/i.test(object)) || (name === "define" && /sequelize/i.test(object))) {
      const table = literal(list[0]);
      if (table) f.models.push({ name: table, table: table.toLowerCase(), fields: [] });
    }
  }
  const handlerName = (node) => (node.type === "identifier" ? node.text : node.type === "member_expression" ? (field(node, "property")?.text ?? "") : "");
  const splitUrlArg = (node) => {
    const raw = urlOf(node);
    return raw === null ? null : splitUrl(raw);
  };

  visit(root, { cls: "", fn: "" });
  return f;
}

// --- PHP.

const PHP_COLUMNS = new Set(["id", "string", "integer", "bigInteger", "text", "boolean", "timestamp", "timestamps", "decimal", "float", "double", "date", "dateTime", "json", "foreignId", "uuid", "enum", "char", "unsignedBigInteger", "unsignedInteger", "longText", "mediumText", "smallInteger", "tinyInteger", "binary", "rememberToken", "softDeletes"]);

function phpFacts(root) {
  const f = blank();
  const argsOf = (node) => (field(node, "arguments")?.namedChildren ?? []).map((arg) => (arg.type === "argument" ? arg.namedChildren[0] : arg)).filter(Boolean);
  const visit = (node, scope) => {
    switch (node.type) {
      case "class_declaration":
      case "interface_declaration":
      case "trait_declaration": {
        const name = field(node, "name")?.text;
        if (!name) break;
        f.defs.push({ name, kind: "class", line: line(node), cls: "" });
        const extendsModel = node.namedChildren.some((child) => child.type === "base_clause" && /(^|\\)Model$/.test(child.namedChildren[0]?.text ?? ""));
        if (extendsModel) {
          let table = "";
          for (const property of field(node, "body")?.namedChildren ?? []) {
            if (property.type !== "property_declaration") continue;
            const element = property.namedChildren.find((child) => child.type === "property_element");
            if (element?.namedChildren[0]?.text === "$table") table = literal(element.namedChildren.at(-1)) ?? table;
          }
          f.models.push({ name, table: table || `${name.toLowerCase()}s`, fields: [] });
        }
        for (const child of field(node, "body")?.namedChildren ?? []) visit(child, { cls: name, fn: scope.fn });
        return;
      }
      case "method_declaration": {
        const name = field(node, "name")?.text;
        if (!name) break;
        f.defs.push({ name, kind: "method", line: line(node), cls: scope.cls });
        const body = field(node, "body");
        if (body) visit(body, { cls: scope.cls, fn: scope.cls ? `${scope.cls}.${name}` : name });
        return;
      }
      case "function_definition": {
        const name = field(node, "name")?.text;
        if (!name) break;
        f.defs.push({ name, kind: "function", line: line(node), cls: "" });
        const body = field(node, "body");
        if (body) visit(body, { cls: "", fn: name });
        return;
      }
      case "namespace_use_clause": {
        const name = node.namedChildren.find((child) => child.type === "qualified_name" || child.type === "name")?.text;
        if (name) f.imports.push({ spec: name, names: [] });
        return;
      }
      case "include_expression":
      case "include_once_expression":
      case "require_expression":
      case "require_once_expression": {
        const spec = literal(node.namedChildren.find((child) => child.type === "string" || child.type === "encapsed_string"));
        if (spec) f.imports.push({ spec, names: [] });
        break;
      }
      case "function_call_expression": {
        const name = field(node, "function")?.text ?? "";
        const first = literal(argsOf(node)[0]);
        if (["env", "getenv"].includes(name) && first) f.settings.push(first);
        f.calls.push({ from: scope.fn, name: name.split("\\").at(-1), line: line(node) });
        break;
      }
      case "member_call_expression": {
        const name = field(node, "name")?.text ?? "";
        f.calls.push({ from: scope.fn, name, line: line(node) });
        if ((name === "command" || name === "job") && /\$schedule/.test(field(node, "object")?.text ?? "")) f.jobs.push({ kind: "schedule", name: literal(argsOf(node)[0]) ?? (ident(argsOf(node)[0]?.text) || name), line: line(node) });
        const column = PHP_COLUMNS.has(name) ? literal(argsOf(node)[0]) : null;
        if (column && /\$table\b/.test(field(node, "object")?.text ?? "")) scope.columns?.push(column);
        break;
      }
      case "scoped_call_expression": {
        const scopeName = field(node, "scope")?.text ?? "";
        const name = field(node, "name")?.text ?? "";
        const list = argsOf(node);
        f.calls.push({ from: scope.fn, name, line: line(node) });
        if (scopeName === "Route" && (VERBS.has(name) || ["any", "match", "resource", "apiResource"].includes(name))) {
          const target = literal(list[0]);
          if (target !== null) f.routes.push({ method: VERBS.has(name) ? name.toUpperCase() : "ANY", path: target.startsWith("/") ? target : `/${target}`, handler: phpHandler(list[1]), router: "", line: line(node) });
        } else if (scopeName === "Schema" && (name === "create" || name === "table")) {
          const table = literal(list[0]);
          if (table && name === "create") {
            const columns = [];
            visit(list[1] ?? node, { ...scope, columns });
            f.tables.push({ name: table, fields: columns.slice(0, 40) });
            return;
          }
        } else if (scopeName === "Http" && VERBS.has(name)) {
          const target = literal(list[0]);
          const parsed = target === null ? null : splitUrl(target);
          if (parsed) f.urls.push({ method: name.toUpperCase(), host: parsed.host, path: parsed.path, line: line(node) });
        }
        break;
      }
      default:
    }
    for (const child of node.namedChildren) visit(child, scope);
  };
  const phpHandler = (node) => {
    if (!node) return "";
    if (node.type === "array_creation_expression") { // [Class::class, 'method']: its own two elements, never what is inside a closure
      const items = node.namedChildren.map((item) => item.namedChildren[0]).filter(Boolean);
      const klass = ident(items.find((item) => item.type === "class_constant_access_expression")?.namedChildren[0]?.text);
      const method = ident(literal(items.find((item) => item.type === "string" || item.type === "encapsed_string")) ?? "");
      return klass ? (method ? `${klass}.${method}` : klass) : "";
    }
    return ident((literal(node) ?? "").replace("@", ".")); // 'Class@method'; a closure or anything else gives ""
  };

  visit(root, { cls: "", fn: "" });
  return f;
}

// --- Files of settings, containers, workflows and tables, read with patterns.

const NAME_RE = /^[A-Za-z_][A-Za-z0-9_.-]{0,99}$/;
const dedupe = (items) => [...new Set(items)];

function sqlTables(text) {
  const out = [];
  for (const match of text.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?[`"[]?([A-Za-z_][\w.]*)[`"\]]?\s*\(([\s\S]*?)\)\s*;/gi)) {
    const fields = match[2].split(/,\s*(?![^()]*\))/).map((part) => /^\s*[`"[]?([A-Za-z_]\w*)/.exec(part)?.[1]).filter((name) => name && !/^(primary|foreign|unique|constraint|key|index|check)$/i.test(name));
    out.push({ name: match[1].split(".").at(-1).toLowerCase(), fields: fields.slice(0, 40) });
  }
  return out;
}

// Tables named in the migration of a code file (python alembic and django, JavaScript knex), by pattern.
export function migrationTables(text) {
  const out = [];
  for (const match of text.matchAll(/create_table\(\s*["']([A-Za-z_]\w*)["']([\s\S]*?)(?=\n\s*\)\s*$|\n\s*op\.|$)/g)) {
    out.push({ name: match[1], fields: dedupe([...match[2].matchAll(/Column\(\s*["']([A-Za-z_]\w*)["']/g)].map((one) => one[1])).slice(0, 40) });
  }
  for (const match of text.matchAll(/CreateModel\(\s*name=["']([A-Za-z_]\w*)["']([\s\S]*?)\n\s*\]\s*,?/g)) {
    out.push({ name: match[1].toLowerCase(), fields: dedupe([...match[2].matchAll(/\(\s*["']([A-Za-z_]\w*)["']\s*,\s*models\./g)].map((one) => one[1])).slice(0, 40) });
  }
  for (const match of text.matchAll(/createTable\(\s*["'`]([A-Za-z_]\w*)["'`]([\s\S]*?)(?=\n\}\)|\n\s*\}\s*\)|$)/g)) {
    out.push({ name: match[1], fields: dedupe([...match[2].matchAll(/\.\s*(?:string|integer|text|boolean|timestamp|decimal|float|bigInteger|uuid|json|date)\(\s*["'`]([A-Za-z_]\w*)["'`]/g)].map((one) => one[1])).slice(0, 40) });
  }
  return out;
}

function prismaTables(text) {
  return [...text.matchAll(/^model\s+([A-Za-z_]\w*)\s*\{([\s\S]*?)^\}/gm)].map((match) => ({
    name: match[1],
    fields: match[2].split("\n").map((row) => /^\s*([A-Za-z_]\w*)\s+[A-Za-z]/.exec(row)?.[1]).filter(Boolean).slice(0, 40),
  }));
}

function workflowConfig(text) {
  const lines = text.split(/\r?\n/);
  const name = /^name\s*:\s*(.+)$/m.exec(text)?.[1]?.replace(/^["']|["']$/g, "").trim() ?? "";
  const jobsAt = lines.findIndex((row) => /^jobs\s*:/.test(row));
  const jobs = [];
  if (jobsAt >= 0) {
    for (let at = jobsAt + 1; at < lines.length; at++) {
      if (/^\S/.test(lines[at]) && lines[at].trim() !== "" && !lines[at].startsWith("#")) break;
      const job = /^ {2}([A-Za-z0-9_-]+)\s*:\s*$/.exec(lines[at]);
      if (job) jobs.push({ name: job[1], environment: "", uses: [] });
      else if (jobs.length) {
        const environment = /^\s+environment\s*:\s*([A-Za-z0-9_-]+)\s*$/.exec(lines[at]) ?? /^\s+name\s*:\s*([A-Za-z0-9_-]+)\s*$/.exec(lines[at]);
        if (environment && lines[at - 1]?.trim().startsWith("environment")) jobs.at(-1).environment = environment[1];
        else if (/^\s+environment\s*:/.test(lines[at]) && environment) jobs.at(-1).environment = environment[1];
        const uses = /^\s+-?\s*uses\s*:\s*([^@\s]+)/.exec(lines[at]);
        if (uses) jobs.at(-1).uses.push(uses[1]);
      }
    }
  }
  const events = dedupe([...(/^on\s*:\s*\[([^\]]*)\]/m.exec(text)?.[1].split(",").map((one) => one.trim()) ?? []), ...[...text.matchAll(/^ {2}([a-z_]+)\s*:/gm)].map((one) => one[1]).filter((one) => ["push", "pull_request", "schedule", "workflow_dispatch", "release", "workflow_call"].includes(one))]);
  const settings = dedupe([...text.matchAll(/\$\{\{\s*(?:secrets|vars)\.([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g)].map((one) => one[1]));
  return { kind: "workflow", name, events, jobs: jobs.slice(0, 40), settings };
}

function dockerConfig(text) {
  const images = dedupe([...text.matchAll(/^\s*FROM\s+(?:--platform=\S+\s+)?(\S+)/gim)].map((one) => one[1]).filter((one) => one.toLowerCase() !== "scratch" && !one.startsWith("$")));
  const ports = dedupe([...text.matchAll(/^\s*EXPOSE\s+(.+)$/gim)].flatMap((one) => one[1].split(/\s+/)).map((one) => one.replace(/\/.*/, "")).filter((one) => /^\d{1,5}$/.test(one)));
  const settings = dedupe([...text.matchAll(/^\s*(?:ENV|ARG)\s+([A-Za-z_][A-Za-z0-9_]*)/gim)].map((one) => one[1]));
  return { kind: "container", images: images.slice(0, 10), ports: ports.slice(0, 10), settings };
}

function composeConfig(text) {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((row) => /^services\s*:/.test(row));
  const services = [];
  const settings = [];
  if (at >= 0) {
    let block = "";
    for (const row of lines.slice(at + 1)) {
      if (/^\S/.test(row) && row.trim() !== "" && !row.startsWith("#")) break;
      const service = /^ {2}([A-Za-z0-9_-]+)\s*:\s*$/.exec(row);
      if (service) {
        services.push({ name: service[1], image: "", build: false, ports: [] });
        block = "";
        continue;
      }
      if (!services.length) continue;
      const key = /^ {4}([a-z_]+)\s*:\s*(.*)$/.exec(row);
      if (key) {
        block = key[1];
        if (key[1] === "image") services.at(-1).image = key[2].replace(/^["']|["']$/g, "").trim();
        if (key[1] === "build") services.at(-1).build = true;
        continue;
      }
      if (block === "environment") {
        const entry = /^\s+-\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:=|$)/.exec(row) ?? /^\s+([A-Za-z_][A-Za-z0-9_]*)\s*:/.exec(row);
        if (entry) settings.push(entry[1]);
      }
      if (block === "ports") {
        const port = /^\s+-\s*["']?(?:[\d.]+:)?(\d+)/.exec(row);
        if (port) services.at(-1).ports.push(port[1]);
      }
    }
  }
  return { kind: "compose", services: services.slice(0, 30), settings: dedupe(settings) };
}

// The README's first README_MOST characters, as text: no control characters, and no angle brackets that could close a data block.
const readmeText = (text) => text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, " ").replace(/[<>]/g, " ").trim().slice(0, README_MOST);

// 3.1 kind 2: the file that a client generator names as its input. Only a token that ends in .json, .yaml or .yml, of a safe shape,
// is kept (a path, or a URL's path with no host and no query); nothing else of the config or the command is.
const SPEC_TOKEN = /^[A-Za-z0-9_@.~/:-]{1,200}\.(?:json|ya?ml)$/;
const NOT_SPEC = /(^|\/)(package|tsconfig|composer|jsconfig|eslint)[A-Za-z0-9._-]*\.json$/i;
export function inputsOf(text) {
  const found = [];
  for (const token of text.split(/["'`\s=,;()[\]{}]+/)) {
    const clean = token.split("?")[0];
    if (!SPEC_TOKEN.test(clean) || NOT_SPEC.test(clean) || clean.startsWith("-")) continue;
    const remote = /^https?:/.test(clean);
    const path = remote ? `/${clean.replace(/^https?:(?:\/\/)?[^/]*\/?/, "")}` : clean;
    if (!found.some((one) => one.path === path)) found.push({ path, remote });
    if (found.length >= 5) break;
  }
  return found;
}
const GENERATORS = ["openapi-typescript", "@hey-api/openapi-ts", "orval", "openapi-generator-cli", "swagger-typescript-api"];
// The generators that the scripts of a package.json run: the tool's name and the file it is pointed at. The script itself is not kept.
function scriptGenerators(scripts) {
  const out = [];
  for (const value of Object.values(scripts ?? {})) {
    if (typeof value !== "string" || value.length > 1000) continue;
    for (const tool of GENERATORS) if (value.split(/[\s;&|]+/).includes(tool)) out.push({ tool, inputs: inputsOf(value) });
  }
  return out.slice(0, 10);
}

function manifestConfig(name, text) {
  if (name === "package.json" || name === "composer.json") {
    const value = JSON.parse(text);
    const keys = (object) => (object && typeof object === "object" && !Array.isArray(object) ? Object.keys(object).filter((key) => key.length <= 120) : []);
    return {
      kind: "manifest",
      package: typeof value.name === "string" ? value.name.slice(0, 120) : "",
      dependencies: dedupe([...keys(value.dependencies), ...keys(value.devDependencies), ...keys(value.require), ...keys(value["require-dev"])]).slice(0, 300),
      scripts: keys(value.scripts).slice(0, 40), // the NAMES of commands, never what they run
      generators: name === "package.json" ? scriptGenerators(value.scripts) : [],
    };
  }
  if (name === "pyproject.toml") {
    return {
      kind: "manifest",
      package: /^\s*name\s*=\s*["']([^"']+)["']/m.exec(text)?.[1] ?? "",
      dependencies: dedupe([...text.matchAll(/^\s*["']([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:[<>=!~[;]|["'])/gm)].map((one) => one[1].toLowerCase())).slice(0, 300),
      scripts: [],
    };
  }
  return { kind: "manifest", package: "", dependencies: dedupe(text.split(/\r?\n/).map((row) => /^\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:[<>=!~[;#]|$)/.exec(row)?.[1]?.toLowerCase()).filter(Boolean)).slice(0, 300), scripts: [] };
}

function configFacts(path, text) {
  const name = path.split("/").at(-1);
  const f = blank();
  if (path.startsWith(CI_WORKFLOWS)) f.config = workflowConfig(text);
  else if (README.test(name) && !path.includes("/")) f.config = { kind: "readme", text: readmeText(text) };
  else if (GENERATOR_CONFIG.test(path)) f.config = { kind: "generator_file", generators: [{ tool: name.slice(0, name.indexOf(".")), inputs: inputsOf(text) }] };
  else if (ENV_FILE.test(path)) f.config = { kind: "settings", settings: dedupe(text.split(/\r?\n/).map((row) => /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(row)?.[1]).filter(Boolean)).slice(0, 200) }; // the name before the `=`, never the value
  else if (COMPOSE.test(path)) f.config = composeConfig(text);
  else if (DOCKERFILE.test(path)) f.config = dockerConfig(text);
  else if (name === "schema.prisma") f.tables = prismaTables(text);
  else if (name.endsWith(".sql")) f.tables = sqlTables(text);
  else if (name.endsWith(".tf")) f.config = { kind: "infra", resources: dedupe([...text.matchAll(/^\s*resource\s+"([A-Za-z0-9_]+)"\s+"([A-Za-z0-9_-]+)"/gm)].map((one) => `${one[1]}.${one[2]}`)).slice(0, 100) };
  else f.config = manifestConfig(name, text);
  return f;
}

// --- The one entry: a file's path and its text, in; its facts out (null: the file could not be read).

// { facts, broken } where `broken` says the parser met a syntax error. A bad file never throws.
export async function extractFile(path, text) {
  const how = classify(path);
  if (how.use === undefined) return null;
  if (how.bare) return { facts: { ...blank(), config: { kind: "openapi" } }, broken: false };
  if (text.length > (how.use === "code" ? FILE_MOST : CONFIG_MOST)) return { facts: null, reason: "large" };
  if (text.split("\n").some((row) => row.length > LINE_MOST)) return { facts: null, reason: "large" };
  let facts;
  let broken = false;
  try {
    if (how.use === "config") facts = configFacts(path, text);
    else {
      const language = languageOf(path);
      const run = { python: pythonFacts, javascript: scriptFacts, typescript: scriptFacts, tsx: scriptFacts, php: phpFacts }[language];
      const parsed = await parseFile(path, text, (root) => run(root, path));
      if (parsed === null) return { facts: null, reason: "error" };
      facts = parsed.value;
      broken = parsed.broken;
      if (MIGRATION.test(path)) facts.tables.push(...migrationTables(text));
    }
  } catch {
    return { facts: null, reason: "error" };
  }
  // names only: a setting or a table is a plain name, whatever the code held
  facts.settings = dedupe(facts.settings.filter((setting) => NAME_RE.test(setting)));
  facts.models = facts.models.map((model) => ({ ...model, name: clip(model.name, 100), table: clip(model.table, 100) }));
  return { facts, broken };
}
