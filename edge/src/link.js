// Learn the application, slice 3 (SEAM-LEARN-1, design D5): the links between the repositories of a system. Pure functions over the
// condensed graphs of the repositories (graph.js `condense`): no storage, no host, no model.
//
// A place where one repository's output is another's input is a contract, with one producer and one or more consumers. Four kinds,
// each an exact match, never a guess:
//
//   route            a route served (method, path with its parameters as {}) and a URL called by another repository (method and
//                    path, segment by segment; the base URL, which is a setting, is not in the path)
//   api_description  an API description that one repository keeps (openapi.json, or a framework that makes one) and a client
//                    generator of another repository whose input is that file
//   database         the same table name in two repositories; or the repository that holds the migrations of a database and a
//                    repository with no tables of its own that reads a database setting of the same name
//   package          the name that one repository publishes (package.json, pyproject.toml) and a repository that depends on it
//
// Each link is INFERRED with the confidence 0.85. A call to a route that no other repository serves, in a repository whose
// neighbour serves routes of the same first segment, becomes a question, and nothing else changes. Only names are read: a setting
// is its name, never its value (no value is in the graphs).

export const LINK_SCORE = 0.85;

const nodesOf = (graph, kind) => graph.nodes.filter((one) => one.kind === kind);
const shortOf = (graph) => graph.graph.repo;
const end = (graph, one) => ({ repo: shortOf(graph), id: one.id, label: one.label });

// A served route and a called URL agree when the method agrees (a route for every method agrees with each) and the paths agree
// segment by segment: a parameter of the route ({}) takes any one segment; a parameter of the call takes only a parameter.
export function sameRoute(route, call) {
  if (route.method !== call.method && route.method !== "ANY") return false;
  const [a, b] = [route.path.split("/"), call.path.split("/")];
  return a.length === b.length && a.every((part, at) => part === b[at] || (part === "{}" && b[at] !== ""));
}

const calls = (graph) => nodesOf(graph, "url").filter((one) => one.host === "" && typeof one.path === "string" && one.path.startsWith("/") && one.path !== "/");
const routes = (graph) => nodesOf(graph, "route");
const firstSegment = (path) => path.split("/")[1] ?? "";

function routeLinks(graphs, links, questions) {
  for (const client of graphs) {
    const own = routes(client);
    for (const call of calls(client)) {
      if (own.some((route) => sameRoute(route, call))) continue; // a call to the repository's own route is not a contract between two
      let found = false;
      for (const server of graphs) {
        if (server === client) continue;
        for (const route of routes(server).filter((one) => sameRoute(one, call))) {
          found = true;
          links.push({ kind: "route", from: end(client, call), to: end(server, route), via: `${call.method} ${call.path}` });
        }
      }
      if (found) continue;
      const word = firstSegment(call.path);
      const server = word === "" || word === "{}" ? undefined : graphs.find((other) => other !== client && routes(other).some((route) => firstSegment(route.path) === word));
      if (server) questions.push({ text: `${shortOf(client)} calls ${call.method} ${call.path}, but ${shortOf(server)} does not serve that route. Which of the two is right?`, sources: [call.id] });
    }
  }
}

// What a framework serves as its API description, by the package that makes it (the path as served).
const SERVES = { fastapi: "/openapi.json", "@nestjs/swagger": "/api-json", "drf-spectacular": "/api/schema/" };
const normalizeName = (name) => String(name).toLowerCase().replace(/[._]+/g, "-");

function descriptionLinks(graphs, links) {
  const kept = graphs.map((graph) => {
    const manifests = nodesOf(graph, "manifest");
    const files = nodesOf(graph, "openapi").map((one) => ({ one, path: one.source_file, served: false }));
    for (const manifest of manifests) {
      for (const [name, path] of Object.entries(SERVES)) if ((manifest.dependencies ?? []).map(normalizeName).includes(name)) files.push({ one: manifest, path, served: true });
    }
    return { graph, files };
  });
  for (const client of graphs) {
    for (const generator of nodesOf(client, "generator").filter((one) => typeof one.input === "string")) {
      for (const { graph: server, files } of kept) {
        if (server === client) continue;
        const wanted = generator.input.replace(/^(?:\.{1,2}\/)+/, "");
        for (const file of files) {
          const same = generator.remote ? generator.input === (file.served ? file.path : `/${file.path}`) : !file.served && wanted === `${shortOf(server)}/${file.path}`;
          if (same) links.push({ kind: "api_description", from: end(client, generator), to: { ...end(server, file.one), label: file.served ? `${file.path} (made by the framework)` : file.path }, via: generator.input });
        }
      }
    }
  }
}

