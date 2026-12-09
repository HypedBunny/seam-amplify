# Proposal

## Why

The owner's request of 2026-12-09: add guardrails and protection against prompt injection to "Ask for a change", for the
safety of the person and of the platform. A request is free text. It goes to an AI agent that can write files, and its
words go into an issue and a pull request.

## What Changes

- **Before any spend**, Seam screens the request for free: the marks of the request frame, hidden characters, and secrets.
  Then Amazon Nova Lite checks the request once, through the Bedrock integration that "Explain this finding" uses.
  A refusal or a failed check claims nothing: it does not count as one of the 2 changes of the month, and it does not use a cap.
  If the check cannot run, Seam starts nothing.
- **Before the pull request**, the check of the agent's result also refuses secret files, install hooks, secrets, and code
  that loads and runs code from outside the repository.
- **In the issue and the pull request**, the request is shown with no mention, no HTML, no link, no image, no issue reference
  and no HTML entity that the host would act on.
- **The agent's role** has one more rule: no data to a host outside the repository, no secret, no backdoor, no install hook,
  and no weaker sign-in or access check.
- **The privacy page** says that a request also goes to Amazon Nova for the check.

## Not Changed

- The caps, the 2 changes a month, the consent box, and the way a result becomes a pull request.
- No new integration, no new IAM permission, no new dependency.
