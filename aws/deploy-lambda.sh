#!/usr/bin/env bash
set -euo pipefail

# Packages and deploys the AWS Lambda health endpoint using AWS CLI + IAM credentials.
# Requires: AWS_REGION, AWS_LAMBDA_FUNCTION_NAME, and valid AWS credentials in environment.

AWS_REGION="${AWS_REGION:-us-east-1}"
FUNCTION_NAME="${AWS_LAMBDA_FUNCTION_NAME:-hybrid-cloud-public-health}"
ZIP_PATH="aws-lambda/dist/hybrid-cloud-lambda.zip"

echo "[1/4] Verifying AWS credentials..."
aws sts get-caller-identity --region "${AWS_REGION}" >/dev/null

echo "[2/4] Packaging Lambda deployment ZIP..."
node aws-lambda/package.mjs

echo "[3/4] Updating Lambda function code (${FUNCTION_NAME})..."
aws lambda update-function-code \
  --region "${AWS_REGION}" \
  --function-name "${FUNCTION_NAME}" \
  --zip-file "fileb://${ZIP_PATH}"

echo "[4/4] Waiting for function update & invoking health check..."
aws lambda wait function-updated --region "${AWS_REGION}" --function-name "${FUNCTION_NAME}"
aws lambda invoke \
  --region "${AWS_REGION}" \
  --function-name "${FUNCTION_NAME}" \
  --payload '{"rawPath":"/health"}' \
  /tmp/lambda-health-out.json >/dev/null
cat /tmp/lambda-health-out.json
echo ""