const DATABASE_SETTING = /^(DATABASE|DB)_(URL|URI|DSN|HOST|NAME)$|^(POSTGRES|MYSQL|MONGO)[A-Z_]*_(URL|URI)$/;

function databaseLinks(graphs, links) {
  const byName = new Map();
  for (const graph of graphs) for (const table of nodesOf(graph, "table")) byName.set(table.label, [...(byName.get(table.label) ?? []), { graph, table }]);
  for (const [name, holders] of [...byName].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    if (new Set(holders.map((one) => shortOf(one.graph))).size < 2) continue;
    const owner = holders.find((one) => one.table.migrated) ?? holders[0];
    for (const reader of holders) if (reader !== owner && shortOf(reader.graph) !== shortOf(owner.graph)) links.push({ kind: "database", from: end(reader.graph, reader.table), to: end(owner.graph, owner.table), via: `the table ${name}` });
  }
  for (const owner of graphs) {
    if (!nodesOf(owner, "table").some((one) => one.migrated)) continue;
    const settings = new Map(nodesOf(owner, "setting").map((one) => [one.label, one]));
    for (const reader of graphs) {
      if (reader === owner || nodesOf(reader, "table").length > 0) continue; // a repository with tables of its own has a database of its own
      for (const setting of nodesOf(reader, "setting").filter((one) => DATABASE_SETTING.test(one.label) && settings.has(one.label))) {
        links.push({ kind: "database", from: end(reader, setting), to: end(owner, settings.get(setting.label)), via: `the setting ${setting.label} (the migrations are in ${shortOf(owner)})` });
      }
    }
  }
}

function packageLinks(graphs, links) {
  for (const owner of graphs) {
    for (const published of nodesOf(owner, "manifest").filter((one) => typeof one.package === "string" && one.package !== "")) {
      for (const user of graphs) {
        if (user === owner) continue;
        for (const manifest of nodesOf(user, "manifest")) {
          if ((manifest.dependencies ?? []).some((name) => normalizeName(name) === normalizeName(published.package))) links.push({ kind: "package", from: end(user, manifest), to: end(owner, published), via: published.package });
        }
      }
    }
  }
}

