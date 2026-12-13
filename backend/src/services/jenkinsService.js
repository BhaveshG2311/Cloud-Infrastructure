const { getConfig } = require('../config/store');
const { resolveReachableUrl } = require('../utils/network');

function getJenkinsAuthHeaders() {
  const user = process.env.JENKINS_USER || '';
  const token = process.env.JENKINS_API_TOKEN || '';
  if (!user || !token) return {};
  const encoded = Buffer.from(`${user}:${token}`).toString('base64');
  return { Authorization: `Basic ${encoded}` };
}

function getJenkinsBaseUrl() {
  const config = getConfig();
  return (config.jenkinsUrl || process.env.JENKINS_URL || '').replace(/\/+$/, '');
}

function getJenkinsJobName() {
  const config = getConfig();
  return config.jenkinsJob || process.env.JENKINS_JOB || 'hybrid-cloud-pipeline';
}

async function jenkinsFetch(pathnameOrUrl, options = {}) {
  const baseUrl = getJenkinsBaseUrl();
  if (!baseUrl) {
    return { configured: false, ok: false, error: 'JENKINS_URL is not configured' };
  }

  const fetchBase = resolveReachableUrl(baseUrl);
  let targetUrl;
  if (/^https?:\/\//i.test(pathnameOrUrl)) {
    const parsedTarget = new URL(pathnameOrUrl);
    targetUrl = `${fetchBase}${parsedTarget.pathname}${parsedTarget.search}`;
  } else {
    targetUrl = `${fetchBase}${pathnameOrUrl}`;
  }

  const headers = {
    Accept: 'application/json',
    ...getJenkinsAuthHeaders(),
    ...(options.headers || {})
  };

  try {
    const response = await fetch(targetUrl, {
      ...options,
      headers,
      signal: AbortSignal.timeout(options.timeoutMs || 5000)
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      return {
        configured: true,
        ok: false,
        httpStatus: response.status,
        error: `Jenkins returned HTTP ${response.status}${text ? `: ${text.slice(0, 200)}` : ''}`
      };
    }

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? await response.json()
      : await response.text();
    return { configured: true, ok: true, httpStatus: response.status, data, headers: response.headers };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      error: err.name === 'TimeoutError' ? 'Jenkins connection timed out' : (err.cause?.code || err.message || 'Jenkins unreachable')
    };
  }
}

async function getJenkinsStatus() {
  const baseUrl = getJenkinsBaseUrl();
  const jobName = getJenkinsJobName();

  if (!baseUrl) {
    return {
      configured: false,
      reachable: false,
      status: 'Not configured',
      jenkinsUrl: null,
      jobName,
      builds: [],
      error: 'Set JENKINS_URL (and JENKINS_USER / JENKINS_API_TOKEN) in configuration or .env to connect Jenkins.'
    };
  }

  const jobRes = await jenkinsFetch(
    `/job/${encodeURIComponent(jobName)}/api/json?tree=name,url,color,inQueue,lastBuild[number,url,result,building,timestamp,duration,description],builds[number,url,result,building,timestamp,duration]{0,10}`
  );

  if (!jobRes.ok) {
    return {
      configured: true,
      reachable: false,
      status: 'Unreachable',
      jenkinsUrl: baseUrl,
      jobName,
      builds: [],
      error: jobRes.error
    };
  }

  return {
    configured: true,
    reachable: true,
    status: jobRes.data.lastBuild?.building ? 'Building' : 'Connected',
    jenkinsUrl: baseUrl,
    jobName,
    inQueue: Boolean(jobRes.data.inQueue),
    lastBuild: jobRes.data.lastBuild || null,
    builds: jobRes.data.builds || [],
    checkedAt: new Date().toISOString()
  };
}

