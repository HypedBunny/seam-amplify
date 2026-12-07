// The repository's settings file, `seam.yml`, as workflow/settings.py writes it for the Plan page:
// `render(values, plan, step)` gives the file's text with a new plan budget and step limit, or
// throws SettingsError where the Python raises it. edge/tests/test_seamfile.py holds it to the Python.
//
// The Python writes each value with json.dumps and reads the text back with its strict YAML reader
// (`parse`), refusing a text that does not read back as the values it was given. A value that
// json.dumps writes as plain JSON (every character outside the printable ASCII as its escape) reads
// back as itself, except in two ways, which are the reasons a value is refused here without a YAML
// reader:
// - a character past U+FFFF, which JSON writes as two escapes that YAML reads as two lone surrogates;
// - a value of another type than the one `parse` takes (a number with a fraction, a truth value,
//   a list where a text belongs, and so on).
// Everything else is `parse`'s own rules on the values, in its order.

import { pyLen, pyStrip } from "./py.js";
import { dumps, isDict, isInt, isStr } from "./pyjson.js";

export const PATH = "seam.yml";
export const VERSION = 1;
export class SettingsError extends Error {}

const FIELDS = ["name", "record_branch", "monthly_budget_usd", "runner_image", "exclude"];
const BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/;
const IMAGE = /^[a-z0-9][a-z0-9./_-]{0,200}@sha256:[0-9a-f]{64}$/;
const HOST = /^(?=.{1,253}$)(?!-)[A-Za-z0-9-]{1,63}(?<!-)(?:\.(?!-)[A-Za-z0-9-]{1,63}(?<!-))*\.?$/; // runner/box/bounds.py
const IPV4 = /^(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){3}$/;
const MOST_HOSTS = 50;

const fail = (why) => {
  throw new SettingsError(why);
};

// Whether a text reads back from the file as itself.
const readsBack = (text) => ![...text].some((char) => char.codePointAt(0) > 0xffff);

// Python's isinstance(value, int) for what pyjson reads: an integer, never a truth value.
const whole = (value) => isInt(value) && typeof value !== "boolean";

function hosts(value) {
  if (!Array.isArray(value) || value.length > MOST_HOSTS) fail(`${PATH}: allow must be a list of at most ${MOST_HOSTS} host names`);
  const clean = new Set();
  for (const host of value) {
    if (!isStr(host) || !readsBack(host) || host !== pyStrip(host).toLowerCase().replace(/\.+$/, "") || !(pyLen(host) > 0 && pyLen(host) <= 253)) fail(`${PATH}: allow holds exact host names in lower case`);
  }
  for (const host of value) {
    const name = pyStrip(host).toLowerCase().replace(/\.+$/, "");
    if (!name || host.includes("*") || host.includes("/") || host.includes(":")) fail(`${PATH}: allow holds host names only`);
    if (IPV4.test(name) && name.split(".").every((part) => Number(part) <= 255)) fail(`${PATH}: allow holds host names only`);
    if (!HOST.test(name)) fail(`${PATH}: allow holds host names only`);
    clean.add(name);
  }
  if (clean.size !== value.length) fail(`${PATH}: allow names a host twice`);
}

// The values as `parse` would read them back: SettingsError where it raises, or the reading differs.
function check(values, plan, step) {
  const name = values.name;
  if (!isStr(name) || !readsBack(name) || !pyStrip(name) || pyLen(name) > 80) fail(`${PATH}: name must be text of at most 80 characters`);
  if (!isStr(values.record_branch) || !BRANCH.test(values.record_branch)) fail(`${PATH}: record_branch must be the name of a branch`);
  for (const [key, value] of [["monthly_budget_usd", values.monthly_budget_usd], ["plan_budget_usd", plan], ["step_limit_usd", step]]) {
    if (!whole(value) || !(value >= 0 && value <= 1000000)) fail(`${PATH}: ${key} must be a whole number of US dollars, 0 or more`);
  }
  const image = values.runner_image;
  if (!isStr(image) || (image && !IMAGE.test(image))) fail(`${PATH}: runner_image must be empty or name@sha256:digest`);
  const exclude = values.exclude;
  if (exclude.length > 200 || !exclude.every((one) => isStr(one) && readsBack(one) && pyLen(one) > 0 && pyLen(one) <= 200)) fail(`${PATH}: exclude must be a list of paths`);
  if (Object.hasOwn(values, "allow")) hosts(values.allow);
}

export function render(values, plan, step) {
  const keys = isDict(values) ? Object.keys(values).filter((key) => key !== "allow") : null;
  const shaped = keys !== null && keys.length === FIELDS.length && FIELDS.every((key) => Object.hasOwn(values, key));
  if (!shaped || !Array.isArray(values.exclude) || (Object.hasOwn(values, "allow") && !Array.isArray(values.allow))) fail("the values of the settings file have another shape");
  check(values, plan, step);
  const text = (value) => dumps(value);
  return (
    "# Seam's settings. Seam's job reads its budgets from this file, and from nowhere else:\n" +
    "# a value changes only by a change that a person merges.\n" +
    `version: ${VERSION}\nname: ${text(values.name)}\nrecord_branch: ${text(values.record_branch)}\nmonthly_budget_usd: ${text(values.monthly_budget_usd)}\n` +
    `plan_budget_usd: ${text(plan)}\nstep_limit_usd: ${text(step)}\nrunner_image: ${text(values.runner_image)}\nexclude: ${text(values.exclude)}\n` +
    (Object.hasOwn(values, "allow") ? `# The hosts that the work box may reach through its proxy. Nothing else is reachable.\nallow: ${text(values.allow)}\n` : "")
  );
}

