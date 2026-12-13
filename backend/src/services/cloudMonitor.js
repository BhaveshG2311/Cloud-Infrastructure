const { getConfig } = require('../config/store');
const { resolveReachableUrl } = require('../utils/network');

function buildHealthUrl(baseUrl) {
  if (!baseUrl) return '';
  const trimmed = baseUrl.replace(/\/+$/, '');
  if (/\/(health|api\/health)$/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed}/health`;
}

function buildServerInfoUrl(baseUrl) {
  if (!baseUrl) return '';
  const trimmed = baseUrl.replace(/\/(health|api\/health)$/i, '').replace(/\/+$/, '');
  return `${trimmed}/api/server-info`;
}

async function checkEndpoint(name, url, options = {}) {
  const timeoutMs = Number(options.timeoutMs || process.env.HEALTH_TIMEOUT_MS || 3000);
  if (!url) {
    return { name, status: 'Not configured', reachable: false, url: null, latencyMs: null };
  }

  const targetUrl = options.appendHealthPath ? buildHealthUrl(url) : url;
  const fetchUrl = resolveReachableUrl(targetUrl);
  const started = Date.now();

  try {
    const response = await fetch(fetchUrl, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: 'application/json' }
    });
    const latencyMs = Date.now() - started;

    if (!response.ok) {
      return {
        name,
        status: 'Unreachable',
        reachable: false,
        url: targetUrl,
        httpStatus: response.status,
        latencyMs
      };
    }

    let details = {};
    try {
      details = await response.json();
    } catch {
      details = {};
    }

    return {
      name,
      status: 'Connected',
      reachable: true,
      url: targetUrl,
      httpStatus: response.status,
      latencyMs,
      details
    };
  } catch (error) {
    const latencyMs = Date.now() - started;
    return {
      name,
      status: 'Disconnected',
      reachable: false,
      url: targetUrl,
      latencyMs,
      error: error.name === 'TimeoutError' ? 'Connection timed out' : (error.cause?.code || error.message || 'Could not reach endpoint')
    };
  }
}

async function fetchPrivateNodeMetrics(baseUrl, timeoutMs = 3000) {
  if (!baseUrl) return { available: false, reason: 'Private cloud URL not configured' };
  const infoUrl = buildServerInfoUrl(baseUrl);
  const fetchUrl = resolveReachableUrl(infoUrl);
  try {
    const response = await fetch(fetchUrl, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) {
      return { available: false, httpStatus: response.status, reason: `HTTP ${response.status}` };
    }
    const data = await response.json();
    return { available: true, url: infoUrl, data };
  } catch (err) {
    return {
      available: false,
      url: infoUrl,
      reason: err.name === 'TimeoutError' ? 'Connection timed out' : (err.cause?.code || err.message || 'Unreachable')
    };
  }
}

async function getCloudStatuses() {
  const config = getConfig();
  const timeoutMs = Number(config.healthTimeoutMs || process.env.HEALTH_TIMEOUT_MS || 3000);

  const [privateCloud, publicCloud] = await Promise.all([
    checkEndpoint('Private Cloud', config.privateCloudUrl, { timeoutMs, appendHealthPath: true }),
    checkEndpoint('Public Cloud', config.publicCloudHealthUrl, { timeoutMs, appendHealthPath: false })
  ]);

  return {
    checkedAt: new Date().toISOString(),
    privateCloud,
    publicCloud
  };
}

module.exports = {
  buildHealthUrl,
  buildServerInfoUrl,
  checkEndpoint,
  fetchPrivateNodeMetrics,
  getCloudStatuses
};
