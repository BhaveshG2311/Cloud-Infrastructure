const os = require('os');
const express = require('express');
const { getConfig, saveConfig } = require('../config/store');
const {
  validateHttpUrl,
  validatePort,
  validateSafeIdentifier
} = require('../utils/validation');
const { getCloudStatuses, checkEndpoint } = require('../services/cloudMonitor');
const { getLocalHostInfo, getMonitoringSnapshot } = require('../services/monitoringService');
const { getDockerStatus, performContainerAction, getContainerLogs } = require('../services/dockerService');
const { getK8sStatus, listManifests, applyManifests } = require('../services/k8sService');
const { getJenkinsStatus, getBuildLogs } = require('../services/jenkinsService');
const firewallService = require('../services/firewallService');
const hypervisors = require('../services/hypervisors');
const awsService = require('../services/awsService');
const deploymentService = require('../services/deploymentService');

const router = express.Router();

router.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'hybrid-cloud-backend',
    deploymentEnv: process.env.DEPLOYMENT_ENV || 'CONTROL_PLANE',
    timestamp: new Date().toISOString()
  });
});

router.get('/app-info', (_req, res) => {
  const config = getConfig();
  res.json({
    service: 'hybrid-cloud-application',
    deploymentEnv: process.env.DEPLOYMENT_ENV || 'CONTROL_PLANE',
    hostname: os.hostname(),
    platform: os.platform(),
    privateCloudUrl: config.privateCloudUrl || null,
    publicCloudHealthUrl: config.publicCloudHealthUrl || null,
    timestamp: new Date().toISOString()
  });
});

// Cloud connectivity & server monitoring
router.get('/cloud-status', async (_req, res) => {
  const statuses = await getCloudStatuses();
  res.json(statuses);
});

router.post('/cloud/verify', async (req, res) => {
  const config = getConfig();
  const target = String(req.body?.target || '').toLowerCase();
  let url = req.body?.url;
  let appendHealthPath = false;
  let name = 'Custom Endpoint';

  if (target === 'private') {
    url = url || config.privateCloudUrl;
    appendHealthPath = true;
    name = 'Private Cloud';
  } else if (target === 'public') {
    url = url || config.publicCloudHealthUrl;
    name = 'Public Cloud';
  }

  const urlCheck = validateHttpUrl(url, { allowEmpty: false });
  if (!urlCheck.valid) {
    return res.status(400).json({ error: urlCheck.error });
  }

  const result = await checkEndpoint(name, urlCheck.value, {
    timeoutMs: config.healthTimeoutMs,
    appendHealthPath
  });
  return res.json(result);
});

router.get('/server-info', (_req, res) => {
  res.json(getLocalHostInfo());
});

router.get('/monitoring', async (_req, res) => {
  const snapshot = await getMonitoringSnapshot();
  res.json(snapshot);
});

// Configuration management (non-secret runtime config only)
router.get('/config', (_req, res) => {
  const config = getConfig();
  res.json({
    ...config,
    jenkinsCredentialsConfigured: Boolean(process.env.JENKINS_USER && process.env.JENKINS_API_TOKEN),
    awsCredentialsConfigured: awsService.hasAwsCredentials().configured
  });
});

