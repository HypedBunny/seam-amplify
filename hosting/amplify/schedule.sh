#!/bin/sh
# The schedule that starts the control plane's alarm steps on AWS Amplify, which has no cron of its
# own: an Amazon EventBridge rule calls POST <url>/internal/tick through an API destination, whose
# connection sends the header `seam-tick` with a secret that only this script ever sees. Run it once
# for each environment, by the owner, with the AWS CLI signed in to Seam's account:
#
#   sh hosting/amplify/schedule.sh <environment> <https address of that environment> [rate]
#   sh hosting/amplify/schedule.sh preview https://preview-xxxx--seam.amplify.app "rate(15 minutes)"
#
# It makes a new secret each time, sets it in Amplify (SEAM_TICK_SECRET, a secret) and in the
# connection, so a deploy must follow for the app to know it (Amplify reads variables at deploy).
# Every step can run again. Nothing here names a person or an account: the account is the CLI's.
set -eu

env_name=${1:?the Amplify environment, for example preview}
address=${2:?the https address of that environment}
rate=${3:-rate(15 minutes)}
case "$address" in https://*) ;; *) echo "the address must start with https://" >&2; exit 2 ;; esac
case "$env_name" in *[!a-z0-9-]*|"") echo "the environment name is lowercase letters, digits and -" >&2; exit 2 ;; esac
address=${address%/}
name="seam-tick-$env_name"
region=${AWS_REGION:-eu-west-1}
export AWS_REGION="$region" AWS_AMPLIFY_TELEMETRY=0

secret=$(od -An -tx1 -N32 /dev/urandom | tr -d ' \n')
[ "${#secret}" -eq 64 ] || { echo "no random secret could be made" >&2; exit 1; }

# 1. The app's half: a secret in the environment.
printf %s "$secret" | aws amplifygen3 var set SEAM_TICK_SECRET --secret -e "$env_name" >/dev/null
echo "set SEAM_TICK_SECRET in $env_name (deploy again for the app to read it)"

# 2. The connection: the header and the secret, from a file only this user can read, deleted at once.
umask 077
spec=$(mktemp)
trap 'rm -f "$spec"' EXIT
# The AWS CLI on Windows reads a Windows path; Git Bash names the file in its own form.
spec_arg=$(cygpath -w "$spec" 2>/dev/null || printf %s "$spec")
# The User-Agent header: Amplify's managed firewall answers 403 to a request without one
# (NoUserAgentBlock, aws-amplify skill, firewall.md).
printf '{"AuthorizationType":"API_KEY","AuthParameters":{"ApiKeyAuthParameters":{"ApiKeyName":"seam-tick","ApiKeyValue":"%s"},"InvocationHttpParameters":{"HeaderParameters":[{"Key":"User-Agent","Value":"seam-tick-schedule","IsValueSecret":false}]}}}' "$secret" > "$spec"
if aws events describe-connection --name "$name" >/dev/null 2>&1; then
  aws events update-connection --name "$name" --cli-input-json "file://$spec_arg" >/dev/null
else
  aws events create-connection --name "$name" --cli-input-json "file://$spec_arg" >/dev/null
fi
rm -f "$spec"
unset secret
connection=$(aws events describe-connection --name "$name" --query ConnectionArn --output text)
echo "connection $name"

# 3. The API destination: POST to the tick route, at most one call a second.
if aws events describe-api-destination --name "$name" >/dev/null 2>&1; then
  aws events update-api-destination --name "$name" --connection-arn "$connection" --invocation-endpoint "$address/internal/tick" --http-method POST --invocation-rate-limit-per-second 1 >/dev/null
else
  aws events create-api-destination --name "$name" --connection-arn "$connection" --invocation-endpoint "$address/internal/tick" --http-method POST --invocation-rate-limit-per-second 1 >/dev/null
fi
destination=$(aws events describe-api-destination --name "$name" --query ApiDestinationArn --output text)
echo "API destination $name -> $address/internal/tick"

# 4. The role EventBridge takes to call it: that one destination, nothing else.
role="$name-invoker"
if ! aws iam get-role --role-name "$role" >/dev/null 2>&1; then
  aws iam create-role --role-name "$role" --tags Key=project,Value=seam \
    --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"events.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  sleep 10 # a new role takes a few seconds to be usable
fi
aws iam put-role-policy --role-name "$role" --policy-name invoke-tick \
  --policy-document "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"events:InvokeApiDestination\",\"Resource\":\"$destination\"}]}" >/dev/null
role_arn=$(aws iam get-role --role-name "$role" --query Role.Arn --output text)
echo "role $role"

# 5. The rule on the schedule, and its one target.
aws events put-rule --name "$name" --schedule-expression "$rate" --state ENABLED --tags Key=project,Value=seam \
  --description "Starts Seam's alarm steps on Amplify ($env_name)" >/dev/null
aws events put-targets --rule "$name" --targets "Id=tick,Arn=$destination,RoleArn=$role_arn" >/dev/null
echo "rule $name: $rate"
