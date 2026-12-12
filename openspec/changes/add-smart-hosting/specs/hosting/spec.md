# Spec Delta

## ADDED Requirements

### Requirement: Seam finds the website where it is
Seam SHALL find a website at the top of the repository, in a folder that a host serves, or as one package of a monorepo, before it says that it found none.

#### Scenario: A built site in public/
- **WHEN** the repository has no package.json and its page is public/index.html
- **THEN** Seam hosts public/ as a static site

#### Scenario: A monorepo
- **WHEN** the website is one workspace package of several
- **THEN** Seam builds that package from the top and serves its output

### Requirement: Hosting settings do not change the repository
Seam SHALL keep the build settings and the fallback page itself, and SHALL change a repository only through a pull request that an owner or admin approves.

### Requirement: The operator hears of a support request
Seam SHALL keep each "Request professional support" and SHALL send it to the operator, again on the next tick if a send failed.

### Requirement: A custom domain shows its DNS records
Seam SHALL show the DNS records that a custom domain needs in plain words, and SHALL show when the domain works.
