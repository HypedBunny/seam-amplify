# Spec Delta

## Purpose

How Seam protects the person and the platform when the owner asks for a change in free text.

## ADDED Requirements

### Requirement: A request is screened before any spend
Seam SHALL refuse a request that holds the marks of the request frame in any case, a control character, a zero-width or bidirectional character, or something that looks like a secret. Seam SHALL refuse it before it claims a job, and SHALL send nothing to the AI agent.

#### Scenario: A request that holds a mark
- **WHEN** the owner sends a request that holds the end mark of the request frame
- **THEN** the page says "Seam did not start this change", and no job, no cap and no change of the month is used

#### Scenario: A request that holds a secret
- **WHEN** the owner sends a request that holds an AWS access key id
- **THEN** Seam refuses it, and the history says "Seam stopped a requested change: secrets." without the request

### Requirement: A request is checked by Amazon Nova, and a failed check starts nothing
Seam SHALL ask Amazon Nova Lite once, with the request as data, whether the request is safe. Seam SHALL refuse on "refuse". Seam SHALL start nothing when the call fails, when the answer is not the expected JSON, or when the check is not set up. A refusal or a failed check SHALL NOT count as one of the changes of the month and SHALL NOT use a cap.

#### Scenario: Nova refuses
- **WHEN** Nova answers "refuse" in the category "exfiltration"
- **THEN** Seam says that it did not start the change and that nothing was sent to the AI agent, and it claims no job

#### Scenario: The answer is broken
- **WHEN** Nova answers with words that are not the JSON
- **THEN** Seam says "Seam could not check this request just now. Nothing was sent. Try again in a minute."

### Requirement: The result is checked before the pull request
Seam SHALL refuse a result that adds or changes a file that holds secrets, adds an install hook, holds something that looks like a secret, or holds code that loads and runs code from outside the repository. Seam SHALL open no pull request for it, and the cost already spent SHALL stay counted.

#### Scenario: A result with an install hook
- **WHEN** the agent's result changes a `package.json` with a `postinstall` script
- **THEN** Seam opens no pull request and the change says why

### Requirement: The request is shown as plain words
Seam SHALL show the request in an issue and in a pull request with no mention, no HTML, no link, no image, no issue reference and no HTML entity that the host would act on.

#### Scenario: A request with a mention and HTML
- **WHEN** the request holds "@everyone" and an image tag
- **THEN** the issue and the pull request show them as plain words that notify nobody
