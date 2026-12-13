const crypto = require('crypto');
const { getDeployments, saveDeployments, getConfig } = require('../config/store');
const { validateDeploymentRequest } = require('../utils/validation');
const { triggerBuild, inspectQueueItem, inspectBuild } = require('./jenkinsService');
const { checkEndpoint } = require('./cloudMonitor');
const { hasAwsCredentials } = require('./awsService');

const ACTIVE_STATUSES = new Set(['queued-in-jenkins', 'building', 'verifying']);

function listDeployments() {
  return getDeployments();
}

function getDeploymentById(id) {
  return getDeployments().find((d) => d.id === id) || null;
}

async function verifyAppUrl(url, timeoutMs = 4000) {
  if (!url) {
    return {
      reachable: false,
      error: 'No target application URL configured (set Private App URL or Public App URL in Configuration).'
    };
  }
  const cleanUrl = url.replace(/\/+$/, '');
  const [rootCheck, apiCheck] = await Promise.all([
    checkEndpoint('Deployed App UI', `${cleanUrl}/`, { timeoutMs, appendHealthPath: false }),
    checkEndpoint('Deployed App API', `${cleanUrl}/api/health`, { timeoutMs, appendHealthPath: false })
  ]);

  const reachable = Boolean(rootCheck.reachable && apiCheck.reachable);
  return {
    reachable,
    url: cleanUrl,
    rootCheck,
    apiCheck,
    error: reachable
      ? null
      : (apiCheck.error || rootCheck.error || `HTTP verification failed (UI=${rootCheck.status}, API=${apiCheck.status})`)
  };
}

async function createDeployment(body) {
  const validation = validateDeploymentRequest(body);
  if (!validation.valid) {
    return { ok: false, statusCode: 400, error: validation.error };
  }

  const { target, hypervisor, notes, approveAwsDeploy } = validation.value;
  const config = getConfig();
  const id = `dep-${crypto.randomBytes(4).toString('hex')}`;
  const createdAt = new Date().toISOString();
  const candidateAppUrl = target === 'PRIVATE' ? (config.privateAppUrl || '') : (config.publicAppUrl || '');

  const logs = [
    `[${createdAt}] Deployment ${id} requested for target=${target}, hypervisor=${hypervisor}`,
    `[${createdAt}] Policy check: Direct manual deployment disabled; routing through Jenkins CI/CD pipeline.`
  ];

  if (target === 'PUBLIC') {
    const awsCreds = hasAwsCredentials();
    logs.push(
      `[${new Date().toISOString()}] AWS boundary check: credentialsConfigured=${awsCreds.configured}, approveAwsDeploy=${approveAwsDeploy}`
    );
  }

  const jenkinsResult = await triggerBuild({ target, hypervisor, approveAwsDeploy });

  if (!jenkinsResult.ok) {
    logs.push(`[${new Date().toISOString()}] Jenkins trigger blocked/failed: ${jenkinsResult.error}`);
    const record = {
      id,
      target,
      hypervisor,
      notes,
      approveAwsDeploy,
      status: 'blocked-cicd-unavailable',
      pipelineStatus: 'Not triggered',
      stages: [],
      jenkinsQueueUrl: null,
      jenkinsBuildNumber: null,
      jenkinsBuildUrl: null,
      candidateAppUrl: candidateAppUrl || null,
      deployedUrl: null,
      healthVerified: false,
      error: jenkinsResult.error,
      logs,
      createdAt,
      updatedAt: new Date().toISOString()
    };
    const all = getDeployments();
    all.unshift(record);
    saveDeployments(all);

    return {
      ok: false,
      statusCode: jenkinsResult.statusCode || 503,
      error: jenkinsResult.error,
      deployment: record
    };
  }

  logs.push(`[${new Date().toISOString()}] Jenkins pipeline queued: ${jenkinsResult.jobName}`);
  if (jenkinsResult.queueLocation) {
    logs.push(`[${new Date().toISOString()}] Jenkins queue item: ${jenkinsResult.queueLocation}`);
  }

  const record = {
    id,
    target,
    hypervisor,
    notes,
    approveAwsDeploy,
    status: 'queued-in-jenkins',
    pipelineStatus: 'Queued',
    stages: [],
    jenkinsQueueUrl: jenkinsResult.queueLocation,
    jenkinsBuildNumber: null,
    jenkinsBuildUrl: null,
    candidateAppUrl: candidateAppUrl || null,
    deployedUrl: null,
    healthVerified: false,
    logs,
    createdAt,
    updatedAt: new Date().toISOString()
  };

  const all = getDeployments();
  all.unshift(record);
  saveDeployments(all);

  return { ok: true, deployment: record };
}

