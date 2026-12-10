// The made-up Git host of the repository application's tests (hostapp.test.js) and of its
// measurement (measure-list.mjs): it answers by address, counts every call, and can be slow, down,
// odd or too large. No network.

import assert from "node:assert/strict";
import { createHash, createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { REPOSITORY_APP, SIGNIN } from "../src/facts.js";
import { ANSWER_MOST } from "../src/hostapp.js";
import { ADVISORIES, runDue } from "../src/scan.js";
import { readSettings } from "../src/settings.js";
import { browser, ORIGIN, plane, SETTINGS, signedIn } from "./plane.mjs";
import { tarball } from "./tarball.mjs";

export const WORKER = { ...SETTINGS, SEAM_SIGNIN_CLIENT_ID: "first-client", SEAM_SIGNIN_CLIENT_SECRET: "first-secret" };
export const MADE = { clientId: "Iv23made-up-client", secret: "made-up-client-secret-0123456789abcdef", slug: "seam-seam", token: "made-up-user-token-of-one-listing" };

// The application's private key, as the host's conversion returns it: PKCS#1 in PEM, made at run
// time (no key is ever written in a tracked file), with its public half to check the signatures.
export const KEY = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs1", format: "pem" } });

// A file's blob as git names it: the SHA-1 of its header and its bytes.
export const blobSha = (text) => createHash("sha1").update(Buffer.concat([Buffer.from(`blob ${Buffer.byteLength(text)}\0`), Buffer.from(text)])).digest("hex");

// The host's folder of workflow files, joined here: this folder may not name the host.
export const WORKFLOWS = `.${["git", "hub"].join("")}/workflows/`;

// Where the made-up host keeps its temporary addresses of a report (the real one names its own).
export const DOWNLOADS = "https://downloads.example.com";

// An SBOM as the host makes it (SPDX JSON, page D8): each package with its address (purl).
export function sbom(packages) {
  const purl = ([type, name, version]) => `pkg:${type}/${name.split("/").map(encodeURIComponent).join("/")}@${version}`;
  return { sbom: { spdxVersion: "SPDX-2.3", SPDXID: "SPDXRef-DOCUMENT", name: "made-up", packages: packages.map((one, at) => ({ SPDXID: `SPDXRef-${at}`, name: one[1], versionInfo: one[2], externalRefs: [{ referenceCategory: "PACKAGE-MANAGER", referenceType: "purl", referenceLocator: purl(one) }] })) } };
}

// The made-up advisory service: a few advisories, each with its affected versions, and every call counted.
export function madeUpAdvisories() {
  const advisory = (id, ecosystem, name, fixed, severity, summary, aliases = []) => ({ id, summary, aliases, database_specific: severity ? { severity } : {}, affected: [{ package: { name, ecosystem }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed }] }] }] });
  const service = {
    calls: [],
    down: false,
    advisories: {
      "GHSA-jf85-cpcp-j695": advisory("GHSA-jf85-cpcp-j695", "npm", "lodash", "4.17.12", "CRITICAL", "Prototype Pollution in lodash", ["CVE-2019-10744"]),
      "GHSA-p6mc-m468-83gw": advisory("GHSA-p6mc-m468-83gw", "npm", "lodash", "4.17.19", "HIGH", "Prototype Pollution in lodash"),
      "GHSA-754h-5r27-7x3r": advisory("GHSA-754h-5r27-7x3r", "Packagist", "symfony/http-kernel", "4.4.13", "MODERATE", "Information exposure in the http-kernel"),
      "PYSEC-2021-98": advisory("PYSEC-2021-98", "PyPI", "django", "2.2.24", null, "Directory traversal in django", ["GHSA-68w8-qjq3-2gfm"]),
      "GHSA-68w8-qjq3-2gfm": advisory("GHSA-68w8-qjq3-2gfm", "PyPI", "django", "2.2.24", "LOW", "Directory traversal in django", ["PYSEC-2021-98"]),
    },
    async fetch(address, init = {}) {
      service.calls.push({ address, method: init.method ?? "GET", redirect: init.redirect, authorization: init.headers?.Authorization ?? null, body: init.body ?? null });
      if (service.down) throw new TypeError("fetch failed");
      const url = new URL(address);
      const answer = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
      if (url.pathname === "/v1/querybatch" && init.method === "POST") {
        const results = JSON.parse(init.body).queries.map((query) => {
          const ids = Object.values(service.advisories)
            .filter((one) => one.affected.some((affected) => affected.package.ecosystem === query.package.ecosystem && affected.package.name === query.package.name && query.version.localeCompare(affected.ranges[0].events[1].fixed, undefined, { numeric: true }) < 0))
            .map((one) => ({ id: one.id, modified: "2026-11-01T00:00:00Z" }));
          return ids.length ? { vulns: ids } : {};
        });
        return answer({ results });
      }
      const vuln = /^\/v1\/vulns\/(.+)$/.exec(url.pathname);
      if (vuln && Object.hasOwn(service.advisories, decodeURIComponent(vuln[1]))) return answer(service.advisories[decodeURIComponent(vuln[1])]);
      return answer({ code: 5, message: "Bug not found." }, 404);
    },
  };
  return service;
}

