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
  // SEAM-TOAST: the message of a press is in the page already. The script adds the close button, and for an info (data-seconds) the timer:
  // it waits while the pointer or the focus is on the toast. An error has no timer and stays until it is closed.
  var toast = document.getElementById("sx-toast");
  if (toast) {
    var closer = toast.querySelector(".sx-toast-close");
    var timer = 0;
    var seconds10 = Number(toast.getAttribute("data-seconds")) || 0;
    var gone = function () { window.clearTimeout(timer); if (toast.parentNode) { toast.parentNode.removeChild(toast); } };
    var arm = function () { if (seconds10 > 0) { window.clearTimeout(timer); timer = window.setTimeout(gone, seconds10 * 1000); } };
    if (closer) { closer.hidden = false; closer.addEventListener("click", gone); }
    toast.addEventListener("mouseenter", function () { window.clearTimeout(timer); });
    toast.addEventListener("focusin", function () { window.clearTimeout(timer); });
    toast.addEventListener("mouseleave", arm);
    toast.addEventListener("focusout", arm);
    arm();
  }
  // The page shell. On a phone its left column is a drawer: the menu button opens it (without this
  // script, the link to #sh-side does, by itself). The menus of the top bar close when one clicks away
  // or presses Esc, and Esc closes the drawer; the page behind the open drawer is inert.
  var shell = document.getElementById("sh");
  if (shell) {
    var burger = document.getElementById("sh-burger");
    var side = document.getElementById("sh-side");
    var column = shell.querySelector(".sh-col");
    var setMenu = function (open) {
      shell.classList.toggle("is-open", open);
      if (burger) { burger.setAttribute("aria-expanded", open ? "true" : "false"); }
      if (column) { column.inert = open; }
    };
    if (window.location.hash === "#sh-side" && window.history.replaceState) { window.history.replaceState(null, "", window.location.pathname + window.location.search); }
    if (burger) { burger.setAttribute("aria-expanded", "false"); }
    document.addEventListener("click", function (event) {
      var hit = event.target.closest("#sh-burger, .sh-closer, .sh-scrim");
      if (hit) {
        event.preventDefault();
        var open = hit.id === "sh-burger" && !shell.classList.contains("is-open");
        setMenu(open);
        var focus = open ? side.querySelector(".sh-closer") : burger;
        if (focus) { focus.focus(); }
        return;
      }
      var menus = shell.querySelectorAll(".sh-pop[open]");
      for (var m = 0; m < menus.length; m++) { if (!menus[m].contains(event.target)) { menus[m].removeAttribute("open"); } }
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") { return; }
      var menus = shell.querySelectorAll(".sh-pop[open]");
      var closed = menus.length > 0 || shell.classList.contains("is-open");
      for (var m = 0; m < menus.length; m++) { menus[m].removeAttribute("open"); menus[m].querySelector("summary").focus(); }
      if (shell.classList.contains("is-open")) { setMenu(false); if (burger) { burger.focus(); } }
      if (closed) { event.stopImmediatePropagation(); } // the tour's Esc (below) skips the tour: not when this closed a menu
    });
  }
  // The first-time tour (SEAM-ONBOARD-1). The page holds its steps; the first from the stored one whose
  // element is on this page shows, with a ring on that element and the focus on the step. Back, Next
  // and Skip post the tour's form; Esc skips. The tour presses no button of the page.
  var tour = document.getElementById("sx-tour");
  if (!tour) { return; }
  var at = Number(tour.getAttribute("data-at")) || 0;
  var steps = tour.querySelectorAll("[data-step]");
  // A ring goes only on what a person can reach now: not on a button that this screen hides, and not on a
  // link in the drawer of a phone while the drawer is closed (it has no box or is hidden). The step names the
  // menu button for a phone, and the button is the one that shows.
  function reachable(el) { return el.getClientRects().length > 0 && window.getComputedStyle(el).visibility !== "hidden"; }
  var here = [];
  for (var s = 0; s < steps.length; s++) {
    var found = document.querySelectorAll(steps[s].getAttribute("data-target"));
    var rings = [];
    for (var f = 0; f < found.length; f++) { if (reachable(found[f])) { rings.push(found[f]); } }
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
    body.classList.add("sx-has-tour"); // the page keeps room to scroll past the card (seam.css, on a phone)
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
