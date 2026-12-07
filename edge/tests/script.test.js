// The pages' one script (control/static/seam.js), run under Node with a stand-in page: a page that
// waits checks again by itself, counts its checks in the address's fragment, stops after the most,
// and goes on by itself once the wait is over, only to a path of this site.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const SCRIPT = readFileSync(new URL("../../control/static/seam.js", import.meta.url), "utf8");

function run(attributes, hash = "", script = SCRIPT, { active = null, fields = [] } = {}) {
  const seen = { timers: [], replaced: [], reloads: 0, went: null };
  const location = {
    hash,
    reload: () => seen.reloads++,
    replace: (to) => (seen.went = to),
  };
  const window = {
    location,
    setTimeout: (fn, ms) => seen.timers.push({ fn, ms }),
    history: { replaceState: (state, title, to) => seen.replaced.push(to) || (location.hash = to) },
    print: () => {},
  };
  const document = { body: { getAttribute: (name) => (Object.hasOwn(attributes, name) ? attributes[name] : null) }, addEventListener: () => {}, getElementById: () => null, activeElement: active, querySelectorAll: () => fields };
  vm.runInNewContext(script, { window, document, navigator: {} });
  return seen;
}

test("a page that waits checks again every few seconds, counting its checks in the fragment", () => {
  const seen = run({ "data-refresh": "5", "data-refresh-most": "120" });
  assert.equal(seen.timers.length, 1);
  assert.equal(seen.timers[0].ms, 5000);
  seen.timers[0].fn();
  assert.deepEqual(seen.replaced, ["#checked-1"]);
  assert.equal(seen.reloads, 1);
  const later = run({ "data-refresh": "5", "data-refresh-most": "120" }, "#checked-41");
  later.timers[0].fn();
  assert.deepEqual(later.replaced, ["#checked-42"]);
});

test("it stops after the most checks, and a page that does not wait keeps its plain refresh", () => {
  assert.equal(run({ "data-refresh": "5", "data-refresh-most": "120" }, "#checked-120").timers.length, 0);
  const plain = run({ "data-refresh": "20" }, "#checked-500");
  assert.equal(plain.timers.length, 1);
  plain.timers[0].fn();
  assert.deepEqual(plain.replaced, []); // the home's refresh counts nothing
  assert.equal(run({}).timers.length, 0);
});

test("after waiting, the page goes on to where it says, and only after waiting", () => {
  assert.equal(run({ "data-go": "/systems/7/stage/check-up" }, "#checked-3").went, "/systems/7/stage/check-up");
  assert.equal(run({ "data-go": "/systems/7/stage/check-up" }, "").went, null); // opened later, by hand: it stays
  assert.equal(run({ "data-go": "/systems/7/stage/check-up" }, "#checked-x").went, null);
});

test("it goes only to a path of this site", () => {
  for (const elsewhere of ["//evil.example.com/", "https://evil.example.com/", "javascript:alert(1)", "evil"]) {
    assert.equal(run({ "data-go": elsewhere }, "#checked-3").went, null, elsewhere);
  }
});

test("break: without the check of the path, a page could send the person to another site", () => {
  const loose = SCRIPT.replace(`next.charAt(0) === "/" && next.charAt(1) !== "/"`, "true");
  assert.notEqual(loose, SCRIPT);
  assert.equal(run({ "data-go": "//evil.example.com/" }, "#checked-3", loose).went, "//evil.example.com/");
});

// SEAM-UX-1: the home of a system reloads itself once a minute while Seam works, but never while
// the person is in a field or has typed or ticked something: it waits and tries again.
const typed = { tagName: "TEXTAREA", type: "textarea", value: "Add a page", defaultValue: "" };
const ticked = { tagName: "INPUT", type: "checkbox", checked: true, defaultChecked: false };
const filled = { tagName: "INPUT", type: "text", value: "main", defaultValue: "main" };

test("it does not reload while a field holds typed text, is ticked or has the focus, and tries again", () => {
  for (const [what, options] of [["typed", { fields: [typed] }], ["ticked", { fields: [ticked] }], ["focus", { active: { tagName: "TEXTAREA", type: "textarea" } }]]) {
    const seen = run({ "data-refresh": "60" }, "#entry-57", SCRIPT, options);
    assert.equal(seen.timers[0].ms, 60000, what);
    seen.timers[0].fn();
    assert.equal(seen.reloads, 0, what);
    assert.equal(seen.timers.length, 2, what); // tries again a minute later
    assert.equal(seen.timers[1].ms, 60000, what);
  }
});

test("it reloads the same address, anchor kept, when the fields hold only what the page gave them", () => {
  const seen = run({ "data-refresh": "60" }, "#entry-57", SCRIPT, { active: { tagName: "BODY" }, fields: [filled, { ...ticked, checked: false }] });
  seen.timers[0].fn();
  assert.equal(seen.reloads, 1);
  assert.deepEqual(seen.replaced, []); // the anchor #entry-57 is not touched
});

test("break: without the check of the fields, typed text would be lost to a reload", () => {
  const loose = SCRIPT.replace("if (busy()) {", "if (false) {");
  assert.notEqual(loose, SCRIPT);
  const seen = run({ "data-refresh": "60" }, "", loose, { fields: [typed] });
  seen.timers[0].fn();
  assert.equal(seen.reloads, 1);
});
