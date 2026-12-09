// The Git host's facts for the JavaScript control plane (edge/). Written by runner/githost/edge.py,
// from the Python beside it; do not edit: run `python3.12 -m runner.githost.edge` instead.
// runner/githost/tests/test_edge.py fails when this is not what that writes.
export default {
 "name": "GitHub",
 "web": "https://github.com",
 "identity": {
  "issuer": "https://token.actions.githubusercontent.com",
  "keys": "https://token.actions.githubusercontent.com/.well-known/jwks",
  "algorithms": [
   "RS256"
  ],
  "branchPrefix": "refs/heads/",
  "visibility": "repository_visibility",
  "private": [
   "private",
   "internal"
  ],
  "subject": [
   "repo:",
   "repository",
   ":ref:refs/heads/",
   "branch"
  ]
 },
 "repositoryApp": {
  "register": "https://github.com/settings/apps/new",
  "conversion": [
   "https://api.github.com/app-manifests/",
   {
    "field": "code",
    "quote": "path"
   },
   "/conversions"
  ],
  "install": [
   "https://github.com/apps/",
   {
    "field": "slug",
    "quote": "path"
   },
   "/installations/new"
  ],
  "appPage": [
   "https://github.com/apps/",
   {
    "field": "slug",
    "quote": "path"
   }
  ],
  "appsSettings": "https://github.com/settings/apps",
  "installations": "https://api.github.com/user/installations",
  "repositories": [
   "https://api.github.com/user/installations/",
   {
    "field": "installation",
    "quote": "path"
   },
   "/repositories"
  ],
  "accept": "application/vnd.github+json",
  "raw": "application/vnd.github.raw+json",
  "apiVersion": [
   "X-GitHub-Api-Version",
   "2026-03-10"
  ],
  "accessTokens": [
   "https://api.github.com/app/installations/",
   {
    "field": "installation",
    "quote": "path"
   },
   "/access_tokens"
  ],
  "sbomRequest": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/dependency-graph/sbom/generate-report"
  ],
  "sbomFetch": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/dependency-graph/sbom/fetch-report/"
  ],
  "dependencyAlerts": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/dependabot/alerts"
  ],
  "secretAlerts": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/secret-scanning/alerts"
  ],
  "contents": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/contents/",
   {
    "field": "path",
    "quote": "path"
   }
  ],
  "issues": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/issues"
  ],
  "issuePage": [
   "https://github.com/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/issues/",
   {
    "field": "number",
    "quote": "raw"
   }
  ],
  "issueComments": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/issues/",
   {
    "field": "number",
    "quote": "raw"
   },
   "/comments"
  ],
  "repository": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   }
  ],
  "ref": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/git/ref/",
   {
    "field": "ref",
    "quote": "path"
   }
  ],
  "branches": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/branches"
  ],
  "refs": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/git/refs"
  ],
  "refDelete": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/git/refs/",
   {
    "field": "ref",
    "quote": "path"
   }
  ],
  "pulls": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/pulls"
  ],
  "pull": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/pulls/",
   {
    "field": "number",
    "quote": "raw"
   }
  ],
  "pullMerge": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/pulls/",
   {
    "field": "number",
    "quote": "raw"
   },
   "/merge"
  ],
  "pullPage": [
   "https://github.com/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/pull/",
   {
    "field": "number",
    "quote": "raw"
   }
  ],
  "repositoryPage": [
   "https://github.com/",
   {
    "field": "repository",
    "quote": "raw"
   }
  ],
  "agentResource": "github_repository",
  "installation": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/installation"
  ],
  "dispatches": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/dispatches"
  ],
  "compare": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/compare/",
   {
    "field": "range",
    "quote": "path"
   }
  ],
  "gitCommit": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/git/commits/",
   {
    "field": "sha",
    "quote": "path"
   }
  ],
  "gitCommits": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/git/commits"
  ],
  "gitTrees": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/git/trees"
  ],
  "tarball": [
   "https://api.github.com/repos/",
   {
    "field": "repository",
    "quote": "raw"
   },
   "/tarball/",
   {
    "field": "ref",
    "quote": "path"
   }
  ],
  "changeRead": {
   "metadata": "read",
   "contents": "read"
  },
  "branchRead": {
   "metadata": "read",
   "contents": "read",
   "pull_requests": "read"
  },
  "lock": {
   "metadata": "read",
   "contents": "write"
  },
  "dispatch": {
   "metadata": "read",
   "contents": "write"
  },
  "fixJob": {
   "workflow": ".github/workflows/seam-fix.yml",
   "event": "repository_dispatch",
   "eventType": "seam-fix",
   "branch": "main",
   "ciFolder": ".github/",
   "manifests": {
    "package-lock.json": "package.json",
    "composer.lock": "composer.json"
   }
  },
  "api": "https://api.github.com",
  "nameMost": 34,
  "permissions": {
   "metadata": "read",
   "contents": "write",
   "issues": "write",
   "pull_requests": "write",
   "vulnerability_alerts": "read",
   "secret_scanning_alerts": "read"
  },
  "plain": {
   "metadata": "See the names of the repositories you pick, whether they are private, and their main branch.",
   "contents": "Read the code of those repositories and what they are built from. When you ask, add a fix on its own branch. Merge it only when an owner or admin presses Approve and merge.",
   "issues": "Open an issue in a repository when you ask it to, to record a problem it found.",
   "pull_requests": "When you ask, propose a fix as a pull request. Seam merges only when an owner or admin presses Approve and merge, and only if GitHub shows the pull request ready to merge.",
   "vulnerability_alerts": "Read the dependency alerts that the host already keeps for those repositories.",
   "secret_scanning_alerts": "Read the host's alerts about passwords and keys left in the code: the kind and the file, never the secret itself."
  },
  "never": "It cannot change your settings, your members, your workflows or your secrets. Seam merges only when an owner or admin presses Approve and merge, and only if GitHub shows the pull request ready to merge.",
  "scan": {
   "metadata": "read",
   "contents": "read",
   "vulnerability_alerts": "read",
   "secret_scanning_alerts": "read"
  },
  "fileIssue": {
   "metadata": "read",
   "issues": "write"
  },
  "fix": {
   "metadata": "read",
   "contents": "write",
   "pull_requests": "write"
  },
  "merge": {
   "metadata": "read",
   "contents": "write",
   "pull_requests": "write"
  },
  "branchPrefix": "seam/",
  "events": [],
  "manifest": {
   "name": "QQNAMEQQ",
   "url": "QQORIGINQQ",
   "description": "Finds security threats in the technologies your systems use, every day, and files them as issues when you ask. Reads code; writes issues, and fix branches of its own with a pull request, when the founder asks. Merges only when an owner or admin presses Approve and merge, and only if GitHub shows the pull request ready to merge.",
   "public": true,
   "hook_attributes": {
    "url": "QQORIGINQQ/",
    "active": false
   },
   "redirect_url": "QQORIGINQQ/operator/repository-app/back",
   "callback_urls": [
    "QQORIGINQQ/sign-in/back",
    "QQORIGINQQ/systems/add/chosen",
    "QQORIGINQQ/systems/connected/back"
   ],
   "setup_url": "QQORIGINQQ/systems/connected",
   "setup_on_update": true,
   "request_oauth_on_install": false,
   "default_permissions": {
    "metadata": "read",
    "contents": "write",
    "issues": "write",
    "pull_requests": "write",
    "vulnerability_alerts": "read",
    "secret_scanning_alerts": "read"
   },
   "default_events": []
  }
 },
 "signin": {
  "clientId": "SEAM_SIGNIN_CLIENT_ID",
  "clientSecret": "SEAM_SIGNIN_CLIENT_SECRET",
  "authorize": "https://github.com/login/oauth/authorize",
  "exchange": "https://github.com/login/oauth/access_token",
  "account": "https://api.github.com/user",
  "scope": ""
 },
 "places": {
  "prefixes": [
   "https://github.com/",
   "http://github.com/",
   "github.com/",
   "git@github.com:"
  ],
  "repository": "[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?/[A-Za-z0-9._-]{1,100}",
  "branch": "[A-Za-z0-9][A-Za-z0-9._/-]{0,99}",
  "account": "[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?",
  "pages": {
   "repository": [
    "https://github.com/",
    {
     "field": "repository",
     "quote": "raw"
    }
   ],
   "newFile": [
    "https://github.com/",
    {
     "field": "repository",
     "quote": "raw"
    },
    "/new/",
    {
     "field": "branch",
     "quote": "path"
    }
   ],
   "newFileFilled": [
    "https://github.com/",
    {
     "field": "repository",
     "quote": "raw"
    },
    "/new/",
    {
     "field": "branch",
     "quote": "path"
    },
    "?filename=",
    {
     "field": "path",
     "quote": "plus"
    },
    "&value=",
    {
     "field": "content",
     "quote": "plus"
    }
   ],
   "file": [
    "https://github.com/",
    {
     "field": "repository",
     "quote": "raw"
    },
    "/blob/",
    {
     "field": "branch",
     "quote": "path"
    },
    "/",
    {
     "field": "path",
     "quote": "path"
    }
   ],
   "start": [
    "https://github.com/",
    {
     "field": "repository",
     "quote": "raw"
    },
    "/actions/workflows/",
    {
     "field": "file",
     "quote": "path"
    }
   ],
   "edit": [
    "https://github.com/",
    {
     "field": "repository",
     "quote": "raw"
    },
    "/edit/",
    {
     "field": "branch",
     "quote": "path"
    },
    "/",
    {
     "field": "path",
     "quote": "path"
    }
   ],
   "settings": [
    "https://github.com/",
    {
     "field": "repository",
     "quote": "raw"
    },
    "/settings/",
    {
     "field": "kind",
     "quote": "raw"
    },
    "/actions"
   ],
   "actions": [
    "https://github.com/",
    {
     "field": "repository",
     "quote": "raw"
    },
    "/actions"
   ]
  }
 },
 "setup": {
  "path": ".github/workflows/seam.yml",
  "aiPaths": [
   "key",
   "federation"
  ],
  "version": 4,
  "plane": "https://[a-z0-9.-]{1,200}(?::[0-9]{1,5})?|http://(?:127\\.0\\.0\\.1|localhost)(?::[0-9]{1,5})?",
  "pairing": "[A-Za-z0-9_-]{20,64}",
  "image": "[a-z0-9][a-z0-9./_-]{0,200}@sha256:[0-9a-f]{64}",
  "name": "[^\\x00-\\x1f\\x7f$\\\\\"{}]{1,80}",
  "budgetMost": 100000,
  "variants": {
   "quick": [
    "# Seam's setup file. Committing it lets Seam's job run inside this repository.\n# The job reads the code and changes nothing. To remove Seam, delete this file.\nname: seam\n\non:\n  push:\n    branches: [",
    {
     "field": "branch"
    },
    "]\n  schedule:\n    - cron: \"",
    {
     "field": "minute"
    },
    " */4 * * *\"\n  workflow_dispatch:\n\npermissions: {}\n\n# One conductor at a time: a second start waits for the first.\nconcurrency:\n  group: seam\n  cancel-in-progress: false\n\nenv:\n  SEAM_PLANE: ",
    {
     "field": "plane"
    },
    "\n  SEAM_PAIRING: ",
    {
     "field": "pairing"
    },
    "\n  SEAM_SYSTEM: ",
    {
     "field": "name"
    },
    "\n  SEAM_MONTHLY_BUDGET_USD: \"",
    {
     "field": "budget"
    },
    "\"\n\njobs:\n  # The conductor reads the code and tells Seam what it found.\n  conductor:\n    if: github.event_name != 'pull_request'\n    runs-on: ubuntu-24.04\n    timeout-minutes: 30\n    permissions:\n      contents: read\n      id-token: write\n    container:\n      image: ",
    {
     "field": "image"
    },
    "\n    steps:\n      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1\n        with:\n          persist-credentials: false\n      - run: python -I -m runner quick-check --code \"$GITHUB_WORKSPACE\"\n        working-directory: ${{ runner.temp }}\n        env:\n          PYTHONSAFEPATH: \"1\"\n\n  # The check run looks at a proposed change. It starts with the stage Changes.\n  check:\n    if: github.event_name == 'pull_request'\n    runs-on: ubuntu-24.04\n    timeout-minutes: 30\n    permissions:\n      contents: read\n    steps:\n      - run: echo \"Nothing to check yet.\"\n"
   ],
   "key": [
    "# Seam's setup file. Committing it lets Seam's job run inside this repository.\n# The job reads the code and changes none of it. It writes one thing: Seam's own record, on\n# the branch \"seam-record\" (or the one that seam.yml names), which holds no code.\n# To remove Seam, delete this file. Delete that branch too if you do not want the record.\nname: seam\n\non:\n  push:\n    branches: [",
    {
     "field": "branch"
    },
    "]\n  schedule:\n    - cron: \"",
    {
     "field": "minute"
    },
    " */4 * * *\"\n  workflow_dispatch:\n\npermissions: {}\n\n# One conductor at a time: a second start waits for the first.\nconcurrency:\n  group: seam\n  cancel-in-progress: false\n\nenv:\n  SEAM_PLANE: ",
    {
     "field": "plane"
    },
    "\n  SEAM_PAIRING: ",
    {
     "field": "pairing"
    },
    "\n  SEAM_SYSTEM: ",
    {
     "field": "name"
    },
    "\n  SEAM_MONTHLY_BUDGET_USD: \"",
    {
     "field": "budget"
    },
    "\"\n  SEAM_SETUP: \"4\"\n\njobs:\n  # The conductor reads the code, tells Seam what it found, and saves Seam's record. For the\n  # safety net it starts a copy of your system with made-up data in Seam's work box, on this\n  # machine's container service: that copy gets no secret of this file and no way out but Seam's\n  # proxy, which lets it reach only the hosts that seam.yml names.\n  conductor:\n    if: github.event_name != 'pull_request'\n    runs-on: ubuntu-24.04\n    timeout-minutes: 240\n    permissions:\n      # \"write\" is the least that lets a job push a branch: the host has no permission for\n      # one branch alone. This token could push to any branch that no rule here protects.\n      # Seam's runner pushes to the record branch only, and the token goes to that step\n      # alone. The host refuses a change to a workflow file made with it, this file too.\n      contents: write\n      id-token: write\n    container:\n      image: ",
    {
     "field": "image"
    },
    "\n    steps:\n      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1\n        with:\n          persist-credentials: false\n      - run: |\n          status=0\n          python -I -m runner check-up --code \"$GITHUB_WORKSPACE\" || status=1\n          python -I -m runner safety-net --code \"$GITHUB_WORKSPACE\" || status=1\n          python -I -m runner plan --code \"$GITHUB_WORKSPACE\" || status=1\n          exit \"$status\"\n        working-directory: ${{ runner.temp }}\n        env:\n          PYTHONSAFEPATH: \"1\"\n          # The job's own token: for the push of the record branch, and nothing else.\n          SEAM_RECORD_TOKEN: ${{ github.token }}\n          ",
    {
     "model": "KEY"
    },
    ": ${{ secrets.",
    {
     "model": "SECRET"
    },
    " }}\n\n  # The check run looks at a proposed change. It starts with the stage Changes.\n  check:\n    if: github.event_name == 'pull_request'\n    runs-on: ubuntu-24.04\n    timeout-minutes: 30\n    permissions:\n      contents: read\n    steps:\n      - run: echo \"Nothing to check yet.\"\n"
   ],
   "federation": [
    "# Seam's setup file. Committing it lets Seam's job run inside this repository.\n# The job reads the code and changes none of it. It writes one thing: Seam's own record, on\n# the branch \"seam-record\" (or the one that seam.yml names), which holds no code.\n# To remove Seam, delete this file. Delete that branch too if you do not want the record.\nname: seam\n\non:\n  push:\n    branches: [",
    {
     "field": "branch"
    },
    "]\n  schedule:\n    - cron: \"",
    {
     "field": "minute"
    },
    " */4 * * *\"\n  workflow_dispatch:\n\npermissions: {}\n\n# One conductor at a time: a second start waits for the first.\nconcurrency:\n  group: seam\n  cancel-in-progress: false\n\nenv:\n  SEAM_PLANE: ",
    {
     "field": "plane"
    },
    "\n  SEAM_PAIRING: ",
    {
     "field": "pairing"
    },
    "\n  SEAM_SYSTEM: ",
    {
     "field": "name"
    },
    "\n  SEAM_MONTHLY_BUDGET_USD: \"",
    {
     "field": "budget"
    },
    "\"\n  SEAM_SETUP: \"4\"\n\njobs:\n  # The conductor reads the code, tells Seam what it found, and saves Seam's record. For the\n  # safety net it starts a copy of your system with made-up data in Seam's work box, on this\n  # machine's container service: that copy gets no secret of this file and no way out but Seam's\n  # proxy, which lets it reach only the hosts that seam.yml names.\n  conductor:\n    if: github.event_name != 'pull_request'\n    runs-on: ubuntu-24.04\n    timeout-minutes: 240\n    permissions:\n      # \"write\" is the least that lets a job push a branch: the host has no permission for\n      # one branch alone. This token could push to any branch that no rule here protects.\n      # Seam's runner pushes to the record branch only, and the token goes to that step\n      # alone. The host refuses a change to a workflow file made with it, this file too.\n      contents: write\n      id-token: write\n    container:\n      image: ",
    {
     "field": "image"
    },
    "\n    steps:\n      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1\n        with:\n          persist-credentials: false\n      - run: |\n          status=0\n          python -I -m runner check-up --code \"$GITHUB_WORKSPACE\" || status=1\n          python -I -m runner safety-net --code \"$GITHUB_WORKSPACE\" || status=1\n          python -I -m runner plan --code \"$GITHUB_WORKSPACE\" || status=1\n          exit \"$status\"\n        working-directory: ${{ runner.temp }}\n        env:\n          PYTHONSAFEPATH: \"1\"\n          # The job's own token: for the push of the record branch, and nothing else.\n          SEAM_RECORD_TOKEN: ${{ github.token }}\n          ",
    {
     "model": "FEDERATION_0"
    },
    ": ${{ vars.",
    {
     "model": "VARIABLE_FEDERATION_0"
    },
    " }}\n          ",
    {
     "model": "FEDERATION_1"
    },
    ": ${{ vars.",
    {
     "model": "VARIABLE_FEDERATION_1"
    },
    " }}\n          ",
    {
     "model": "FEDERATION_2"
    },
    ": ${{ vars.",
    {
     "model": "VARIABLE_FEDERATION_2"
    },
    " }}\n          ",
    {
     "model": "WORKSPACE"
    },
    ": ${{ vars.",
    {
     "model": "VARIABLE_WORKSPACE"
    },
    " }}\n\n  # The check run looks at a proposed change. It starts with the stage Changes.\n  check:\n    if: github.event_name == 'pull_request'\n    runs-on: ubuntu-24.04\n    timeout-minutes: 30\n    permissions:\n      contents: read\n    steps:\n      - run: echo \"Nothing to check yet.\"\n"
   ]
  }
 }
};
