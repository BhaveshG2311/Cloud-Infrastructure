const express = require('express');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const app = express();
const startedAt = new Date().toISOString();
const SERVICE_VERSION = '1.1.0';

app.use(express.json());

function getNonInternalAddresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  for (const [name, entries] of Object.entries(interfaces)) {
    for (const entry of entries || []) {
      if (!entry.internal && entry.family === 'IPv4') {
        addresses.push({ interface: name, address: entry.address, netmask: entry.netmask });
      }
    }
  }
  return addresses;
}

function verifyToken(req, res, next) {
  const configuredToken = process.env.PRIVATE_NODE_TOKEN;
  if (!configuredToken) {
    return res.status(403).json({
      error: 'Management token not configured on private node (set PRIVATE_NODE_TOKEN to enable protected endpoints).'
    });
  }
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  const headerToken = req.headers['x-private-token'] || bearer;
  if (headerToken !== configuredToken) {
    return res.status(401).json({ error: 'Unauthorized: invalid private node token' });
  }
  return next();
}

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'ubuntu-private-cloud-node',
    version: SERVICE_VERSION,
    hostname: os.hostname(),
    platform: os.platform(),
    release: os.release(),
    uptimeSeconds: Math.floor(os.uptime()),
    startedAt,
    timestamp: new Date().toISOString()
  });
});

app.get('/api/server-info', (_req, res) => {
  const totalMemoryBytes = os.totalmem();
  const freeMemoryBytes = os.freemem();
  const usedMemoryBytes = totalMemoryBytes - freeMemoryBytes;
  const memoryUsagePercent = totalMemoryBytes > 0
    ? Number(((usedMemoryBytes / totalMemoryBytes) * 100).toFixed(1))
    : 0;

  res.json({
    service: 'ubuntu-private-cloud-node',
    version: SERVICE_VERSION,
    hostname: os.hostname(),
    platform: os.platform(),
    release: os.release(),
    architecture: os.arch(),
    cpuCount: os.cpus().length,
    loadAverage: os.loadavg().map((n) => Number(n.toFixed(2))),
    uptimeSeconds: Math.floor(os.uptime()),
    totalMemoryBytes,
    freeMemoryBytes,
    usedMemoryBytes,
    memoryUsagePercent,
    networkInterfaces: getNonInternalAddresses(),
    nodeVersion: process.version,
    startedAt,
    timestamp: new Date().toISOString()
  });
});

app.get('/api/deploy-info', (_req, res) => {
  res.json({
    service: 'ubuntu-private-cloud-node',
    version: SERVICE_VERSION,
    environment: process.env.NODE_ENV || 'production',
    port: Number(process.env.PORT || 5001),
    startedAt,
    hostname: os.hostname()
  });
});

app.get('/api/firewall/status', verifyToken, async (_req, res) => {
  if (os.platform() !== 'linux') {
    return res.json({
      supported: false,
      platform: os.platform(),
      message: 'UFW firewall inspection is only supported on Linux hosts.'
    });
  }
  try {
    const { stdout } = await execFileAsync('ufw', ['status', 'numbered'], { timeout: 4000 });
    return res.json({ supported: true, active: !stdout.includes('Status: inactive'), output: stdout });
  } catch (err) {
    return res.status(500).json({
      supported: true,
      error: err.message || 'Unable to query ufw status (requires sudo/root privileges on host).'
    });
  }
});

const port = Number(process.env.PORT || 5001);

if (require.main === module) {
  app.listen(port, '0.0.0.0', () => {
    console.log(`Private cloud node listening on 0.0.0.0:${port}`);
  });
}

module.exports = { app };
