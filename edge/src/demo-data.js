// The public demo's one system (SEAM_DEMO=1, edge/src/demo.js): made by `node edge/tests/make-demo.mjs`
// from Seam's own connect and first look against the made-up host and advisory service. Do not edit:
// make it again. Times are milliseconds before (negative) or after the end of the look.

export const DEMO_DATA = {
  "made": "edge/tests/make-demo.mjs",
  "system": {
    "name": "Bakery orders",
    "repository": "mila-bakes/bakery-orders",
    "branch": "main"
  },
  "scan": {
    "said": "[\"{HOST} did not make its list of what this system is built from, so Seam reads the lock files itself.\",\"1 line of requirements.txt names no exact version, so Seam could not check it.\",\"Seam read composer.lock, package-lock.json, requirements.txt itself.\"]",
    "runs": 1,
    "started": 0
  },
  "findings": [
    {
      "key": "vuln:npm:lodash:GHSA-jf85-cpcp-j695",
      "kind": "vulnerability",
      "severity": "critical",
      "rank": 4,
      "mark": "Checked",
      "source": "the open advisory database (OSV)",
      "title": "Prototype Pollution in lodash",
      "what": "lodash 4.17.11 has a known security problem (GHSA-jf85-cpcp-j695).",
      "why": "Critical: an attacker may be able to use this from the outside, and how is public. Fix it first.",
      "fix": "Move lodash to version 4.17.12 or later.",
      "place": "package-lock.json",
      "first_seen": 0,
      "last_seen": 0
    },
    {
      "key": "support:django:2.2",
      "kind": "support",
      "severity": "high",
      "rank": 3,
      "mark": "Checked",
      "source": "the support dates of endoflife.date",
      "title": "Django 2.2 no longer gets security fixes",
      "what": "This system uses Django 2.2, whose support ended on 2022-04-11.",
      "why": "Problems found in it from then on are not fixed, by anyone: each one stays open.",
      "fix": "Move to Django 6.1, a line that is still supported.",
      "place": "requirements.txt",
      "first_seen": 0,
      "last_seen": 0
    },
    {
      "key": "support:guzzle:6",
      "kind": "support",
      "severity": "high",
      "rank": 3,
      "mark": "Checked",
      "source": "the support dates of endoflife.date",
      "title": "Guzzle 6 no longer gets security fixes",
      "what": "This system uses Guzzle 6, whose support ended on 2023-10-31.",
      "why": "Problems found in it from then on are not fixed, by anyone: each one stays open.",
      "fix": "Move to Guzzle 8, a line that is still supported.",
      "place": "composer.lock",
      "first_seen": 0,
      "last_seen": 0
    },
    {
      "key": "support:laravel:5.5",
      "kind": "support",
      "severity": "high",
      "rank": 3,
      "mark": "Checked",
      "source": "the support dates of endoflife.date",
      "title": "Laravel 5.5 no longer gets security fixes",
      "what": "This system uses Laravel 5.5, whose support ended on 2020-08-30.",
      "why": "Problems found in it from then on are not fixed, by anyone: each one stays open.",
      "fix": "Move to Laravel 13, a line that is still supported.",
      "place": "composer.lock",
      "first_seen": 0,
      "last_seen": 0
    },
    {
      "key": "vuln:npm:lodash:GHSA-p6mc-m468-83gw",
      "kind": "vulnerability",
      "severity": "high",
      "rank": 3,
      "mark": "Checked",
      "source": "the open advisory database (OSV)",
      "title": "Prototype Pollution in lodash",
      "what": "lodash 4.17.11 has a known security problem (GHSA-p6mc-m468-83gw).",
      "why": "High: a serious weakness that is publicly known.",
      "fix": "Move lodash to version 4.17.19 or later.",
      "place": "package-lock.json",
      "first_seen": 0,
      "last_seen": 0
    },
    {
      "key": "vuln:PyPI:django:PYSEC-2021-98",
      "kind": "vulnerability",
      "severity": "moderate",
      "rank": 2,
      "mark": "Checked",
      "source": "the open advisory database (OSV)",
      "title": "Directory traversal in django",
      "what": "django 2.2.0 has a known security problem (PYSEC-2021-98).",
      "why": "Moderate: a known weakness that matters in some uses of it.",
      "fix": "Move django to version 2.2.24 or later.",
      "place": "requirements.txt",
      "first_seen": 0,
      "last_seen": 0
    }
  ],
  "events": [
    {
      "at": 0,
      "who": "demo-founder",
      "what": "Connected through Seam's application on {HOST}.",
      "cost": 0
    },
    {
      "at": 3602000,
      "who": "demo-founder",
      "what": "Asked for a change, filed as issue #101 on {HOST}.",
      "cost": 0
    },
    {
      "at": 3662000,
      "who": "Seam",
      "what": "Opened pull request #102 on {HOST} for the change asked. It cost $0.42 of this Seam's AI budget.",
      "cost": 420000
    }
  ],
  "jobs": [
    {
      "kind": "change",
      "target": "change:101",
      "asked": 3602000,
      "state": "done",
      "step": "",
      "detail": "{\"issue\":101}",
      "said": "Opened pull request #102 on {HOST}. It cost $0.42.",
      "branch": "seam/change/1",
      "pr_number": 102,
      "cost": 42,
      "finished": 3662000
    }
  ]
};
