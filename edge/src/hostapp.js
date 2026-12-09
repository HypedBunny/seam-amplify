// The repository application (runner/githost/repositories.py): the one row that keeps it, and the
// calls to the Git host that it needs. Every call goes through the context's `fetch`, with a
// timeout, no redirect followed and a bounded answer; every text the host sends is data, checked
// for its shape and bounded before a page shows it (as text, through html.js), and none of it ever
// reaches a header. The words of a HostError are safe to show and to log: no code, token or secret.
//
// What is kept: the application's number, its address name (slug), its name, its owner's name, the
// client's id and the client's secret, sealed (secretbox.js), and since SEAM-APP the application's
// private key, wrapped into PKCS#8 and sealed (appauth.js). The webhook secret is never read.
// A person's authorization (the token of one listing) lives for one request and is dropped.

import { appProblems, parseBranch, parseRepository, REPOSITORY_APP, SIGNIN } from "./facts.js";
import { urlencode } from "./py.js";
import { open } from "./secretbox.js";

export class HostError extends Error {
  constructor(words, status = 0) {
    super(words);
    this.status = status;
  }
}

export const ANSWER_MOST = 1024 * 1024; // the most bytes of one answer of the host: a page of 100 repositories is about 600 KB
const AGENT = "seam-control-plane";
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;
const CODE = /^[A-Za-z0-9_-]{1,200}$/; // a code of the host's way back, before it is put in an address
const PRINTABLE = /^[\x21-\x7e]{1,1000}$/; // a token, a client's id or secret: one header's worth of plain letters

export const validCode = (code) => typeof code === "string" && CODE.test(code);