async function getBuildLogs(buildNumber) {
  const jobName = getJenkinsJobName();
  const num = Number(buildNumber);
  if (!Number.isInteger(num) || num <= 0) {
    return { ok: false, statusCode: 400, error: 'Invalid build number' };
  }

  const res = await jenkinsFetch(`/job/${encodeURIComponent(jobName)}/${num}/consoleText`, {
    headers: { Accept: 'text/plain' },
    timeoutMs: 8000
  });
  if (!res.ok) {
    return { ok: false, statusCode: res.configured ? 502 : 400, error: res.error };
  }
  return { ok: true, buildNumber: num, logs: res.data };
}

async function inspectQueueItem(queueUrl) {
  if (!queueUrl) return { ok: false, error: 'No queue URL' };
  const normalized = queueUrl.replace(/\/+$/, '');
  const res = await jenkinsFetch(`${normalized}/api/json`);
  if (!res.ok) return { ok: false, error: res.error };

  const item = res.data || {};
  return {
    ok: true,
    cancelled: Boolean(item.cancelled),
    why: item.why || null,
    buildNumber: item.executable?.number || null,
    buildUrl: item.executable?.url || null
  };
}

async function inspectBuild(buildNumber) {
  const jobName = getJenkinsJobName();
  const num = Number(buildNumber);
  if (!Number.isInteger(num) || num <= 0) {
    return { ok: false, error: 'Invalid build number' };
  }

  const buildRes = await jenkinsFetch(
    `/job/${encodeURIComponent(jobName)}/${num}/api/json?tree=number,url,building,result,timestamp,duration,description`
  );
  if (!buildRes.ok) {
    return { ok: false, error: buildRes.error };
  }

  let stages = [];
  const wfRes = await jenkinsFetch(`/job/${encodeURIComponent(jobName)}/${num}/wfapi/describe`);
  if (wfRes.ok && Array.isArray(wfRes.data?.stages)) {
    stages = wfRes.data.stages.map((s) => ({
      name: s.name,
      status: s.status,
      durationMillis: s.durationMillis || 0
    }));
  }

  return {
    ok: true,
    build: buildRes.data,
    stages
  };
}

async function triggerBuild({ target, hypervisor, approveAwsDeploy = false }) {
  const baseUrl = getJenkinsBaseUrl();
  const jobName = getJenkinsJobName();

  if (!baseUrl) {
    return {
      ok: false,
      statusCode: 503,
      error: 'Jenkins is not configured (JENKINS_URL missing). Direct manual deployment is disabled; configure Jenkins first.'
    };
  }

  const crumbHeaders = {};
  const crumbRes = await jenkinsFetch('/crumbIssuer/api/json');
  if (crumbRes.ok && crumbRes.data?.crumbRequestField && crumbRes.data?.crumb) {
    crumbHeaders[crumbRes.data.crumbRequestField] = crumbRes.data.crumb;
  }

  const params = new URLSearchParams({
    DEPLOYMENT_TARGET: target,
    HYPERVISOR: hypervisor,
    APPROVE_AWS_DEPLOY: String(Boolean(approveAwsDeploy))
  });

  const triggerRes = await jenkinsFetch(
    `/job/${encodeURIComponent(jobName)}/buildWithParameters?${params.toString()}`,
    {
      method: 'POST',
      headers: crumbHeaders,
      timeoutMs: 8000
    }
  );

  if (!triggerRes.ok) {
    return {
      ok: false,
      statusCode: 502,
      error: triggerRes.error || 'Failed to trigger Jenkins pipeline'
    };
  }

  const queueLocation = triggerRes.headers?.get?.('location') || null;
  return {
    ok: true,
    jenkinsUrl: baseUrl,
    jobName,
    queueLocation,
    parameters: {
      DEPLOYMENT_TARGET: target,
      HYPERVISOR: hypervisor,
      APPROVE_AWS_DEPLOY: Boolean(approveAwsDeploy)
    }
  };
}

module.exports = {
  getJenkinsStatus,
  getBuildLogs,
  inspectQueueItem,
  inspectBuild,
  triggerBuild
};