async function syncSingleRecord(record, config) {
  if (!record || !ACTIVE_STATUSES.has(record.status)) {
    return record;
  }

  const now = new Date().toISOString();
  const logs = [...(record.logs || [])];
  const appendLog = (msg) => {
    const line = `[${now}] ${msg}`;
    if (!logs.includes(line) && logs[logs.length - 1]?.slice(27) !== msg) {
      logs.push(line);
    }
  };

  // Step 1: Resolve queue item -> build number
  if (!record.jenkinsBuildNumber && record.jenkinsQueueUrl) {
    const q = await inspectQueueItem(record.jenkinsQueueUrl);
    if (q.ok) {
      if (q.cancelled) {
        record.status = 'failed';
        record.pipelineStatus = 'Cancelled in Jenkins queue';
        record.deployedUrl = null;
        record.healthVerified = false;
        appendLog('Build was cancelled in Jenkins queue.');
        record.logs = logs.slice(-100);
        record.updatedAt = now;
        return record;
      }
      if (q.buildNumber) {
        record.jenkinsBuildNumber = q.buildNumber;
        record.jenkinsBuildUrl = q.buildUrl || record.jenkinsBuildUrl;
        record.status = 'building';
        record.pipelineStatus = `Building #${q.buildNumber}`;
        appendLog(`Jenkins assigned build #${q.buildNumber}`);
      } else if (q.why) {
        record.pipelineStatus = `Queued: ${q.why}`;
      }
    }
  }

  // Step 2: Inspect running/finished build
  if (record.jenkinsBuildNumber) {
    const bRes = await inspectBuild(record.jenkinsBuildNumber);
    if (bRes.ok && bRes.build) {
      const b = bRes.build;
      if (b.url) record.jenkinsBuildUrl = b.url;
      if (Array.isArray(bRes.stages) && bRes.stages.length > 0) {
        record.stages = bRes.stages;
      }

      if (b.building) {
        record.status = 'building';
        record.pipelineStatus = `Running #${b.number}`;
      } else if (b.result) {
        const desc = String(b.description || '');
        const stoppedAtAws =
          desc.toLowerCase().includes('aws approval boundary') ||
          (record.target === 'PUBLIC' && !record.approveAwsDeploy && b.result === 'SUCCESS');

        if (stoppedAtAws || b.result === 'UNSTABLE') {
          record.status = 'stopped-at-aws-boundary';
          record.pipelineStatus = `Stopped at AWS boundary (${b.result})`;
          record.deployedUrl = null;
          record.healthVerified = false;
          appendLog('Pipeline stopped at AWS credentials/approval boundary. No AWS resources modified.');
        } else if (b.result !== 'SUCCESS') {
          record.status = 'failed';
          record.pipelineStatus = `Jenkins ${b.result}`;
          record.deployedUrl = null;
          record.healthVerified = false;
          appendLog(`Jenkins build #${b.number} ended with ${b.result}.`);
        } else {
          // Jenkins succeeded -> independently verify the actual deployed application URL!
          const targetUrl = record.candidateAppUrl || (record.target === 'PRIVATE' ? config.privateAppUrl : config.publicAppUrl);
          const check = await verifyAppUrl(targetUrl, config.healthTimeoutMs || 4000);
          record.lastHealthCheck = check;

          if (check.reachable) {
            record.status = 'deployed';
            record.pipelineStatus = 'Deployed & Verified';
            record.deployedUrl = check.url;
            record.healthVerified = true;
            record.error = null;
            appendLog(`Deployment verified live at ${check.url}`);
          } else {
            record.status = 'verification-failed';
            record.pipelineStatus = 'Jenkins succeeded, app URL unreachable';
            record.deployedUrl = null;
            record.healthVerified = false;
            record.error = check.error;
            appendLog(`Live URL verification failed for ${targetUrl || '(unconfigured)'}: ${check.error}`);
          }
        }
      }
    }
  }

  record.logs = logs.slice(-100);
  record.updatedAt = now;
  return record;
}

async function syncAllActiveDeployments() {
  const all = getDeployments();
  if (!all.some((d) => ACTIVE_STATUSES.has(d.status))) {
    return all;
  }
  const config = getConfig();
  let changed = false;
  const updated = [];
  for (const dep of all) {
    if (ACTIVE_STATUSES.has(dep.status)) {
      const next = await syncSingleRecord({ ...dep }, config);
      updated.push(next);
      changed = true;
    } else {
      updated.push(dep);
    }
  }
  if (changed) {
    saveDeployments(updated);
  }
  return updated;
}

async function syncDeploymentById(id) {
  const all = getDeployments();
  const idx = all.findIndex((d) => d.id === id);
  if (idx === -1) return { ok: false, statusCode: 404, error: 'Deployment not found' };
  const config = getConfig();
  all[idx] = await syncSingleRecord({ ...all[idx] }, config);
  saveDeployments(all);
  return { ok: true, deployment: all[idx] };
}