// The names of outside services that an import tells of (the SDK's package name to the service's name): graph.js reads imports with it,
// and Your system (views-model.js) reads the building blocks of an open item with it. One table.
export const SERVICES = [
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

// What a founder reads an outside service as: its kind, and the name to show. The services above give their own names (an SDK's);
// a web address that the code calls gives its host. One table, first match wins, so the specific rows come first.
// ponytail: a fixed table of well-known names and hosts. Ceiling: a service that is not here shows under its own name, as "Other".
// Upgrade path: more rows. Seam never guesses a kind from anything but this table.
export const SERVICE_KINDS = [
  ["payments", "Payments"], ["database", "Databases"], ["email", "E-mail"], ["hosting", "Hosting and cloud"], ["sign-in", "Sign-in"], ["files", "Files and storage"], ["analytics", "Analytics and monitoring"], ["other", "Other"],
];
const KIND_ROWS = [
  [/^stripe$|(^|\.)stripe\.com$/, "payments", "Stripe"],
  [/(^|\.)paypal\.com$/, "payments", "PayPal"],
  [/(^|\.)(paystack\.co|payfast\.co\.za|yoco\.com|squareup\.com)$/, "payments", ""],
  [/^(postgres|postgresql)$/, "database", "Postgres"],
  [/^(mysql|mariadb)$/, "database", "MySQL"],
  [/^(redis|mongo|mongodb|elasticsearch|supabase|sql database)$/, "database", ""],
  [/^sendgrid$|(^|\.)sendgrid\.(com|net)$/, "email", "SendGrid"],
  [/(^|\.)(mailgun\.(com|net)|postmarkapp\.com|mailchimp\.com)$|^smtp\./, "email", ""],
  [/^email[.-].*amazonaws\.com$/, "email", "Amazon SES"],
  [/(^|\.)accounts\.google\.com$/, "sign-in", "Google sign-in"],
  [/^cognito-idp\..*amazonaws\.com$/, "sign-in", "Amazon Cognito"],
  [/(^|\.)auth0\.com$/, "sign-in", "Auth0"],
  [/(^|\.)okta\.com$/, "sign-in", "Okta"],
  [/(^|\.)clerk\.com$/, "sign-in", "Clerk"],
  [/^s3[.-].*amazonaws\.com$|^[^.]+\.s3[.-].*amazonaws\.com$|^s3\.amazonaws\.com$/, "files", "Amazon S3"],
  [/(^|\.)cloudinary\.com$/, "files", ""],
  [/^aws$|(^|\.)amazonaws\.com$/, "hosting", "AWS"],
  [/^firebase$|(^|\.)(firebaseio\.com|firebaseapp\.com)$/, "hosting", "Firebase"],
  [/(^|\.)(vercel\.com|vercel\.app|netlify\.app|herokuapp\.com|cloudflare\.com|azure\.com|windows\.net)$/, "hosting", ""],
  [/^sentry$|(^|\.)sentry\.io$/, "analytics", "Sentry"],
  [/(^|\.)(google-analytics\.com|mixpanel\.com|segment\.io|posthog\.com|plausible\.io)$/, "analytics", ""],
];
export function serviceKind(label) {
  const text = String(label).toLowerCase();
  const row = KIND_ROWS.find(([pattern]) => pattern.test(text));
  return row ? { kind: row[1], name: row[2] || label } : { kind: "other", name: label };
}

// What a founder reads each kind of outside tool as: a quiet label for the card, and one line of what it does for the business.
// ponytail: one fixed table, with one split by name (monitoring and counting visitors are both "analytics"). Ceiling: a tool that is
// not in KIND_ROWS is "other" and says only that Seam found it in the code; a known kind says what its kind does, never more.
// Upgrade path: more rows. Seam never says what a tool does for the business except from this table.
const ANALYTICS_LINES = { Sentry: "Tells your developer when something breaks." };
export const SERVICE_WORDS = {
  payments: ["Payments", "Takes payments from your customers."],
  email: ["E-mail", "Sends e-mail to your customers."],
  database: ["Your data", "Keeps your data."],
  "sign-in": ["Sign-in", "Lets people sign in."],
  hosting: ["Hosting", "Runs your system."],
  files: ["Files", "Keeps your files."],
  analytics: ["Analytics and monitoring", "Counts your visitors."],
  other: ["Other", "Seam found it in the code."],
};
export const serviceWords = ({ kind, name }) => {
  const [label, line] = SERVICE_WORDS[kind] ?? SERVICE_WORDS.other;
  return { label, line: kind === "analytics" ? (ANALYTICS_LINES[name] ?? line) : line };
};

// The links, the outside services, the setting names that more than one repository reads, and the questions.
export function linkGraphs(graphs) {
  const sorted = [...graphs].sort((a, b) => (shortOf(a) < shortOf(b) ? -1 : 1));
  const found = [];
  const questions = [];
  routeLinks(sorted, found, questions);
  descriptionLinks(sorted, found);
  databaseLinks(sorted, found);
  packageLinks(sorted, found);
  const seen = new Set();
  const links = [];
  for (const one of found) {
    const key = `${one.kind}\u0000${one.from.id}\u0000${one.to.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({ ...one, confidence: "INFERRED", confidence_score: LINK_SCORE });
  }
  const collect = (kind) => {
    const names = new Map();
    for (const graph of sorted) for (const one of nodesOf(graph, kind)) names.set(one.label, [...new Set([...(names.get(one.label) ?? []), shortOf(graph)])]);
    return [...names].sort((x, y) => (x[0] < y[0] ? -1 : 1)).map(([name, repos]) => ({ name, repos }));
  };
  return { links, services: collect("service"), settings: collect("setting").filter((one) => one.repos.length > 1), questions };
}
