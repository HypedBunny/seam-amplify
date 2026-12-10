#!/bin/sh
# The roles of the hosting beta (SEAM-HOST-1). Run once for each environment of Seam, by the owner, with
# the AWS CLI signed in to Seam's account:
#
#   sh hosting/amplify/hosting-roles.sh <environment of seam>      # preview first, then production
#
# It makes, or brings up to date, two roles. Every step can run again.
#   seam-hosted-apps        the role of every environment of every hosted app (seam-hosted-*): build and
#                           run-time logs, the cache, and a backend of its own. Apps stay in SCOPED mode,
#                           so each deployment reaches only its own app.
#   seam-control-<env>      the role of Seam's own environment, in FULL mode: what the SCOPED session
#                           policy gave Seam before (logs, cache, the two Bedrock models, its backend),
#                           plus the hosting calls on apps named seam-hosted-* only, the metrics, and
#                           passing seam-hosted-apps to Amplify.
# Then it gives Seam's environment that role in FULL mode. It reaches the next deployment only.
#
# Way back: aws amplifygen3 env edit --app seam --env <env> --role-permissions-mode scoped \
#   --role-arn <the role it had, printed below>; then deploy again.
set -eu
env_name=${1:?the environment of seam, for example preview}
case "$env_name" in preview|production) ;; *) echo "the environment is preview or production" >&2; exit 2 ;; esac
region=${AWS_REGION:-eu-west-1}
account=$(aws sts get-caller-identity --query Account --output text)
hosted=seam-hosted-apps
control=seam-control-$env_name
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

echo "Seam's $env_name role now: $(aws amplifygen3 env get --app seam -e "$env_name" --query EnvironmentRoleArn --output text)"

role() { # name, trust file, policy file
  if aws iam get-role --role-name "$1" >/dev/null 2>&1; then
    aws iam update-assume-role-policy --role-name "$1" --policy-document "$(cat "$2")"
  else
    aws iam create-role --role-name "$1" --assume-role-policy-document "$(cat "$2")" --tags Key=seam,Value=hosting-beta >/dev/null
  fi
  aws iam put-role-policy --role-name "$1" --policy-name seam --policy-document "$(cat "$3")"
  echo "role $1 is ready"
}

cat > "$tmp/hosted-trust.json" <<EOF
{"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Principal": {"Service": "amplifygen3.amazonaws.com"}, "Action": "sts:AssumeRole",
  "Condition": {"StringEquals": {"aws:SourceAccount": "$account"}, "ArnLike": {"aws:SourceArn": "arn:aws:amplifygen3:$region:$account:app/seam-hosted-*/environment/*"}}}]}
EOF
cat > "$tmp/hosted.json" <<EOF
{"Version": "2012-10-17", "Statement": [
  {"Sid": "Logs", "Effect": "Allow", "Action": ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"],
   "Resource": "arn:aws:logs:$region:$account:log-group:/aws/amplifygen3/seam-hosted-*"},
  {"Sid": "Cache", "Effect": "Allow", "Action": ["amplifygen3:StartCacheRevalidation", "amplifygen3:ResetCache"],
   "Resource": "arn:aws:amplifygen3:$region:$account:app/seam-hosted-*/environment/*/deployment/*"},
  {"Sid": "Backend", "Effect": "Allow", "Action": "amplifygen3:Connect",
   "Resource": "arn:aws:amplifygen3:$region:$account:app/seam-hosted-*/environment/*/branch/*", "Condition": {"StringEquals": {"aws:ResourceAccount": "$account"}}},
  {"Sid": "BackendToken", "Effect": "Allow", "Action": "signin:CreateOAuth2Token", "Resource": "arn:aws:signin:$region:$account:service-principal/amplifygen3.amazonaws.com"}
]}
EOF
role "$hosted" "$tmp/hosted-trust.json" "$tmp/hosted.json"

cat > "$tmp/control-trust.json" <<EOF
{"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Principal": {"Service": "amplifygen3.amazonaws.com"}, "Action": "sts:AssumeRole",
  "Condition": {"StringEquals": {"aws:SourceAccount": "$account", "aws:SourceArn": "arn:aws:amplifygen3:$region:$account:app/seam/environment/$env_name"}}}]}
EOF
nova='"arn:aws:bedrock:*::foundation-model/amazon.nova-2-lite-v1:0", "arn:aws:bedrock:*::foundation-model/amazon.nova-lite-v1:0", "arn:aws:bedrock:'"$region"':*:inference-profile/eu.amazon.nova-2-lite-v1:0", "arn:aws:bedrock:'"$region"':*:inference-profile/eu.amazon.nova-lite-v1:0"'
cat > "$tmp/control.json" <<EOF
{"Version": "2012-10-17", "Statement": [
  {"Sid": "Logs", "Effect": "Allow", "Action": ["logs:CreateLogStream", "logs:CreateLogGroup", "logs:DescribeLogGroups", "logs:PutLogEvents"], "Resource": "*"},
  {"Sid": "Cache", "Effect": "Allow", "Action": ["amplifygen3:StartCacheRevalidation", "amplifygen3:ResetCache"],
   "Resource": "arn:aws:amplifygen3:$region:$account:app/seam/environment/$env_name/deployment/*"},
  {"Sid": "BedrockRead", "Effect": "Allow", "Action": ["bedrock:GetFoundationModel", "bedrock:GetFoundationModelAvailability", "bedrock:ListFoundationModels", "bedrock:ListInferenceProfiles"], "Resource": "*"},
  {"Sid": "Bedrock", "Effect": "Allow", "Action": ["bedrock:GetInferenceProfile", "bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"], "Resource": [$nova]},
  {"Sid": "Backend", "Effect": "Allow", "Action": "amplifygen3:Connect",
   "Resource": "arn:aws:amplifygen3:$region:$account:app/seam/environment/$env_name/branch/*", "Condition": {"StringEquals": {"aws:ResourceAccount": "$account"}}},
  {"Sid": "BackendToken", "Effect": "Allow", "Action": "signin:CreateOAuth2Token", "Resource": "arn:aws:signin:*:*:service-principal/amplifygen3.amazonaws.com"},
  {"Sid": "HostedApps", "Effect": "Allow", "Action": "amplifygen3:*",
   "Resource": ["arn:aws:amplifygen3:$region:$account:app/seam-hosted-*", "arn:aws:amplifygen3:$region:$account:app/seam-hosted-*/*"]},
  {"Sid": "HostedUploads", "Effect": "Allow", "Action": ["amplifygen3:CreateSourceUpload", "amplifygen3:GetSourceUpload"], "Resource": "*"},
  {"Sid": "HostedRole", "Effect": "Allow", "Action": "iam:PassRole", "Resource": "arn:aws:iam::$account:role/$hosted",
   "Condition": {"StringEquals": {"iam:PassedToService": "amplifygen3.amazonaws.com"}}},
  {"Sid": "HostedMetrics", "Effect": "Allow", "Action": ["cloudwatch:GetMetricData", "cloudwatch:ListMetrics"], "Resource": "*"}
]}
EOF
role "$control" "$tmp/control-trust.json" "$tmp/control.json"

aws amplifygen3 env edit --app seam --env "$env_name" --role-arn "arn:aws:iam::$account:role/$control" --role-permissions-mode full >/dev/null
echo "Seam's $env_name environment uses $control in FULL mode from its next deployment"
