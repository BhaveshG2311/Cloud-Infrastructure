const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

test('Backend API routes enforce validation, security boundaries, and persistence', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-api-test-'));
  process.env.DATA_DIR = tempDir;
  process.env.JENKINS_URL = '';
  delete process.env.AWS_ACCESS_KEY_ID;
  delete process.env.AWS_SECRET_ACCESS_KEY;

  // Clear cached config/store if already loaded
  const { app } = require('../server');
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Health endpoint
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');

    // 2. Reject AWS credentials in /api/config
    const badConfig = await fetch(`${baseUrl}/api/config`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ awsAccessKeyId: 'AKIAFAKE123456' })
    });
    assert.equal(badConfig.status, 400);

    // 3. Reject 0.0.0.0/0 SSH rule in firewall
    const badRule = await fetch(`${baseUrl}/api/firewall/rules`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Bad SSH',
        target: 'aws-ec2',
        port: '22',
        protocol: 'tcp',
        sourceCidr: '0.0.0.0/0',
        destination: 'any',
        action: 'ALLOW'
      })
    });
    assert.equal(badRule.status, 400);

    // 4. Create valid firewall rule & preview dry-run
    const goodRule = await fetch(`${baseUrl}/api/firewall/rules`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Allow Dashboard API from local subnet',
        target: 'private-vm',
        port: '5001',
        protocol: 'tcp',
        sourceCidr: '192.168.1.0/24',
        destination: '10.0.2.15',
        action: 'ALLOW'
      })
    });
    assert.equal(goodRule.status, 201);

    const dryRun = await fetch(`${baseUrl}/api/firewall/apply`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dryRun: true })
    });
    assert.equal(dryRun.status, 200);
    const dryRunData = await dryRun.json();
    assert.ok(dryRunData.preview.ufwCommands.length >= 1);

    // 5. Require confirm: true to apply firewall rules
    const unconfirmedApply = await fetch(`${baseUrl}/api/firewall/apply`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dryRun: false, confirm: false })
    });
    assert.equal(unconfirmedApply.status, 400);

    // 6. AWS status reports Credentials required (never fakes Connected)
    const awsRes = await fetch(`${baseUrl}/api/aws/status`);
    assert.equal(awsRes.status, 200);
    const awsData = await awsRes.json();
    assert.equal(awsData.connected, false);
    assert.equal(awsData.status, 'Credentials required');

    // 7. Deployment without Jenkins returns 503 blocked-cicd-unavailable (no fake success)
    const deployRes = await fetch(`${baseUrl}/api/deployments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ target: 'PRIVATE', hypervisor: 'virtualbox' })
    });
    assert.equal(deployRes.status, 503);
    const deployData = await deployRes.json();
    assert.equal(deployData.deployment.status, 'blocked-cicd-unavailable');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
