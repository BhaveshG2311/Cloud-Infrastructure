const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { app } = require('./server');

async function withServer(fn) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('private-node /health responds with ok status and host info', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'ok');
    assert.equal(data.service, 'ubuntu-private-cloud-node');
    assert.ok(data.hostname);
  });
});

test('private-node /api/server-info returns memory and CPU metrics', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/server-info`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.totalMemoryBytes > 0);
    assert.ok(data.cpuCount >= 1);
    assert.equal(typeof data.memoryUsagePercent, 'number');
  });
});

test('private-node /api/firewall/status rejects unauthenticated requests', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/firewall/status`);
    assert.ok(res.status === 401 || res.status === 403);
  });
});