function recordWebhookUpdate(payload = {}) {
  const all = getDeployments();
  const buildNumber = payload.buildNumber ? Number(payload.buildNumber) : null;
  const target = String(payload.target || '').toUpperCase();
  const rawStatus = String(payload.status || 'building').toUpperCase();
  const message = String(payload.message || `Jenkins update: ${rawStatus}`);
  const now = new Date().toISOString();

  let record = payload.deploymentId ? all.find((d) => d.id === payload.deploymentId) : null;
  if (!record && buildNumber) {
    record = all.find((d) => d.jenkinsBuildNumber === buildNumber);
  }
  if (!record) {
    record = {
      id: `dep-${crypto.randomBytes(4).toString('hex')}`,
      target: ['PRIVATE', 'PUBLIC'].includes(target) ? target : 'PRIVATE',
      hypervisor: payload.hypervisor || 'virtualbox',
      notes: 'Triggered from Jenkins',
      approveAwsDeploy: Boolean(payload.approveAwsDeploy),
      status: 'building',
      pipelineStatus: rawStatus,
      stages: [],
      jenkinsBuildNumber: buildNumber,
      jenkinsBuildUrl: payload.buildUrl || null,
      candidateAppUrl: payload.deployedUrl || null,
      deployedUrl: null,
      healthVerified: false,
      logs: [],
      createdAt: now,
      updatedAt: now
    };
    all.unshift(record);
  }

  if (buildNumber) record.jenkinsBuildNumber = buildNumber;
  if (payload.buildUrl) record.jenkinsBuildUrl = payload.buildUrl;
  if (payload.deployedUrl) record.candidateAppUrl = payload.deployedUrl;

  if (rawStatus === 'STOPPED_AWS_BOUNDARY') {
    record.status = 'stopped-at-aws-boundary';
    record.pipelineStatus = 'Stopped at AWS boundary';
    record.deployedUrl = null;
    record.healthVerified = false;
  } else if (rawStatus === 'FAILURE' || rawStatus === 'ABORTED') {
    record.status = 'failed';
    record.pipelineStatus = `Jenkins ${rawStatus}`;
    record.deployedUrl = null;
    record.healthVerified = false;
  } else if (rawStatus === 'SUCCESS' && payload.healthVerified && payload.deployedUrl) {
    record.status = 'deployed';
    record.pipelineStatus = 'Deployed & Verified';
    record.deployedUrl = payload.deployedUrl;
    record.healthVerified = true;
  } else if (rawStatus === 'SUCCESS') {
    // Wait for real URL verification on sync/verify instead of blindly trusting unverified webhook
    record.status = 'verifying';
    record.pipelineStatus = 'Verifying live URL';
    record.deployedUrl = null;
    record.healthVerified = false;
  } else {
    record.status = 'building';
    record.pipelineStatus = rawStatus;
  }

  record.updatedAt = now;
  record.logs = [...(record.logs || []), `[${now}] ${message}`].slice(-100);

  saveDeployments(all);
  return record;
}

async function verifyDeploymentHealth(id) {
  const all = getDeployments();
  const record = all.find((d) => d.id === id);
  if (!record) {
    return { ok: false, statusCode: 404, error: 'Deployment record not found' };
  }

  const config = getConfig();
  const url = record.candidateAppUrl || (record.target === 'PRIVATE' ? config.privateAppUrl : config.publicAppUrl);
  const check = await verifyAppUrl(url, config.healthTimeoutMs || 4000);

  const now = new Date().toISOString();
  record.healthVerified = Boolean(check.reachable);
  record.lastHealthCheck = check;
  if (check.reachable && (record.status === 'deployed' || record.status === 'verification-failed' || record.status === 'verifying')) {
    record.status = 'deployed';
    record.pipelineStatus = 'Deployed & Verified';
    record.deployedUrl = check.url;
    record.error = null;
  } else if (!check.reachable) {
    record.deployedUrl = null;
    if (record.status === 'deployed' || record.status === 'verifying') {
      record.status = 'verification-failed';
      record.pipelineStatus = 'App URL unreachable';
    }
    record.error = check.error;
  }
  record.updatedAt = now;
  record.logs = [
    ...(record.logs || []),
    `[${now}] Live app verification (${url || 'unconfigured'}): ${check.reachable ? 'HTTP 200 OK' : check.error}`
  ];
  saveDeployments(all);

  return { ok: true, deployment: record, health: check };
}

module.exports = {
  listDeployments,
  getDeploymentById,
  createDeployment,
  syncAllActiveDeployments,
  syncDeploymentById,
  recordWebhookUpdate,
  verifyDeploymentHealth,
  verifyAppUrl
};
