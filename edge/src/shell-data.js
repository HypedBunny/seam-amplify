// What the page shell shows (shell.js): the person's systems for the selector, and, inside a system of
// the application, its repositories and how many things need the person.
// Null when the earlier way's pages apply: a Seam with no application, no demo and no landing page
// keeps the markup that Django's templates give, so the comparison tests hold it equal.

import { isDemo } from "./demo.js";
import { current as currentApp } from "./hostapp.js";
import { systemRepositories } from "./model.js";
import { VIA_APP } from "./scan.js";
import { homeOf } from "./fixes.js";
import { appContext, appReady } from "./views.js";

export function shellOf(req) {
  const person = req.person;
  if (!(appReady(currentApp(req.storage)) || isDemo(person) || req.settings.landing || req.settings.demo)) return null;
  const shell = { systems: [], repositories: [], needing: 0, operator: false, demo: isDemo(person), demoOn: req.settings.demo, learn: Boolean(req.settings.learn) };
  if (person === null) return shell;
  shell.systems = req.storage.all("SELECT system.id, system.name FROM system JOIN membership ON membership.system_id = system.id WHERE membership.person_id = ? AND membership.role IN ('owner', 'admin', 'reviewer') AND system.removed IS NULL ORDER BY system.name, system.id", person.id);
  shell.operator = req.settings.operator !== null && person.hostId === req.settings.operator;
  if (shell.operator) shell.support = Number(req.storage.one("SELECT COUNT(*) AS n FROM support_request WHERE done IS NULL")?.n ?? 0); // SEAM-HOST-2
  shell.hosting = req.settings.hostingAccount !== "" && ["owner", "admin"].includes(req.role); // SEAM-HOST-2: every owner and admin, one app each in the beta
  const system = req.system;
  if (system && req.role !== "invited" && system.via === VIA_APP) {
    const rows = systemRepositories(req.storage, system);
    shell.repositories = req.settings.learn ? rows : rows.slice(0, 1); // with the switch off, a look reads the first repository only (appContext does the same)
    const c = appContext(req, system); // the same list as the home: what needs this person
    shell.needing = homeOf(c).asks.length + (c.model === "ready" && req.role === "owner" ? 1 : 0);
  }
  return shell;
}
