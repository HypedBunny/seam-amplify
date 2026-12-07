// SEAM-AMPLIFY-1: Cloudflare Turnstile in front of the sign-in (the owner's decision of 2026-12-07).
// With TURNSTILE_SITE_KEY, TURNSTILE_SECRET and TURNSTILE_HOSTNAMES all set, the sign-in page holds the
// widget, and POST /sign-in/start asks Siteverify before the sign-in starts. It fails closed: no token,
// an error, a timeout, a wrong action or a hostname not on the list, and the sign-in does not start.
// A token is good once: Siteverify refuses one it has seen. Without the three values, nothing changes.

export const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
export const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js";
export const ORIGIN = "https://challenges.cloudflare.com";
export const ACTION = "signin";
export const TOKEN_FIELD = "cf-turnstile-response";
const WAIT_MS = 10_000;

// The settings' part: { siteKey, secret, hostnames } when all three are given, else null.
export function readTurnstile(text) {
  const siteKey = text("TURNSTILE_SITE_KEY").trim();
  const secret = text("TURNSTILE_SECRET");
  const hostnames = text("TURNSTILE_HOSTNAMES").split(",").map((one) => one.trim().toLowerCase()).filter(Boolean);
  if (!siteKey || !secret || !hostnames.length) return null;
  return Object.freeze({ siteKey, secret, hostnames: Object.freeze(hostnames) });
}

// Whether this request passed the check. Never throws; any doubt is a no.
export async function passed(req) {
  const t = req.settings.turnstile;
  if (!t) return false;
  const token = req.form().get(TOKEN_FIELD, "");
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) return false;
  const fields = { secret: t.secret, response: token };
  if (req.remote) fields.remoteip = req.remote;
  let result;
  try {
    const reply = await req.fetch(SITEVERIFY, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
      redirect: "manual",
      signal: AbortSignal.timeout(WAIT_MS),
    });
    if (!reply.ok) return false;
    result = await reply.json();
  } catch {
    return false;
  }
  return result?.success === true && result.action === ACTION && typeof result.hostname === "string" && t.hostnames.includes(result.hostname.toLowerCase());
}
