# Design: the hosting beta

## The shared account (the main risk)

The free Basic plan's allowances are for the whole AWS account (Amplify user guide, "Pricing and spend limits" and
"Quotas for AWS Amplify Gen 3", read 10 Dec 2026): 5 vCPU-hours of compute (builds included), 400 GB-hours of memory,
1 million CDN requests, 100 GB of data out, and at most 2 backends. When one runs out, Amplify stops serving the
account's sites or pauses its server compute. Seam itself runs in this account and must stay up through judging.

- Seam reads the whole account's use from CloudWatch every hour and pauses every hosted app at 80% of any allowance.
- At most 2 hosted apps at a time, and at most 1 with a database (Seam has the other backend).
- Seam's own use on 10 Dec (10 days): 0.36 vCPU-hours, 7,069 requests, 0.49 GB out, 123 instance-hours. Memory is
  the tightest allowance, so a server-rendered hosted app can trip the guard late in a month. A static site uses no
  compute.

## The cost estimate

Pro plan overage rates: $0.12 a vCPU-hour, $0.0159 a GB-hour, $0.10 a BCU-hour. Data out and requests have no rate.
Builds are not in the metrics: Seam prices them as 2 vCPU and 4 GB for their length (an assumption, marked in code).
Memory is the peak memory times the hours an instance was up.

## Pause

Access control needs an IAM Identity Center instance in the app's account, and this account has none. So a pause
deploys a one-page static site in the app's place. It takes effect at the next tick (at most 5 minutes).

## Way back

- The code: revert the merge on `main`; a push deploys production again.
- Seam's role: `aws amplifygen3 env edit --app seam --env production --role-permissions-mode scoped --role-arn
  <the role it had: hosting-roles.sh prints it>`, then deploy again.
- Migration 12 only adds two tables. Code before it ignores them.
