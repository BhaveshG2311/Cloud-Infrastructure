#!/usr/bin/env bash
set -euo pipefail

# Least-privilege EC2 Security Group rule helper.
# Never opens administrative ports (22/3389) to 0.0.0.0/0.

AWS_REGION="${AWS_REGION:-us-east-1}"
SG_ID="${AWS_SECURITY_GROUP_ID:?Set AWS_SECURITY_GROUP_ID}"
PORT="${1:?Usage: $0 <port> <tcp|udp> <cidr> [allow|revoke]}"
PROTO="${2:-tcp}"
CIDR="${3:?Usage: $0 <port> <tcp|udp> <cidr> [allow|revoke]}"
MODE="${4:-allow}"

if [[ "${CIDR}" == "0.0.0.0/0" && ( "${PORT}" == "22" || "${PORT}" == "3389" ) ]]; then
  echo "BLOCKED: Least-privilege policy refuses 0.0.0.0/0 for administrative port ${PORT}."
  exit 1
fi

if [[ "${MODE}" == "revoke" ]]; then
  aws ec2 revoke-security-group-ingress \
    --region "${AWS_REGION}" \
    --group-id "${SG_ID}" \
    --protocol "${PROTO}" \
    --port "${PORT}" \
    --cidr "${CIDR}"
else
  aws ec2 authorize-security-group-ingress \
    --region "${AWS_REGION}" \
    --group-id "${SG_ID}" \
    --protocol "${PROTO}" \
    --port "${PORT}" \
    --cidr "${CIDR}"
fi
