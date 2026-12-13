# AWS Setup Guide (Remaining User Steps & Security Boundary)

This project prepares all AWS EC2, Security Group, IAM, and AWS Lambda code/scripts **without** requiring or storing your AWS credentials.

## 1. Exact AWS Resources Required
1. **1x IAM User or IAM Role (Least Privilege)** — attach `aws/iam-policy-least-privilege.json` (never use AWS root user credentials).
2. **1x EC2 Security Group** — inbound TCP `22` restricted to `<YOUR_IP>/32`, inbound TCP `3000` restricted to trusted IP/CIDR (for the deployed application UI + `/api` proxy).
3. **1x EC2 Instance** (`t2.micro` or `t3.micro`, Ubuntu 24.04 LTS) — pass `aws/ec2-user-data.sh` at launch or deploy later via Jenkins `aws/deploy-ec2.sh`.
4. **1x AWS Lambda Function** (`hybrid-cloud-public-health`, Node.js 20.x runtime, handler `index.handler`) + Function URL or HTTP API Gateway route pointing to `/health`.

## 2. IAM Permissions Required
See [iam-policy-least-privilege.json](../aws/iam-policy-least-privilege.json):
- `ec2:DescribeInstances`, `ec2:DescribeInstanceStatus`, `ec2:DescribeSecurityGroups`
- `ec2:AuthorizeSecurityGroupIngress`, `ec2:RevokeSecurityGroupIngress`
- `lambda:GetFunction`, `lambda:UpdateFunctionCode`, `lambda:UpdateFunctionConfiguration`, `lambda:InvokeFunction` (scoped to `hybrid-cloud-*`)

## 3. Estimated Costs
- **EC2 `t2.micro` / `t3.micro`**: 750 hours/month Free Tier eligible for 12 months on new AWS accounts; ~$8–$10/month afterwards if left running 24/7 (stop the instance when not demonstrating to stay near $0).
- **AWS Lambda**: 1,000,000 requests/month Always Free Tier (~$0.00 for assignment testing).
- **EBS / Data Transfer**: Negligible for health-check traffic (<1 GB/month Free Tier).

## 4. Exact Steps You Must Perform Yourself
1. Sign in to the AWS Console and create a **least-privilege IAM user** using `aws/iam-policy-least-privilege.json`; generate an Access Key pair for CLI/Jenkins use.
2. Create an **EC2 Security Group** with TCP `22` allowed ONLY from your public IP (`/32`) and TCP `5000` allowed from your IP/CIDR.
3. Launch an **Ubuntu 24.04 `t2.micro` / `t3.micro` EC2 instance** using that Security Group and your key pair (optionally pasting `aws/ec2-user-data.sh` into User Data).
4. Create an **AWS Lambda function** (`hybrid-cloud-public-health`, Node.js 20.x), upload `aws-lambda/dist/hybrid-cloud-lambda.zip`, and enable a Function URL (or API Gateway endpoint).
5. Enter the resulting values securely:
   - In backend `.env` (for local dashboard monitoring):
     - `AWS_REGION=us-east-1`
     - `EC2_INSTANCE_ID=i-...`
     - `AWS_SECURITY_GROUP_ID=sg-...`
     - `AWS_LAMBDA_FUNCTION_NAME=hybrid-cloud-public-health`
     - `PUBLIC_CLOUD_HEALTH_URL=https://<your-lambda-function-url>/health`
     - `PUBLIC_APP_URL=http://<your-ec2-public-ip>:3000`
     - `AWS_ACCESS_KEY_ID=...` and `AWS_SECRET_ACCESS_KEY=...` (in `.env` or AWS CLI profile, never committed to Git)
   - In Jenkins Credentials (for CI/CD `PUBLIC` deployment):
     - `aws-access-key-id`, `aws-secret-access-key`, `aws-ec2-host`, `aws-ec2-ssh-key`
6. Trigger Jenkins with `DEPLOYMENT_TARGET=PUBLIC` and `APPROVE_AWS_DEPLOY=true`.
