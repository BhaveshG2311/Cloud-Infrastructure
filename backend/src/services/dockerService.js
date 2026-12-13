const { safeExec } = require('../utils/exec');
const { validateSafeIdentifier } = require('../utils/validation');

const ALLOWED_ACTIONS = new Set(['start', 'stop', 'restart']);

function parseJsonLines(output) {
  if (!output) return [];
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

async function getDockerStatus() {
  const info = await safeExec('docker', ['info', '--format', '{{json .}}'], { timeout: 5000 });
  if (!info.ok) {
    return {
      available: false,
      running: false,
      error: info.stderr || info.error || 'Docker daemon is not running or unreachable',
      containers: []
    };
  }

  let serverInfo = {};
  try {
    serverInfo = JSON.parse(info.stdout);
  } catch {
    serverInfo = {};
  }

  const ps = await safeExec('docker', ['ps', '-a', '--format', '{{json .}}'], { timeout: 5000 });
  const containers = ps.ok ? parseJsonLines(ps.stdout).map((c) => ({
    id: c.ID,
    name: c.Names,
    image: c.Image,
    state: c.State,
    status: c.Status,
    ports: c.Ports,
    createdAt: c.CreatedAt
  })) : [];

  return {
    available: true,
    running: true,
    serverVersion: serverInfo.ServerVersion || null,
    operatingSystem: serverInfo.OperatingSystem || null,
    containersRunning: serverInfo.ContainersRunning ?? containers.filter((c) => c.state === 'running').length,
    containersTotal: serverInfo.Containers ?? containers.length,
    containers,
    checkedAt: new Date().toISOString()
  };
}

async function performContainerAction(containerId, action) {
  if (!validateSafeIdentifier(containerId)) {
    return { ok: false, statusCode: 400, error: 'Invalid container ID or name' };
  }
  if (!ALLOWED_ACTIONS.has(action)) {
    return { ok: false, statusCode: 400, error: 'Action must be start, stop, or restart' };
  }

  const result = await safeExec('docker', [action, containerId], { timeout: 15000 });
  if (!result.ok) {
    return {
      ok: false,
      statusCode: 502,
      error: result.stderr || result.error || `Failed to ${action} container`
    };
  }

  return { ok: true, containerId, action, output: result.stdout };
}

async function getContainerLogs(containerId, tail = 80) {
  if (!validateSafeIdentifier(containerId)) {
    return { ok: false, statusCode: 400, error: 'Invalid container ID or name' };
  }
  const safeTail = Math.min(Math.max(Number(tail) || 80, 10), 500);
  const result = await safeExec('docker', ['logs', '--tail', String(safeTail), containerId], { timeout: 6000 });
  if (!result.ok) {
    return { ok: false, statusCode: 502, error: result.stderr || result.error || 'Unable to read container logs' };
  }
  return {
    ok: true,
    containerId,
    logs: [result.stdout, result.stderr].filter(Boolean).join('\n')
  };
}

module.exports = {
  getDockerStatus,
  performContainerAction,
  getContainerLogs
};
