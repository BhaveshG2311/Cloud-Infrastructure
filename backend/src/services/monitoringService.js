const os = require('os');
const { getConfig } = require('../config/store');
const { checkEndpoint, fetchPrivateNodeMetrics } = require('./cloudMonitor');

function getLocalHostInfo() {
  const totalMemoryBytes = os.totalmem();
  const freeMemoryBytes = os.freemem();
  const usedMemoryBytes = totalMemoryBytes - freeMemoryBytes;
  const memoryUsagePercent = totalMemoryBytes > 0
    ? Number(((usedMemoryBytes / totalMemoryBytes) * 100).toFixed(1))
    : 0;

  return {
    hostname: os.hostname(),
    platform: os.platform(),
    release: os.release(),
    architecture: os.arch(),
    cpuCount: os.cpus().length,
    cpuModel: os.cpus()[0]?.model || 'Unknown',
    loadAverage: os.loadavg().map((v) => Number(v.toFixed(2))),
    uptimeSeconds: Math.floor(os.uptime()),
    totalMemoryBytes,
    freeMemoryBytes,
    usedMemoryBytes,
    memoryUsagePercent,
    nodeVersion: process.version
  };
}

async function getMonitoringSnapshot() {
  const config = getConfig();
  const timeoutMs = Number(config.healthTimeoutMs || 3000);

  const [privateHealth, privateMetrics, publicHealth] = await Promise.all([
    checkEndpoint('Private Cloud', config.privateCloudUrl, { timeoutMs, appendHealthPath: true }),
    fetchPrivateNodeMetrics(config.privateCloudUrl, timeoutMs),
    checkEndpoint('Public Cloud', config.publicCloudHealthUrl, { timeoutMs, appendHealthPath: false })
  ]);

  return {
    collectedAt: new Date().toISOString(),
    localBackend: getLocalHostInfo(),
    privateNode: {
      health: privateHealth,
      metrics: privateMetrics.available ? privateMetrics.data : null,
      error: privateMetrics.available ? null : privateMetrics.reason
    },
    publicNode: {
      health: publicHealth
    }
  };
}

module.exports = { getLocalHostInfo, getMonitoringSnapshot };