async function readBounded(reply, most) {
  if (reply.body === null) return new Uint8Array(0);
  const declared = Number(reply.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > most) {
    await reply.body.cancel().catch(() => {});
    throw new HostError("the host's answer was too large");
  }
  const reader = reply.body.getReader();
  const chunks = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > most) {
      await reader.cancel().catch(() => {});
      throw new HostError("the host's answer was too large");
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

// A call that got no answer, in plain words; `how` says for the log what happened (SEAM-FIX-1).
export function noAnswer(error, timeout) {
  const how = error?.name === "TimeoutError" ? `no answer within ${timeout} ms` : error?.name === "AbortError" ? "aborted" : "not reached";
  return Object.assign(new HostError(how === "not reached" ? "the host could not be reached" : "the host did not answer in time"), { how });
}

// One call to the host: its JSON object, or a HostError in plain words.
export async function askHost(fetcher, address, init, { timeout, most = ANSWER_MOST }) {
  let value;
  try {
    const reply = await fetcher(address, { ...init, redirect: "manual", signal: AbortSignal.timeout(timeout) });
    if (reply.status < 200 || reply.status >= 300) {
      await reply.body?.cancel().catch(() => {});
      throw new HostError(`the host refused (status ${reply.status})`, reply.status);
    }
    const bytes = await readBounded(reply, most);
    try {
      value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      throw new HostError("the host's answer was not what Seam reads");
    }
  } catch (error) {
    if (error instanceof HostError) throw error;
    throw noAnswer(error, timeout);
  }
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new HostError("the host's answer has another shape");
  return value;
}

// --- The row.

export const current = (storage) => storage.one("SELECT * FROM host_app WHERE id = 1");

// The application's client, with its secret opened: null when none is kept, `unreadable` when the
// secret does not open with this SEAM_SECRET_KEY (it was changed: the operator sets it up again).
export async function credentials(req) {
  const row = current(req.storage);
  if (row === null) return null;
  const secret = await open(req.memory, req.settings.secretKey, row.secret_box, row.client_id);
  return secret === null ? { row, unreadable: true } : { row, clientId: row.client_id, secret };
}

// The values the sign-in reads: the repository application's client once it is kept and opens, else the Worker's two.
export async function signInValues(req) {
  const found = await credentials(req);
  if (found === null || found.unreadable) return req.settings.values;
  return { ...req.settings.values, [SIGNIN.clientId]: found.clientId, [SIGNIN.clientSecret]: found.secret };
}

// --- Making it: the code of the manifest's way back, traded for what the host made.

export async function convert(fetcher, code, timeout) {
  if (!validCode(code)) throw new HostError("the host's way back carried no code that Seam takes");
  const made = await askHost(fetcher, REPOSITORY_APP.conversion(code), { method: "POST", headers: { Accept: REPOSITORY_APP.accept, "User-Agent": AGENT } }, { timeout, most: 64 * 1024 });
  const owner = made.owner?.login;
  const shaped =
    Number.isSafeInteger(made.id) &&
    made.id > 0 &&
    typeof made.slug === "string" &&
    SLUG.test(made.slug) &&
    typeof made.name === "string" &&
    made.name.length > 0 &&
    made.name.length <= 100 &&
    typeof owner === "string" &&
    LOGIN.test(owner) &&
    typeof made.client_id === "string" &&
    PRINTABLE.test(made.client_id) &&
    made.client_id.length <= 100 &&
    typeof made.client_secret === "string" &&
    PRINTABLE.test(made.client_secret) &&
    typeof made.pem === "string" &&
    made.pem.length <= 8192;
  if (!shaped) throw new HostError("the host's answer does not describe an application");
  if (appProblems({ permissions: made.permissions, events: made.events }).length) {
    throw new HostError("the application the host made asks for other permissions than Seam's six, so Seam kept nothing of it");
  }
  // The key (SEAM-APP): handed on to be sealed at once; never kept as it came, never shown, never logged.
  return { appId: String(made.id), slug: made.slug, name: made.name, owner, clientId: made.client_id, clientSecret: made.client_secret, pem: made.pem };
}

// --- Listing: a person's own authorization, for one request.

export async function exchange(fetcher, client, code, back, timeout) {
  if (!validCode(code)) throw new HostError("the host's way back carried no code that Seam takes");
  const form = urlencode([["client_id", client.clientId], ["client_secret", client.secret], ["code", code], ["redirect_uri", back]]);
  const answer = await askHost(fetcher, SIGNIN.exchange, { method: "POST", body: form, headers: { Accept: "application/json", "User-Agent": AGENT, "Content-Type": "application/x-www-form-urlencoded" } }, { timeout, most: 64 * 1024 });
  const token = answer.access_token;
  if (typeof token !== "string" || !PRINTABLE.test(token)) throw new HostError("the host did not accept the authorization");
  return token;
}

// The accounts where this person let Seam's application in (at most 100), as the host lists them
// for this person's own token: an installation the host does not list for this token is not theirs.
export async function installationsOf(fetcher, token, timeout) {
  const found = await askHost(fetcher, `${REPOSITORY_APP.installations}?per_page=100`, { method: "GET", headers: userHeaders(token) }, { timeout });
  if (!Array.isArray(found.installations)) throw new HostError("the host's answer has another shape");
  const installations = [];
  for (const one of found.installations.slice(0, 100)) {
    const id = one?.id;
    const login = one?.account?.login;
    if (!Number.isSafeInteger(id) || id <= 0 || typeof login !== "string" || !LOGIN.test(login)) continue;
    installations.push({ id: String(id), login });
  }
  return installations;
}

// SEAM-APP (2): the installations of a way back that Seam acts on. The one the host's setup address
// named, only when the host listed it for this person's own token (the address itself is never
// believed: page D6); with none named, the first few the host listed. An empty list is a refusal.
export const CONNECT_MOST = 3; // installations taken on one way back, each one call to the host
export function ownedInstallations(installations, wanted) {
  if (wanted !== null) return installations.filter((one) => one.id === wanted);
  return installations.slice(0, CONNECT_MOST);
}

// SEAM-APP: whose repository becomes whose system. The host lists, for a person's token, every
// repository of an installation that the person can so much as read (page D5), with the access
// they have to each under `permissions`. Seam shows a system's owner the host's own dependency and
// secret alerts and files issues for them, which on the host is an administrator's to see and do:
// so only a repository that this person administers becomes their system. Anything else is named
// and left alone.
export const administers = (one) => one.admin === true;

// F7: the operator's jobs repository (SEAM_JOBS_REPOSITORY) is Seam's own: it never becomes a system, whatever the application can see.
export const isJobsRepository = (settings, repository) => settings.jobsRepository !== "" && String(repository).toLowerCase() === settings.jobsRepository.toLowerCase();

// One page of the repositories of one installation, for this person's own token.
export async function repositoriesOf(fetcher, token, installation, page, { timeout, perPage }) {
  const answer = await askHost(fetcher, `${REPOSITORY_APP.repositories(installation)}?per_page=${perPage}&page=${page}`, { method: "GET", headers: userHeaders(token) }, { timeout });
  if (!Array.isArray(answer.repositories) || !Number.isSafeInteger(answer.total_count) || answer.total_count < 0) throw new HostError("the host's answer has another shape");
  const repositories = [];
  for (const one of answer.repositories.slice(0, perPage)) {
    const full = one?.full_name;
    if (typeof full !== "string" || full.length > 140 || parseRepository(full) !== full) continue; // a name Seam would not take as typed is not shown
    const branch = typeof one.default_branch === "string" && one.default_branch.length <= 100 ? parseBranch(one.default_branch) : null;
    repositories.push({ repository: full, name: full.slice(full.indexOf("/") + 1), private: one.private === true, branch: branch ?? "", admin: one.permissions?.admin === true });
  }
  return { repositories, total: answer.total_count, more: page * perPage < answer.total_count };
}

const userHeaders = (token) => ({ Accept: REPOSITORY_APP.accept, Authorization: `Bearer ${token}`, "User-Agent": AGENT });

// The accounts where this person let Seam's application in, and one page of the repositories of
// one of them: the one asked for when the host listed it, else the first. An account the host did
// not list for this person is never asked about.
export async function listing(fetcher, token, wanted, page, { timeout, perPage }) {
  const installations = await installationsOf(fetcher, token, timeout);
  if (installations.length === 0) return { installations, chosen: null, repositories: [], total: 0, page: 1, more: false };
  const chosen = installations.find((one) => one.id === wanted) ?? installations[0];
  const { repositories, total, more } = await repositoriesOf(fetcher, token, chosen.id, page, { timeout, perPage });
  return { installations, chosen, repositories, total, page, more };
}
