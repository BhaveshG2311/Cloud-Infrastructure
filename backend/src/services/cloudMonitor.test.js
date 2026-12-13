const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { checkEndpoint, buildHealthUrl } = require('./cloudMonitor');

test('buildHealthUrl appends /health only when missing', () => {
  assert.equal(buildHealthUrl('http://127.0.0.1:5001'), 'http://127.0.0.1:5001/health');
  assert.equal(buildHealthUrl('http://127.0.0.1:5001/'), 'http://127.0.0.1:5001/health');
  assert.equal(buildHealthUrl('http://127.0.0.1:5001/health'), 'http://127.0.0.1:5001/health');
  assert.equal(buildHealthUrl('http://127.0.0.1:5000/api/health'), 'http://127.0.0.1:5000/api/health');
});

test('unconfigured endpoint is not reported as connected', async () => {
  const result = await checkEndpoint('Private Cloud', '');
  assert.equal(result.status, 'Not configured');
  assert.equal(result.reachable, false);
});

test('reachable HTTP health endpoint returns Connected and latency', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', hostname: 'ubuntu-vm' }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const result = await checkEndpoint('Private Cloud', `http://127.0.0.1:${port}`, { appendHealthPath: true });
    assert.equal(result.status, 'Connected');
    assert.equal(result.reachable, true);
    assert.equal(result.details.hostname, 'ubuntu-vm');
    assert.equal(typeof result.latencyMs, 'number');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