router.put('/config', (req, res) => {
  const body = req.body || {};
  if (body.awsAccessKeyId || body.awsSecretAccessKey || body.awsSessionToken) {
    return res.status(400).json({
      error: 'Security policy: AWS credentials must never be submitted through API config or stored in JSON. Configure them via environment variables or Jenkins credentials.'
    });
  }

  const patch = {};
  if (body.privateCloudUrl !== undefined) {
    const check = validateHttpUrl(body.privateCloudUrl, { allowEmpty: true });
    if (!check.valid) return res.status(400).json({ error: `privateCloudUrl: ${check.error}` });
    patch.privateCloudUrl = check.value;
  }
  if (body.privateAppUrl !== undefined) {
    const check = validateHttpUrl(body.privateAppUrl, { allowEmpty: true });
    if (!check.valid) return res.status(400).json({ error: `privateAppUrl: ${check.error}` });
    patch.privateAppUrl = check.value;
  }
  if (body.publicCloudHealthUrl !== undefined) {
    const check = validateHttpUrl(body.publicCloudHealthUrl, { allowEmpty: true });
    if (!check.valid) return res.status(400).json({ error: `publicCloudHealthUrl: ${check.error}` });
    patch.publicCloudHealthUrl = check.value;
  }
  if (body.publicAppUrl !== undefined) {
    const check = validateHttpUrl(body.publicAppUrl, { allowEmpty: true });
    if (!check.valid) return res.status(400).json({ error: `publicAppUrl: ${check.error}` });
    patch.publicAppUrl = check.value;
  }
  if (body.jenkinsUrl !== undefined) {
    const check = validateHttpUrl(body.jenkinsUrl, { allowEmpty: true });
    if (!check.valid) return res.status(400).json({ error: `jenkinsUrl: ${check.error}` });
    patch.jenkinsUrl = check.value;
  }
  if (body.jenkinsJob !== undefined) {
    const job = String(body.jenkinsJob).trim();
    if (!job || !validateSafeIdentifier(job)) {
      return res.status(400).json({ error: 'Invalid jenkinsJob name' });
    }
    patch.jenkinsJob = job;
  }
  if (body.healthTimeoutMs !== undefined) {
    const t = Number(body.healthTimeoutMs);
    if (!Number.isFinite(t) || t < 500 || t > 30000) {
      return res.status(400).json({ error: 'healthTimeoutMs must be between 500 and 30000' });
    }
    patch.healthTimeoutMs = Math.round(t);
  }
  if (body.k8sNamespace !== undefined) {
    const ns = String(body.k8sNamespace).trim();
    if (!validateSafeIdentifier(ns)) {
      return res.status(400).json({ error: 'Invalid Kubernetes namespace' });
    }
    patch.k8sNamespace = ns;
  }
  if (body.aws && typeof body.aws === 'object') {
    patch.aws = {};
    if (body.aws.region !== undefined) patch.aws.region = String(body.aws.region).trim();
    if (body.aws.ec2InstanceId !== undefined) patch.aws.ec2InstanceId = String(body.aws.ec2InstanceId).trim();
    if (body.aws.securityGroupId !== undefined) patch.aws.securityGroupId = String(body.aws.securityGroupId).trim();
    if (body.aws.lambdaFunctionName !== undefined) patch.aws.lambdaFunctionName = String(body.aws.lambdaFunctionName).trim();
  }

  const saved = saveConfig(patch);
  return res.json(saved);
});

// Deployments & Jenkins CI/CD
router.get('/deployments', async (_req, res) => {
  const deployments = await deploymentService.syncAllActiveDeployments();
  res.json({ deployments });
});

router.post('/deployments', async (req, res) => {
  const result = await deploymentService.createDeployment(req.body);
  if (!result.ok) {
    return res.status(result.statusCode || 503).json(result);
  }
  return res.status(202).json(result);
});

router.post('/deployments/:id/sync', async (req, res) => {
  const result = await deploymentService.syncDeploymentById(req.params.id);
  if (!result.ok) return res.status(result.statusCode || 404).json(result);
  return res.json(result);
});

router.get('/deployments/:id/logs', async (req, res) => {
  const record = deploymentService.getDeploymentById(req.params.id);
  if (!record) return res.status(404).json({ error: 'Deployment not found' });

  let jenkinsConsole = null;
  if (record.jenkinsBuildNumber) {
    const logRes = await getBuildLogs(record.jenkinsBuildNumber);
    if (logRes.ok) jenkinsConsole = logRes.logs;
  }
  return res.json({
    id: record.id,
    logs: record.logs || [],
    jenkinsConsole
  });
});

router.post('/deployments/:id/verify', async (req, res) => {
  const result = await deploymentService.verifyDeploymentHealth(req.params.id);
  if (!result.ok) return res.status(result.statusCode || 400).json(result);
  return res.json(result);
});

router.post('/deployments/webhook', (req, res) => {
  const expectedToken = process.env.JENKINS_WEBHOOK_TOKEN;
  if (expectedToken && req.headers['x-webhook-token'] !== expectedToken) {
    return res.status(401).json({ error: 'Invalid Jenkins webhook token' });
  }
  const updated = deploymentService.recordWebhookUpdate(req.body);
  return res.json({ ok: true, deployment: updated });
});

router.get('/jenkins/status', async (_req, res) => {
  const status = await getJenkinsStatus();
  res.json(status);
});

router.get('/jenkins/builds/:number/logs', async (req, res) => {
  const result = await getBuildLogs(req.params.number);
  if (!result.ok) return res.status(result.statusCode || 400).json(result);
  return res.json(result);
});

// Docker
router.get('/docker/status', async (_req, res) => {
  const status = await getDockerStatus();
  res.json(status);
});

router.post('/docker/containers/:id/action', async (req, res) => {
  const action = String(req.body?.action || '').toLowerCase();
  const result = await performContainerAction(req.params.id, action);
  if (!result.ok) return res.status(result.statusCode || 400).json(result);
  return res.json(result);
});

router.get('/docker/containers/:id/logs', async (req, res) => {
  const result = await getContainerLogs(req.params.id, req.query.tail);
  if (!result.ok) return res.status(result.statusCode || 400).json(result);
  return res.json(result);
});

// Kubernetes
router.get('/k8s/status', async (_req, res) => {
  const status = await getK8sStatus();
  res.json(status);
});