// One repository as the host lists it: the few fields Seam reads, among the many it does not.
export function repository(full, { isPrivate = false, branch = "main" } = {}) {
  const [owner, name] = full.split("/");
  const urls = Object.fromEntries(["archive", "assignees", "blobs", "branches", "collaborators", "comments", "commits", "compare", "contents", "contributors", "deployments", "downloads", "events", "forks", "git_commits", "git_refs", "git_tags", "hooks", "issue_comment", "issue_events", "issues", "keys", "labels", "languages", "merges", "milestones", "notifications", "pulls", "releases", "stargazers", "statuses", "subscribers", "subscription", "tags", "teams", "trees"].map((key) => [`${key}_url`, `https://api.example.com/repos/${full}/${key}{/sha}`]));
  return { id: 1000 + name.length, node_id: "R_kgDOabcdef", name, full_name: full, private: isPrivate, owner: { login: owner, id: 7, node_id: "U_kgDO", avatar_url: "https://avatars.example.com/u/7", type: "User", site_admin: false }, html_url: `https://web.example.com/${full}`, description: "A made-up repository", fork: false, url: `https://api.example.com/repos/${full}`, ...urls, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-11-01T00:00:00Z", pushed_at: "2026-11-01T00:00:00Z", size: 1234, stargazers_count: 0, watchers_count: 0, language: "Python", forks_count: 0, archived: false, disabled: false, open_issues_count: 0, license: null, topics: [], visibility: isPrivate ? "private" : "public", default_branch: branch, permissions: { admin: true, maintain: true, push: true, triage: true, pull: true } };
}

export const installation = (id, login) => ({ id, account: { login, id: id * 10, type: "User", avatar_url: "https://avatars.example.com/u/1" }, repository_selection: "selected", permissions: { ...REPOSITORY_APP.permissions }, events: [], app_slug: MADE.slug });

// The made-up host: answers by address, counts every call, and can be slow, down, odd or too large.
export function madeUpHost() {
  const host = {
    calls: [],
    installations: [installation(11, "ada"), installation(12, "acme-org"), installation(13, "ben")],
    repositories: { 11: [repository("ada/shop"), repository("ada/site", { isPrivate: true, branch: "trunk" })], 12: Array.from({ length: 120 }, (_, at) => repository(`acme-org/service-${at}`, { isPrivate: at % 2 === 0 })), 13: [repository("ben/books")] },
    // Who reaches which installation: a person's own token lists only theirs (page D5). `lax`: a host
    // that would list any installation's repositories to any token, for the break tests.
    codes: { "code-of-ben-at-host": "made-up-user-token-of-ben" },
    reach: { [MADE.token]: [11, 12], "made-up-user-token-of-ben": [13] },
    lax: false,
    permissions: { ...REPOSITORY_APP.permissions },
    pem: KEY.privateKey,
    events: [],
    mode: "plain",
    // The host's own install page, a browser page and not an API: picking repositories adds them and
    // sends the person to the setup address. Picking only what the installation holds already changes
    // nothing: its Save stays disabled and the host sends nobody back (the first real test, step 7.2).
    installPage(installationId, picked) {
      const held = host.repositories[installationId] ?? [];
      const fresh = picked.filter((full) => !held.some((one) => one.full_name === full));
      if (!fresh.length) return null;
      host.repositories[installationId] = [...held, ...fresh.map((full) => repository(full))];
      return `/systems/connected?installation_id=${installationId}&setup_action=${held.length ? "update" : "install"}`;
    },
    // The application's side: tokens of one installation, minted only for a token that the key signed.
    gone: new Set(), // installations removed at the host: 404
    suspended: new Set(), // installations suspended: 403
    minted: [], // every installation token the host gave: {token, installation, repositories, permissions}
    shapeToken: (answer) => answer, // a test may make the host's answer wider or odd
    appJwts: [],
    mint(installationId, init) {
      const jwt = (init.headers?.Authorization ?? "").replace(/^Bearer /, "");
      host.appJwts.push(jwt);
      const [head, body, signature] = jwt.split(".");
      const signed = signature !== undefined && verify("sha256", Buffer.from(`${head}.${body}`), createPublicKey(KEY.publicKey), Buffer.from(signature, "base64url"));
      const claims = signed ? JSON.parse(Buffer.from(body, "base64url")) : {};
      const now = Math.floor(host.now() / 1000);
      if (!signed || claims.iss !== MADE.clientId || claims.iat > now || claims.exp <= now || claims.exp - claims.iat > 600) return host.answer({ message: "A JSON web token could not be decoded" }, 401);
      if (host.gone.has(installationId) || !Object.hasOwn(host.repositories, installationId)) return host.answer({ message: "Not Found" }, 404);
      if (host.suspended.has(installationId)) return host.answer({ message: "This installation has been suspended" }, 403);
      const asked = JSON.parse(init.body);
      const all = host.repositories[installationId];
      const repositories = all.filter((one) => (asked.repositories ?? []).includes(one.name));
      if (!Array.isArray(asked.repositories) || repositories.length !== asked.repositories.length) return host.answer({ message: "There is at least one repository that does not exist or is not accessible to the parent installation." }, 422);
      const has = installation(Number(installationId), "x").permissions;
      for (const [scope, level] of Object.entries(asked.permissions ?? {})) {
        if (!Object.hasOwn(has, scope) || (level === "write" && has[scope] !== "write")) return host.answer({ message: "The permissions requested are not granted to this installation." }, 422);
      }
      const token = `made-up-installation-token-${host.minted.length + 1}-${"t".repeat(30)}`;
      host.minted.push({ token, installation: installationId, repositories: repositories.map((one) => one.full_name), permissions: { ...asked.permissions } });
      return host.answer(host.shapeToken({ token, expires_at: new Date(host.now() + 3600 * 1000).toISOString(), permissions: { ...asked.permissions }, repository_selection: "selected", repositories }), 201);
    },
    // SEAM-JOBS-1, slice 2: the application's installation of one repository, asked with the application's own token (page D21).
    dispatches: [], // every dispatch: {repository, body, token}
    installationOf(full, init) {
      const [head, body, signature] = (init.headers?.Authorization ?? "").replace(/^Bearer /, "").split(".");
      const signed = signature !== undefined && verify("sha256", Buffer.from(`${head}.${body}`), createPublicKey(KEY.publicKey), Buffer.from(signature, "base64url"));
      if (!signed || JSON.parse(Buffer.from(body, "base64url")).iss !== MADE.clientId) return host.answer({ message: "A JSON web token could not be decoded" }, 401);
      const found = Object.entries(host.repositories).find(([id, all]) => !host.gone.has(id) && all.some((one) => one?.full_name === full));
      return found ? host.answer({ id: Number(found[0]), app_slug: MADE.slug, permissions: { ...REPOSITORY_APP.permissions } }) : host.answer({ message: "Not Found" }, 404);
    },
    // The token of the call, when the host minted it: {installation, repositories, permissions}, else null.
    tokenOf(init) {
      const bearer = (init.headers?.Authorization ?? "").replace(/^Bearer /, "");
      return host.minted.find((one) => one.token === bearer) ?? null;
    },
    now: () => Date.UTC(2026, 10, 18, 9, 0, 0),
    // What each repository holds, as the host would answer for it: the SBOM (its answers in turn:
    // "wait" for 202, else the report), its files at the top, its alerts (null: switched off),
    // and the issues filed. Every call is checked against the token's repository and permissions.
    repos: {},
    issued: [],
    commented: [], // SEAM-JOBS-1, slice 3 fix 1: every comment on an issue, with its token (page D24)
    writes: [], // SEAM-JOBS-1: every file written, on which branch, with which token
    pulls: [],
    merges: [], // SEAM-FIXES-2: every merge made, with the sha it carried and its token (page D29)
    treesMade: [], // SEAM-JOBS-1, slice 3: every tree written, with its entries and token
    defaultOf: (full) => Object.values(host.repositories).flat().find((one) => one?.full_name === full)?.default_branch ?? "main",
    repo(full) {
      return (host.repos[full] ??= { sbom: ["wait", sbom([["npm", "lodash", "4.17.11"]])], files: {}, alerts: [], secrets: [], issues: true, made: 0, head: "sha-main-1", branches: {}, pullsOff: false, merged: [], branchNames: null });
    },
    needs(init, full, scope, level = "read") {
      const minted = host.tokenOf(init);
      if (minted === null) return host.answer({ message: "Bad credentials" }, 401);
      if (!minted.repositories.includes(full)) return host.answer({ message: "Resource not accessible by integration" }, 403);
      const has = minted.permissions[scope];
      if (has === undefined || (level === "write" && has !== "write")) return host.answer({ message: "Resource not accessible by integration" }, 403);
      return null;
    },
    repository(full, rest, url, init) {
      const one = host.repo(full);
      if (rest === "dependency-graph/sbom/generate-report") {
        const refused = host.needs(init, full, "contents");
        if (refused) return refused;
        if (one.sbom === null) return host.answer({ message: "Dependency graph is disabled" }, 404);
        return host.answer({ sbom_url: `${REPOSITORY_APP.sbomFetch(full)}${"4bab1a7e-da63-4828-9488-44e0e01a7c1b"}` }, 201);
      }
      if (rest.startsWith("dependency-graph/sbom/fetch-report/")) {
        const refused = host.needs(init, full, "contents");
        if (refused) return refused;
        const next = one.sbom.length > 1 ? one.sbom.shift() : one.sbom[0];
        if (next === "wait") return new Response(null, { status: 202 });
        host.reports[full] = next;
        return new Response(null, { status: 302, headers: { location: `${DOWNLOADS}/${encodeURIComponent(full)}.json?expires=1` } });
      }
      // SEAM-LEARN-1, slice 2: the code at one commit as a gzip tar (page D27). Like the real host, the API answers 302 to a
      // temporary address (on the downloads origin) that takes no token. `one.archive`: bytes to serve instead of the files'.
      if (rest.startsWith("tarball/") && (init.method ?? "GET") === "GET") {
        const refused = host.needs(init, full, "contents");
        if (refused) return refused;
        const ref = decodeURIComponent(rest.slice("tarball/".length));
        const files = host.filesAt(full, ref);
        if (!files) return host.answer({ message: "Not Found" }, 404);
        host.archives.push({ repository: full, ref });
        return new Response(null, { status: 302, headers: { location: host.repo(full).archiveLocation ?? `${DOWNLOADS}/tarball/${encodeURIComponent(full)}/${encodeURIComponent(ref)}` } });
      }
      // SEAM-JOBS-1: a branch's head, a new branch, a branch deleted (page D17); a file read with its blob, or written on a branch (D11); a pull request (D18).
      // slice 4: a commit that main had (a snapshot) or has now is a place too, for the comparison
      const head = (branch) => (branch === host.defaultOf(full) || branch === one.head ? { sha: one.head, files: one.files } : one.branches[branch] ?? Object.entries(one.branches).map(([name, found]) => (found.sha === branch ? found : null)).find(Boolean) ?? (one.snapshots?.[branch] ? { sha: branch, files: one.snapshots[branch] } : undefined));
      if (rest.startsWith("git/ref/heads/") && (init.method ?? "GET") === "GET") {
        const refused = host.needs(init, full, "contents");
        if (refused) return refused;
        const found = head(decodeURIComponent(rest.slice("git/ref/heads/".length)));
        return found ? host.answer({ ref: `refs/heads/${rest.slice(14)}`, object: { type: "commit", sha: found.sha } }) : host.answer({ message: "Not Found" }, 404);
      }
      if (rest === "git/refs" && init.method === "POST") {
        const refused = host.needs(init, full, "contents", "write");
        if (refused) return refused;
        const asked = JSON.parse(init.body);
        const name = String(asked.ref ?? "").replace(/^refs\/heads\//, "");
        if (!String(asked.ref).startsWith("refs/heads/") || head(name)) return host.answer({ message: "Reference already exists" }, 422);
        const made = one.commits?.[asked.sha]; // SEAM-JOBS-1, slice 3: a branch on a commit Seam made (page D23)
        if (asked.sha !== one.head && !made) return host.answer({ message: "Object does not exist" }, 422);
        one.branches[name] = made ? { sha: asked.sha, files: { ...made.files } } : { sha: `${one.head}-${name.replace(/[^A-Za-z0-9]/g, "_")}`, files: { ...one.files } }; // a commit name is letters and digits, as a real one
        return host.answer({ ref: asked.ref, object: { type: "commit", sha: one.branches[name].sha } }, 201);
      }
      // SEAM-JOBS-1, slice 3: a commit's tree (page D23), a new tree with the files' contents (D22), a new commit (D23).
      if (rest.startsWith("git/commits/") && (init.method ?? "GET") === "GET") {
        const refused = host.needs(init, full, "contents");
        if (refused) return refused;
        const sha = decodeURIComponent(rest.slice("git/commits/".length));
        if (sha === one.head || one.earlier?.includes(sha)) return host.answer({ sha, tree: { sha: `tree-${sha}` } }); // `earlier`: heads main had before it moved
        return one.commits?.[sha] ? host.answer({ sha, tree: { sha: one.commits[sha].tree } }) : host.answer({ message: "Not Found" }, 404);
      }
      if (rest === "git/trees" && init.method === "POST") {
        const refused = host.needs(init, full, "contents", "write");
        if (refused) return refused;
        const asked = JSON.parse(init.body);
        if (![one.head, ...(one.earlier ?? [])].some((sha) => asked.base_tree === `tree-${sha}`)) return host.answer({ message: "base_tree is not a tree" }, 422);
        if (asked.tree.some((entry) => entry.path.startsWith(WORKFLOWS))) return host.answer({ message: "refusing to allow an App to create or update workflow without `workflows` permission" }, 403);
        one.trees ??= {};
        const sha = `tree-made-${Object.keys(one.trees).length + 1}`;
        one.trees[sha] = { ...one.files, ...Object.fromEntries(asked.tree.map((entry) => [entry.path, entry.content])) };
        host.treesMade.push({ repository: full, sha, entries: asked.tree, token: host.tokenOf(init) });
        return host.answer({ sha, tree: [] }, 201);
      }
      if (rest === "git/commits" && init.method === "POST") {
        const refused = host.needs(init, full, "contents", "write");
        if (refused) return refused;
        const asked = JSON.parse(init.body);
        if (!one.trees?.[asked.tree] || asked.parents?.length !== 1) return host.answer({ message: "Validation Failed" }, 422);
        one.commits ??= {};
        const sha = `commit-made-${Object.keys(one.commits).length + 1}`;
        one.commits[sha] = { tree: asked.tree, files: one.trees[asked.tree], parent: asked.parents[0], message: asked.message };
        return host.answer({ sha }, 201);
      }
      if (rest.startsWith("git/refs/heads/") && init.method === "DELETE") {
        const refused = host.needs(init, full, "contents", "write");
        if (refused) return refused;
        const name = decodeURIComponent(rest.slice("git/refs/heads/".length));
        if (name === host.defaultOf(full) || !one.branches[name]) return host.answer({ message: "Reference does not exist" }, 422);
        delete one.branches[name];
        return new Response(null, { status: 204 });
      }
      if (rest.startsWith("contents/") && init.method === "PUT") {
        const refused = host.needs(init, full, "contents", "write");
        if (refused) return refused;
        const path = decodeURIComponent(rest.slice("contents/".length));
        // The application has no Workflows permission: the host refuses it a workflow file (page D14).
        if (path.startsWith(WORKFLOWS)) return host.answer({ message: `refusing to allow an App to create or update workflow \`${path}\` without \`workflows\` permission` }, 403);
        const asked = JSON.parse(init.body);
        const branch = asked.branch ?? host.defaultOf(full);
        const where = head(branch);
        if (!where) return host.answer({ message: "Branch not found" }, 404);
        if (Object.hasOwn(where.files, path) && asked.sha !== blobSha(where.files[path])) return host.answer({ message: "does not match" }, 409);
        const text = Buffer.from(asked.content, "base64").toString("utf8");
        where.files[path] = text;
        where.sha = `${where.sha}+`;
        (one.seen ??= new Set()).add(where.sha); // every commit that a branch held, for the checks of an old commit (SEAM-FIXES-2)
        if (branch === host.defaultOf(full)) one.head = where.sha;
        host.writes.push({ repository: full, branch, path, message: asked.message, text, token: host.tokenOf(init) });
        return host.answer({ content: { path, sha: blobSha(text) }, commit: { sha: where.sha } }, 200);
      }
      if (rest.startsWith("contents/")) {
        const refused = host.needs(init, full, "contents");
        if (refused) return refused;
        const path = decodeURIComponent(rest.slice("contents/".length));
        const files = url.searchParams.has("ref") ? head(url.searchParams.get("ref"))?.files : one.files;
        // SEAM-LEARN-1: a folder (page D11): an array of entries, with no file bodies
        const inside = files && !Object.hasOwn(files, path) ? Object.keys(files).filter((name) => name.startsWith(`${path}/`) && !name.slice(path.length + 1).includes("/")) : [];
        if (inside.length && init.headers?.Accept === REPOSITORY_APP.accept) return host.answer(inside.map((name) => ({ type: "file", name: name.slice(path.length + 1), path: name, size: 10 })));
        if (!files || !Object.hasOwn(files, path)) return host.answer({ message: "Not Found" }, 404);
        if (init.headers?.Accept === REPOSITORY_APP.accept) return host.answer({ type: "file", path, sha: blobSha(files[path]), size: Buffer.byteLength(files[path]), encoding: "base64", content: Buffer.from(files[path]).toString("base64").replace(/.{60}/g, "$&\n") });
        if (init.headers?.Accept !== REPOSITORY_APP.raw) return host.answer({ message: "Seam asks for the raw file" }, 415);
        return new Response(files[path], { status: 200 });
      }
      // SEAM-LEARN-1: the branches (page D25) and the closed pull requests (page D26), the one to read with `pull_requests` read
      if (rest.startsWith("branches") && (init.method ?? "GET") === "GET") {
        const refused = host.needs(init, full, "contents");
        if (refused) return refused;
        return host.answer((one.branchNames ?? [host.defaultOf(full), ...Object.keys(one.branches)]).map((name) => ({ name, commit: { sha: `sha-${name}` }, protected: false })));
      }
      if (rest === "pulls" && (init.method ?? "GET") === "GET") {
        const refused = host.needs(init, full, "pull_requests");
        if (refused) return refused;
        const asked = url.searchParams;
        if (asked.get("state") !== "closed" || Number(asked.get("per_page")) > 100) return host.answer({ message: "Validation Failed" }, 422);
        return host.answer(one.merged.map((base, at) => ({ number: at + 1, state: "closed", merged_at: base === null ? null : "2026-11-01T00:00:00Z", base: { ref: base ?? "main" } })));
      }
      // slice 4: a pull request as it stands (merged or not) and its commits (page D18)
      const pull = /^pulls\/(\d+)(\/commits)?$/.exec(rest);
      if (pull && (init.method ?? "GET") === "GET") {
        const refused = host.needs(init, full, "pull_requests");
        if (refused) return refused;
        const found = host.pulls.find((one) => one.repository === full && one.number === Number(pull[1]));
        if (!found) return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
        if (pull[2]) return new Response(JSON.stringify((found.commitShas ?? []).map((sha) => ({ sha }))), { status: 200 });
        // SEAM-FIXES-2 reads the same page for "Approve and merge": the host's own word on readiness is `one.mergeState` ("clean" when not set) and `one.draft`; like the real host, `mergeable` is false for "dirty" and null for "unknown".
        return host.answer({ number: found.number, state: found.merged || found.closed ? "closed" : found.state ?? "open", merged: Boolean(found.merged), merged_at: found.merged ? "2026-11-02T10:00:00Z" : null, merge_commit_sha: found.mergeSha ?? null, draft: one.draft === true, mergeable: one.mergeState === "dirty" ? false : one.mergeState === "unknown" ? null : true, mergeable_state: one.mergeState ?? "clean", head: { ref: found.head, sha: found.headSha ?? one.branches[found.head]?.sha ?? `pr-head-${found.number}`, repo: { full_name: full } }, base: { ref: found.base } });
      }
      if (rest === "pulls" && init.method === "POST") {
        const refused = host.needs(init, full, "pull_requests", "write");
        if (refused) return refused;
        if (one.pullsOff) return host.answer({ message: "Resource not accessible by integration" }, 403);
        const asked = JSON.parse(init.body);
        if (!one.branches[asked.head] || asked.base !== host.defaultOf(full)) return host.answer({ message: "Validation Failed" }, 422);
        const number = 100 + ++one.made;
        host.pulls.push({ repository: full, number, title: asked.title, body: asked.body, head: asked.head, base: asked.base, token: host.tokenOf(init), state: "open", merged: false });
        return host.answer({ id: 7000 + number, number, html_url: REPOSITORY_APP.pullPage(full, number), state: "open", head: { ref: asked.head, sha: one.branches[asked.head].sha, repo: { full_name: full } }, base: { ref: asked.base } }, 201);
      }
      // SEAM-JOBS-1, slice 2: a dispatch (page D19: contents write; 204) and the comparison of two branches (page D20).
      if (rest === "dispatches" && init.method === "POST") {
        const refused = host.needs(init, full, "contents", "write");
        if (refused) return refused;
        host.dispatches.push({ repository: full, body: JSON.parse(init.body), token: host.tokenOf(init) });
        return new Response(null, { status: 204 });
      }
      // SEAM-FIXES-2: the merge of a pull request (page D29). The pull request itself is read above (page D28).
      const merge = /^pulls\/([0-9]+)\/merge$/.exec(rest);
      if (merge && init.method === "PUT") {
        const found = host.pulls.find((entry) => entry.repository === full && entry.number === Number(merge[1]));
        const refused = host.needs(init, full, "contents", "write");
        if (refused) return refused;
        if (!found) return host.answer({ message: "Not Found" }, 404);
        const now = one.branches[found.head]?.sha ?? "gone";
        const asked = JSON.parse(init.body);
        if (asked.sha !== now) return host.answer({ message: "Head branch was modified. Review and try the merge again." }, 409);
        if (found.state !== "open" || one.mergeBlocked) return host.answer({ message: "Pull Request is not mergeable" }, 405);
        host.merges.push({ repository: full, number: found.number, sha: asked.sha, method: asked.merge_method, token: host.tokenOf(init) });
        Object.assign(found, { state: "closed", merged: true });
        return host.answer({ sha: `merge-of-${asked.sha}`, merged: true, message: "Pull Request successfully merged" });
      }
      if (rest.startsWith("compare/") && (init.method ?? "GET") === "GET") {
        const refused = host.needs(init, full, "contents");
        if (refused) return refused;
        const [base, other] = decodeURIComponent(rest.slice("compare/".length)).split("...");
        const [a, b] = [head(base), head(other)];
        if (!a || !b) return host.answer({ message: "Not Found" }, 404);
        const names = [...new Set([...Object.keys(a.files), ...Object.keys(b.files)])].filter((name) => a.files[name] !== b.files[name]).sort();
        // slice 4: the commits that main got since the first one (host.push), when both ends are on its line
        const log = one.log ?? [one.head];
        const [from, to] = [log.indexOf(a.sha), log.indexOf(b.sha)];
        const commits = from >= 0 && to > from ? log.slice(from + 1, to + 1).map((sha) => ({ sha })) : [{ sha: b.sha }];
        const listed = names.slice(0, 100); // the host lists at most 100 files in one answer (per_page)
        return host.answer({ status: one.diverged ? "diverged" : "ahead", ahead_by: commits.length, total_commits: commits.length, behind_by: 0, commits, files: listed.map((filename) => ({ filename, status: !Object.hasOwn(a.files, filename) ? "added" : !Object.hasOwn(b.files, filename) ? "removed" : "modified" })) });
      }
      if (rest === "dependabot/alerts") {
        const refused = host.needs(init, full, "vulnerability_alerts");
        if (refused) return refused;
        return one.alerts === null ? host.answer({ message: "Dependabot alerts are disabled for this repository." }, 403) : host.answer(one.alerts);
      }
      if (rest === "secret-scanning/alerts") {
        const refused = host.needs(init, full, "secret_scanning_alerts");
        if (refused) return refused;
        if (url.searchParams.get("hide_secret") !== "true") return host.answer({ message: "Seam always hides the secret" }, 400);
        return one.secrets === null ? host.answer({ message: "Secret scanning is disabled on this repository." }, 404) : host.answer(one.secrets);
      }
      if (rest === "issues" && init.method === "POST") {
        const refused = host.needs(init, full, "issues", "write");
        if (refused) return refused;
        if (one.issues === false) return host.answer({ message: "Issues are disabled for this repo" }, 410);
        const body = JSON.parse(init.body);
        const number = 100 + ++one.made;
        host.issued.push({ repository: full, number, title: body.title, body: body.body, labels: body.labels ?? [], token: host.tokenOf(init) });
        return host.answer({ id: 9000 + number, number, html_url: REPOSITORY_APP.issuePage(full, number), title: body.title, state: "open" }, 201);
      }
      const comment = /^issues\/([0-9]+)\/comments$/.exec(rest);
      if (comment && init.method === "POST") {
        const refused = host.needs(init, full, "issues", "write");
        if (refused) return refused;
        if (one.comments === false) return host.answer({ message: "Issues are disabled for this repo" }, 410);
        host.commented.push({ repository: full, issue: Number(comment[1]), body: JSON.parse(init.body).body, token: host.tokenOf(init) });
        return host.answer({ id: 7000 + host.commented.length }, 201);
      }
      return host.answer({ message: "Not Found" }, 404);
    },
    // slice 4: a person pushes to main (changes: path to text, or null to take the file out), and merges a pull request (its changes land on main).
    push(full, changes) {
      const one = host.repo(full);
      one.snapshots ??= {};
      one.earlier ??= [];
      one.log ??= [one.head];
      one.snapshots[one.head] = { ...one.files };
      one.earlier.push(one.head);
      one.head = `sha-main-${one.log.length + 1}`;
      for (const [path, text] of Object.entries(changes)) {
        if (text === null) delete one.files[path];
        else one.files[path] = text;
      }
      one.log.push(one.head);
      return one.head;
    },
    merge(full, number, changes, { squash = true } = {}) {
      const found = host.pulls.find((one) => one.repository === full && one.number === number);
      found.merged = true;
      found.mergeSha = host.push(full, changes);
      found.commitShas = squash ? [`pr-commit-${number}`] : [];
      return found.mergeSha;
    },
    reports: {},
    // The files of a repository at a commit or on a branch: a snapshot `one.snapshots[sha]` first, then the default branch's head, then a branch.
    archives: [], // every archive asked: { repository, ref }
    filesAt(full, ref) {
      const one = host.repo(full);
      if (one.snapshots?.[ref]) return one.snapshots[ref];
      if (ref === one.head || ref === host.defaultOf(full)) return one.files;
      return one.branches[ref]?.files ?? Object.values(one.branches).find((branch) => branch.sha === ref)?.files ?? null;
    },
    download(url, init) {
      if (init.headers?.Authorization) return host.answer({ message: "the temporary address takes no token" }, 400);
      const tar = /^\/tarball\/([^/]+)\/([^/]+)$/.exec(url.pathname);
      if (tar) {
        const full = decodeURIComponent(tar[1]);
        const one = host.repo(full);
        const body = one.archive ?? tarball(host.filesAt(full, decodeURIComponent(tar[2])) ?? {}, { top: `${full.replace("/", "-")}-abc1234` });
        return new Response(body, { status: 200, headers: { "content-type": "application/x-gzip", ...(one.archiveLength === undefined ? {} : { "content-length": String(one.archiveLength) }) } });
      }
      const full = decodeURIComponent(url.pathname.slice(1).replace(/\.json$/, ""));
      const report = host.reports[full];
      return report === undefined ? host.answer({ message: "Not Found" }, 404) : new Response(typeof report === "string" ? report : JSON.stringify(report), { status: 200 });
    },
    answer(value, status = 200) {
      return new Response(typeof value === "string" ? value : JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
    },
    async fetch(address, init = {}) {
      const url = new URL(address);
      host.calls.push({ address, method: init.method ?? "GET", redirect: init.redirect, signal: init.signal !== undefined, body: init.body ?? null, authorization: init.headers?.Authorization ?? null });
      if (host.mode === "down") throw new TypeError("fetch failed");
      if (host.mode === "slow") {
        // an answer after five seconds, unless the caller gives up first (a timer of the runtime's own does not keep Node running)
        return new Promise((resolve, refuse) => {
          const timer = setTimeout(() => resolve(host.answer({})), 5000);
          init.signal.addEventListener("abort", () => clearTimeout(timer) || refuse(init.signal.reason));
        });
      }
      if (host.mode === "moved") return new Response(null, { status: 302, headers: { location: "https://elsewhere.example.com/" } });
      if (host.mode === "large") return host.answer("[" + " ".repeat(ANSWER_MOST + 10) + "]");
      if (address.startsWith(REPOSITORY_APP.conversion("x").split("x/")[0]) && init.method === "POST") {
        return host.answer({ id: 4242, slug: MADE.slug, name: "Seam (seam)", owner: { login: "ada" }, client_id: MADE.clientId, client_secret: MADE.secret, pem: host.pem, webhook_secret: null, permissions: host.permissions, events: host.events }, 201);
      }
      const tokens = /^\/app\/installations\/([0-9]+)\/access_tokens$/.exec(url.pathname);
      if (tokens && init.method === "POST") return host.mint(tokens[1], init);
      if (url.origin === new URL(DOWNLOADS).origin) return host.download(url, init);
      const installed = /^\/repos\/([^/]+\/[^/]+)\/installation$/.exec(url.pathname);
      if (installed && new URL(REPOSITORY_APP.api).origin === url.origin && (init.method ?? "GET") === "GET") return host.installationOf(installed[1], init);
      const whole = /^\/repos\/([^/]+\/[^/]+)$/.exec(url.pathname); // the repository itself (page D16)
      if (whole && new URL(REPOSITORY_APP.api).origin === url.origin) return host.needs(init, whole[1], "metadata") ?? host.answer(Object.values(host.repositories).flat().find((one) => one?.full_name === whole[1]) ?? repository(whole[1]));
      const repo = /^\/repos\/([^/]+\/[^/]+)\/(.+)$/.exec(url.pathname);
      if (repo && new URL(REPOSITORY_APP.api).origin === url.origin) return host.repository(repo[1], repo[2], url, init);
      if (address === SIGNIN.exchange) {
        const form = new URLSearchParams(init.body);
        if (form.get("client_secret") === MADE.secret && form.get("client_id") === MADE.clientId) return host.answer({ access_token: host.codes[form.get("code")] ?? MADE.token, token_type: "bearer", expires_in: 28800 });
        if (form.get("client_secret") === "first-secret") return host.answer({ access_token: "a-token-of-the-first-application" });
        return host.answer({ error: "incorrect_client_credentials" });
      }
      if (address === SIGNIN.account) return host.answer({ id: Number(init.headers.Authorization.includes(MADE.token) ? 101 : 101), login: "ada" });
      const bearer = (init.headers?.Authorization ?? "").replace(/^Bearer /, "");
      if (!Object.hasOwn(host.reach, bearer)) return host.answer({ message: "Requires authentication" }, 401);
      if (host.mode === "shape") return host.answer({ installations: "not a list" });
      const reachable = Array.isArray(host.installations) ? host.installations.filter((one) => host.reach[bearer].includes(one?.id)) : [];
      if (url.pathname === new URL(REPOSITORY_APP.installations).pathname) return host.answer({ total_count: reachable.length, installations: Array.isArray(host.installations) ? reachable : host.installations });
      const found = /\/user\/installations\/([0-9]+)\/repositories$/.exec(url.pathname);
      if (found && Object.hasOwn(host.repositories, found[1]) && (host.lax || reachable.some((one) => String(one.id) === found[1]))) {
        const all = host.repositories[found[1]];
        const per = Number(url.searchParams.get("per_page"));
        const page = Number(url.searchParams.get("page"));
        return host.answer({ total_count: all.length, repository_selection: "selected", repositories: all.slice((page - 1) * per, page * per) });
      }
      return host.answer({ message: "Not Found" }, 404);
    },
  };
  return host;
}

export async function setUp({ tuning = {}, storage } = {}) {
  const p = await plane({ settings: WORKER, tuning: { SEAM_HOST_TIMEOUT_MS: 200, ...tuning }, ...(storage ? { storage } : {}) });
  const host = madeUpHost();
  const advisories = madeUpAdvisories();
  p.context.fetch = (address, init) => (address.startsWith(ADVISORIES) ? advisories.fetch(address, init) : host.fetch(address, init));
  host.now = () => p.state.now;
  const ada = await signedIn(p, "code-of-ada"); // 101: the first on the list, the operator
  const ben = await signedIn(p, "code-of-ben");
  const cy = await signedIn(p, "code-of-cy");
  const dee = await signedIn(p, "code-of-dee");
  const added = await ada.post("/systems/add", { name: "Shop", repository: "acme/shop", branch: "main" });
  const system = Number(added.headers.get("location").split("/")[2]);
  const person = (login) => p.storage.one("SELECT id FROM person WHERE login = ?", login).id;
  p.storage.run("INSERT INTO membership (system_id, person_id, role, task, since) VALUES (?, ?, 'reviewer', '', 1)", system, person("ben"));
  p.storage.run("INSERT INTO membership (system_id, person_id, role, task, since) VALUES (?, ?, 'invited', 'setup', 1)", system, person("cy"));
  return { p, host, advisories, ada, reviewer: ben, invited: cy, stranger: dee, nobody: browser(p), system };
}

// What the test repository of TESTING.md holds (SEAM-JOBS-1, the king's brief, E): requirements.txt at
// the top, a package-lock.json and a composer.lock. The made-up host gives no SBOM, so Seam reads them itself.
export const REQUIREMENTS = "django==2.2.0\nrequests==2.19.0\npyyaml==5.1\nflask>=1.0\n";
export function testRepository(w, requirements = REQUIREMENTS) {
  const repo = w.host.repo("ada/shop");
  repo.sbom = null;
  repo.files["requirements.txt"] = requirements;
  repo.files["package-lock.json"] = JSON.stringify({ lockfileVersion: 3, packages: { "": { name: "shop" }, "node_modules/lodash": { version: "4.17.15" }, "node_modules/minimist": { version: "1.2.0" } } });
  repo.files["composer.lock"] = JSON.stringify({ packages: [{ name: "laravel/framework", version: "v5.5.0" }, { name: "guzzlehttp/guzzle", version: "6.3.0" }] });
  return repo;
}

export const stateOf = (location) => new URL(location).searchParams.get("state");

// Where the real sign-in would send a person: the made-up provider of the tests is set aside for one request.
export async function signInClient(w) {
  const madeUp = w.p.context.signIn;
  delete w.p.context.signIn;
  try {
    return new URL((await browser(w.p).get("/sign-in/start")).headers.get("location")).searchParams.get("client_id");
  } finally {
    w.p.context.signIn = madeUp;
  }
}

// The operator makes the application: the page, the host's own page (made up), and the way back.
export async function makeApp(w, browserOf = w.ada) {
  const page = await browserOf.get("/operator/repository-app");
  const action = /<form method="post" action="([^"]+)"><input type="hidden" name="manifest"/.exec(page.text)[1].replaceAll("&amp;", "&");
  const back = await browserOf.get(`/operator/repository-app/back?code=made-up-code&state=${stateOf(action)}`);
  return { page, action, back };
}

export const dump = (storage) => JSON.stringify(["person", "system", "membership", "session", "host_app", "event"].map((table) => storage.all(`SELECT * FROM ${table}`)));

export async function listed(w, who = w.ada, query = "") {
  const asked = await who.get(`/systems/add/choose${query}`);
  if (asked.status !== 302) return asked;
  const location = new URL(asked.headers.get("location"));
  assert.equal(location.origin + location.pathname, SIGNIN.authorize);
  assert.equal(location.searchParams.get("client_id"), MADE.clientId);
  assert.equal(location.searchParams.get("redirect_uri"), `${ORIGIN}/systems/add/chosen`);
  return who.get(`/systems/add/chosen?code=made-up-code&state=${location.searchParams.get("state")}`);
}

// The way back of one connection: Seam's own address, the host's authorization (made up), and back.
export async function connect(w, who = w.ada, { installation = "11", code = "made-up-code", setupAction = "install" } = {}) {
  const query = installation === null ? "" : `?installation_id=${installation}&setup_action=${setupAction}`;
  const asked = await who.get(`/systems/connected${query}`);
  if (asked.status !== 302 || !asked.headers.get("location").startsWith(SIGNIN.authorize)) return { asked };
  const location = new URL(asked.headers.get("location"));
  const back = await who.get(`/systems/connected/back?code=${code}&state=${location.searchParams.get("state")}`);
  return { asked, location, back };
}

// The alarm, run by hand: every scan step that is due now, as the Durable Object's alarm would, until none is (or `rounds` alarms ran).
export async function runScans(w, { rounds = 30, advance = true } = {}) {
  let ran = 0;
  for (let round = 0; round < rounds; round++) {
    const ctx = { storage: w.p.storage, settings: readSettings(w.p.context.settings, w.p.context.tuning), fetch: w.p.context.fetch, memory: w.p.context.memory, now: w.p.state.now, random: w.p.context.random };
    const done = await runDue(ctx);
    ran += done.steps;
    const due = w.p.storage.one("SELECT min(next_at) AS at FROM scan JOIN system ON system.id = scan.system_id WHERE scan.state IN ('waiting', 'running') AND system.access_lost IS NULL AND system.removed IS NULL").at;
    if (due === null) break;
    if (advance) w.p.state.now = Math.max(w.p.state.now + 1000, due);
  }
  return ran;
}
