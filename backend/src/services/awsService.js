const fs = require('fs');
const path = require('path');
const { EC2Client, DescribeInstancesCommand, DescribeSecurityGroupsCommand } = require('@aws-sdk/client-ec2');
const { LambdaClient, GetFunctionCommand } = require('@aws-sdk/client-lambda');
const { getConfig } = require('../config/store');
const { safeExec } = require('../utils/exec');

function hasAwsCredentials() {
  const hasEnvKeys = Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
  const hasProfile = Boolean(process.env.AWS_PROFILE);
  return { hasEnvKeys, hasProfile, configured: hasEnvKeys || hasProfile };
}

function getAwsReadinessReport() {
  const config = getConfig();
  const creds = hasAwsReadinessDetails(config);
  return creds;
}

function hasAwsReadinessDetails(config) {
  const credStatus = hasAwsCredentials();
  const missingEnv = [];
  if (!credStatus.configured) {
    missingEnv.push('AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY');
  }
  if (!config.aws?.ec2InstanceId) missingEnv.push('EC2_INSTANCE_ID');
  if (!config.aws?.securityGroupId) missingEnv.push('AWS_SECURITY_GROUP_ID');

  const lambdaZipPath = path.resolve(__dirname, '../../../aws-lambda/dist/hybrid-cloud-lambda.zip');
  const lambdaPackageReady = fs.existsSync(lambdaZipPath);

  return {
    credentialsConfigured: credStatus.configured,
    authMode: credStatus.hasEnvKeys ? 'iam-env-keys' : credStatus.hasProfile ? 'aws-profile' : 'none',
    region: config.aws?.region || 'us-east-1',
    ec2InstanceId: config.aws?.ec2InstanceId || null,
    securityGroupId: config.aws?.securityGroupId || null,
    lambdaFunctionName: config.aws?.lambdaFunctionName || 'hybrid-cloud-public-health',
    lambdaPackageReady,
    lambdaPackagePath: lambdaPackageReady ? lambdaZipPath : null,
    missingConfiguration: missingEnv,
    requiredResources: [
      '1x AWS EC2 instance (e.g. t2.micro / t3.micro Ubuntu 24.04 LTS, Free Tier eligible where applicable)',
      '1x EC2 Security Group restricting SSH (22) to your IP/32 and app port (5000) to trusted CIDR',
      '1x AWS Lambda function (Node.js 20.x runtime) with Function URL or API Gateway HTTP API',
      '1x Dedicated least-privilege IAM user or OIDC/IAM role (never root credentials)'
    ],
    requiredIamActions: [
      'ec2:DescribeInstances',
      'ec2:DescribeInstanceStatus',
      'ec2:DescribeSecurityGroups',
      'ec2:AuthorizeSecurityGroupIngress',
      'ec2:RevokeSecurityGroupIngress',
      'lambda:GetFunction',
      'lambda:UpdateFunctionCode',
      'lambda:InvokeFunction'
    ],
    estimatedCostNote: 't2.micro/t3.micro (750 hrs/mo Free Tier for new accounts, ~$8-10/mo afterwards); Lambda 1M requests/mo Free Tier (~$0 for testing).'
  };
}

async function getAwsStatus() {
  const config = getConfig();
  const readiness = hasAwsReadinessDetails(config);

  if (!readiness.credentialsConfigured) {
    return {
      status: 'Credentials required',
      connected: false,
      readiness,
      ec2: { status: 'Blocked (AWS credentials not configured)', instance: null },
      lambda: { status: 'Blocked (AWS credentials not configured)', functionInfo: null },
      checkedAt: new Date().toISOString()
    };
  }

  const region = readiness.region;
  const ec2Client = new EC2Client({ region });
  const lambdaClient = new LambdaClient({ region });

  let ec2Result = { status: 'Not configured', instance: null };
  if (config.aws?.ec2InstanceId) {
    try {
      const resp = await ec2Client.send(
        new DescribeInstancesCommand({ InstanceIds: [config.aws.ec2InstanceId] })
      );
      const inst = resp.Reservations?.[0]?.Instances?.[0];
      ec2Result = inst
        ? {
            status: inst.State?.Name || 'unknown',
            instance: {
              instanceId: inst.InstanceId,
              instanceType: inst.InstanceType,
              state: inst.State?.Name,
              publicIpAddress: inst.PublicIpAddress || null,
              privateIpAddress: inst.PrivateIpAddress || null,
              launchTime: inst.LaunchTime
            }
          }
        : { status: 'Not found', instance: null };
    } catch (err) {
      ec2Result = { status: 'Error', error: err.message };
    }
  }

  let sgResult = null;
  if (config.aws?.securityGroupId) {
    try {
      const sgResp = await ec2Client.send(
        new DescribeSecurityGroupsCommand({ GroupIds: [config.aws.securityGroupId] })
      );
      const sg = sgResp.SecurityGroups?.[0];
      sgResult = sg ? { groupId: sg.GroupId, groupName: sg.GroupName, ingressCount: sg.IpPermissions?.length || 0 } : null;
    } catch (err) {
      sgResult = { error: err.message };
    }
  }

  let lambdaResult = { status: 'Not configured', functionInfo: null };
  if (config.aws?.lambdaFunctionName) {
    try {
      const fnResp = await lambdaClient.send(
        new GetFunctionCommand({ FunctionName: config.aws.lambdaFunctionName })
      );
      lambdaResult = {
        status: fnResp.Configuration?.State || 'Active',
        functionInfo: {
          functionName: fnResp.Configuration?.FunctionName,
          runtime: fnResp.Configuration?.Runtime,
          lastModified: fnResp.Configuration?.LastModified,
          codeSize: fnResp.Configuration?.CodeSize
        }
      };
    } catch (err) {
      lambdaResult = { status: 'Error', error: err.message };
    }
  }

  return {
    status: 'AWS Configured',
    connected: true,
    readiness,
    ec2: ec2Result,
    securityGroup: sgResult,
    lambda: lambdaResult,
    checkedAt: new Date().toISOString()
  };
}

async function packageLambda() {
  const scriptPath = path.resolve(__dirname, '../../../aws-lambda/package.mjs');
  if (!fs.existsSync(scriptPath)) {
    return { ok: false, statusCode: 404, error: 'aws-lambda/package.mjs not found' };
  }
  const res = await safeExec(process.execPath, [scriptPath], { timeout: 10000 });
  if (!res.ok) {
    return { ok: false, statusCode: 500, error: res.stderr || res.error || 'Lambda packaging failed' };
  }
  return {
    ok: true,
    output: res.stdout,
    zipPath: path.resolve(__dirname, '../../../aws-lambda/dist/hybrid-cloud-lambda.zip')
  };
}

module.exports = {
  hasAwsCredentials,
  getAwsReadinessReport,
  getAwsStatus,
  packageLambda
};