router.get('/k8s/manifests', (_req, res) => {
  res.json({ manifests: listManifests().map(({ name, content }) => ({ name, content })) });
});

router.post('/k8s/apply', async (req, res) => {
  const dryRun = req.body?.dryRun !== false;
  const confirm = Boolean(req.body?.confirm);
  const result = await applyManifests({ dryRun, confirm });
  if (!result.ok) return res.status(result.statusCode || 400).json(result);
  return res.json(result);
});

// Firewall & Security Rules
router.get('/firewall/rules', (_req, res) => {
  res.json({ rules: firewallService.listRules() });
});

router.post('/firewall/rules', (req, res) => {
  const result = firewallService.createRule(req.body || {});
  if (!result.ok) return res.status(result.statusCode || 400).json(result);
  return res.status(201).json(result);
});

router.put('/firewall/rules/:id', (req, res) => {
  const result = firewallService.updateRule(req.params.id, req.body || {});
  if (!result.ok) return res.status(result.statusCode || 400).json(result);
  return res.json(result);
});

router.delete('/firewall/rules/:id', (req, res) => {
  const result = firewallService.deleteRule(req.params.id);
  if (!result.ok) return res.status(result.statusCode || 404).json(result);
  return res.json(result);
});

router.post('/firewall/apply', async (req, res) => {
  const result = await firewallService.applyRules({
    dryRun: req.body?.dryRun !== false,
    confirm: Boolean(req.body?.confirm),
    forceConfirmDisruptive: Boolean(req.body?.forceConfirmDisruptive)
  });
  if (!result.ok) return res.status(result.statusCode || 400).json(result);
  return res.json(result);
});

// Hypervisors
router.get('/hypervisors', async (_req, res) => {
  const overview = await hypervisors.getHypervisorsOverview();
  res.json(overview);
});

router.post('/hypervisors/select', async (req, res) => {
  const result = await hypervisors.selectHypervisors(req.body || {});
  if (!result.ok) return res.status(result.statusCode || 400).json(result);
  return res.json(result);
});

router.post('/hypervisors/:driver/vms/:name/action', async (req, res) => {
  const driver = hypervisors.getDriver(req.params.driver);
  if (!driver) return res.status(404).json({ error: 'Unknown hypervisor driver' });
  if (!validateSafeIdentifier(req.params.name)) {
    return res.status(400).json({ error: 'Invalid VM name' });
  }
  const action = String(req.body?.action || '').toLowerCase();
  if (action === 'start' && driver.startVm) {
    const result = await driver.startVm(req.params.name);
    if (!result.ok) return res.status(result.statusCode || 500).json(result);
    return res.json(result);
  }
  if (action === 'stop' && driver.stopVm) {
    if (!req.body?.confirm) {
      return res.status(400).json({ error: 'Explicit confirm: true is required to stop a VM.' });
    }
    const result = await driver.stopVm(req.params.name, req.body?.mode);
    if (!result.ok) return res.status(result.statusCode || 500).json(result);
    return res.json(result);
  }
  return res.status(400).json({ error: `Action "${action}" not supported for driver "${req.params.driver}"` });
});

router.post('/hypervisors/virtualbox/vms/:name/port-forward', async (req, res) => {
  if (!validateSafeIdentifier(req.params.name)) {
    return res.status(400).json({ error: 'Invalid VM name' });
  }
  const hostPort = validatePort(req.body?.hostPort ?? 5001);
  const guestPort = validatePort(req.body?.guestPort ?? 5001);
  if (!hostPort.valid || !guestPort.valid || hostPort.ports.length !== 1 || guestPort.ports.length !== 1) {
    return res.status(400).json({ error: 'hostPort and guestPort must be single TCP/UDP ports (1-65535)' });
  }
  const ruleName = String(req.body?.ruleName || 'hybrid-private-node').trim();
  if (!validateSafeIdentifier(ruleName)) {
    return res.status(400).json({ error: 'Invalid ruleName' });
  }
  const vbox = hypervisors.getDriver('virtualbox');
  const result = await vbox.configurePortForward(req.params.name, {
    ruleName,
    protocol: req.body?.protocol || 'tcp',
    hostIp: req.body?.hostIp || '127.0.0.1',
    hostPort: hostPort.ports[0],
    guestPort: guestPort.ports[0]
  });
  if (!result.ok) return res.status(result.statusCode || 500).json(result);
  return res.json(result);
});

// AWS Readiness & Integration
router.get('/aws/status', async (_req, res) => {
  const status = await awsService.getAwsStatus();
  res.json(status);
});

router.post('/aws/lambda/package', async (_req, res) => {
  const result = await awsService.packageLambda();
  if (!result.ok) return res.status(result.statusCode || 500).json(result);
  return res.json(result);
});

module.exports = router;
