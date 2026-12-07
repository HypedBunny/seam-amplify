// The few lines of script that the pages use: refresh while a job runs (never while a field is in use), print, and copy.
// A page that waits (data-refresh-most) counts its checks in the address's fragment, which never
// reaches the server, stops after that many, and goes on to data-go once the wait is over.
(function () {
  "use strict";
  var body = document.body;
  var seconds = Number(body.getAttribute("data-refresh"));
  var most = Number(body.getAttribute("data-refresh-most")) || 0;
  var counted = /^#checked-([0-9]{1,4})$/.exec(window.location.hash);
  var checks = counted ? Number(counted[1]) : 0;
  var next = body.getAttribute("data-go");
  if (next && checks > 0 && next.charAt(0) === "/" && next.charAt(1) !== "/") { window.location.replace(next); return; }
  // Never while the person is in a field, or has typed or ticked something the page did not hold.
  function busy() {
    var held = document.activeElement;
    if (held && /^(INPUT|TEXTAREA|SELECT)$/.test(held.tagName) && held.type !== "hidden") { return true; }
    var fields = document.querySelectorAll("textarea, input[type=text], input[type=checkbox]");
    for (var i = 0; i < fields.length; i++) {
      if (fields[i].type === "checkbox" ? fields[i].checked !== fields[i].defaultChecked : fields[i].value !== fields[i].defaultValue) { return true; }
    }
    return false;
  }
  function again() {
    if (busy()) { window.setTimeout(again, seconds * 1000); return; }
    if (most > 0) { window.history.replaceState(null, "", "#checked-" + (checks + 1)); }
    window.location.reload(); // the same address, its anchor kept: the browser keeps the place on the page
  }
  if (seconds > 0 && (most === 0 || checks < most)) { window.setTimeout(again, seconds * 1000); }
  document.addEventListener("click", function (event) {
    var button = event.target.closest("[data-print], [data-copy]");
    if (!button) { return; }
    if (button.hasAttribute("data-print")) { window.print(); return; }
    var id = button.getAttribute("data-copy");
    var from = id ? document.getElementById(id) : button.parentNode.querySelector("[data-copy-text]");
    if (from && navigator.clipboard) {
      navigator.clipboard.writeText(from.textContent).then(function () { button.textContent = "Copied"; });
    }
  });
  // The first-time tour (SEAM-ONBOARD-1). The page holds its steps; the first from the stored one whose
  // element is on this page shows, with a ring on that element and the focus on the step. Back, Next
  // and Skip post the tour's form; Esc skips. The tour presses no button of the page.
  var tour = document.getElementById("sx-tour");
  if (!tour) { return; }
  var at = Number(tour.getAttribute("data-at")) || 0;
  var steps = tour.querySelectorAll("[data-step]");
  var here = [];
  for (var s = 0; s < steps.length; s++) {
    var rings = document.querySelectorAll(steps[s].getAttribute("data-target"));
    if (rings.length) { here.push({ el: steps[s], n: Number(steps[s].getAttribute("data-step")), rings: rings }); }
  }
  var shown = -1;
  for (var h = 0; h < here.length && shown < 0; h++) { if (here[h].n >= at) { shown = h; } }
  if (shown < 0) { return; } // this page has no step of the tour yet: it waits
  var tourBack = tour.querySelector("[data-tour-back]");
  var tourNext = tour.querySelector("[data-tour-next]");
  var last = Number(tour.getAttribute("data-last"));
  function show(index) {
    for (var o = 0; o < here.length; o++) {
      here[o].el.hidden = true;
      for (var q = 0; q < here[o].rings.length; q++) { here[o].rings[q].classList.remove("sx-tour-ring"); }
    }
    shown = index;
    var step = here[shown];
    step.el.hidden = false;
    tour.hidden = false;
    tour.setAttribute("aria-labelledby", "tour-" + step.n);
    for (var r = 0; r < step.rings.length; r++) { step.rings[r].classList.add("sx-tour-ring"); }
    step.rings[0].scrollIntoView({ block: "start" }); // its top in view, above the card, however tall it is
    tourBack.hidden = shown === 0;
    if (shown > 0) { tourBack.value = String(here[shown - 1].n); }
    if (step.n === last) { tourNext.value = "done"; tourNext.textContent = "Done"; }
    else { tourNext.value = String(shown + 1 < here.length ? here[shown + 1].n : step.n + 1); tourNext.textContent = "Next"; }
    step.el.querySelector("h2").focus();
  }
  show(shown);
  // SEAM-AMPLIFY-1: a step on this page shows at once, and its place is saved in the background (the
  // policy of a page with the tour lets it call this site). A step on another page, Done and Skip post
  // the form as before.
  tour.addEventListener("click", function (event) {
    var button = event.target.closest("[data-tour-back], [data-tour-next]");
    if (!button || !window.fetch || !window.FormData || !window.URLSearchParams) { return; }
    var to = button.value;
    var index = -1;
    for (var i = 0; i < here.length; i++) { if (String(here[i].n) === to) { index = i; } }
    if (index < 0) { return; }
    event.preventDefault();
    show(index);
    var data = new FormData(tour);
    data.set("to", to);
    window.fetch(tour.action, { method: "POST", body: new URLSearchParams(data), credentials: "same-origin", redirect: "manual", keepalive: true });
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") { tour.querySelector("[data-tour-skip]").click(); }
  });
})();
