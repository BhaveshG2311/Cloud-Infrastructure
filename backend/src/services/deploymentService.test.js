const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

test('Jenkins deployment syncs queue/build stages and only sets deployedUrl after live HTTP 200 verification', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-dep-test-'));
  let appHealthy = true;
  let buildPhase = 'queued'; // queued -> building -> success | public-boundary

  // 1. Mock deployed target app (simulating Ubuntu VM :3000 or EC2 :3000)
  const targetAppServer = http.createServer((req, res) => {
    if (!appHealthy) {
      res.writeHead(503, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'down' }));
      return;
    }
    if (req.url === '/' || req.url === '/api/health') {
      res.writeHead(200, { 'content-type': req.url === '/' ? 'text/html' : 'application/json' });
      res.end(req.url === '/' ? '<html><body>Hybrid Cloud App</body></html>' : JSON.stringify({ status: 'ok' }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  // 2. Mock Jenkins REST API (crumb, buildWithParameters, queue item, build info, wfapi)
  let lastTriggerParams = null;
  let buildCounter = 0;
  const jenkinsServer = http.createServer((req, res) => {
    const reqUrl = new URL(req.url, 'http://127.0.0.1');
    if (reqUrl.pathname === '/crumbIssuer/api/json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ crumbRequestField: 'Jenkins-Crumb', crumb: 'test-crumb' }));
      return;
    }
    if (reqUrl.pathname === '/job/hybrid-cloud-pipeline/buildWithParameters' && req.method === 'POST') {
      buildCounter += 1;
      lastTriggerParams = Object.fromEntries(reqUrl.searchParams.entries());
      res.writeHead(201, { Location: `${jenkinsOrigin}/queue/item/${100 + buildCounter}/` });
      res.end();
      return;
    }
    if (reqUrl.pathname.startsWith('/queue/item/') && reqUrl.pathname.endsWith('/api/json')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      if (buildPhase === 'queued') {
        res.end(JSON.stringify({ why: 'Waiting for executor' }));
      } else {
        res.end(JSON.stringify({
          executable: {
            number: buildCounter,
            url: `${jenkinsOrigin}/job/hybrid-cloud-pipeline/${buildCounter}/`
          }
        }));
      }
      return;
    }
    if (/^\/job\/hybrid-cloud-pipeline\/\d+\/api\/json$/.test(reqUrl.pathname)) {
      res.writeHead(200, { 'content-type': 'application/json' });
      if (buildPhase === 'building') {
        res.end(JSON.stringify({ number: buildCounter, building: true, result: null, description: '' }));
      } else if (buildPhase === 'public-boundary') {
        res.end(JSON.stringify({
          number: buildCounter,
          building: false,
          result: 'SUCCESS',
          description: 'Stopped at AWS approval boundary (artifacts ready)'
        }));
      } else {
        res.end(JSON.stringify({ number: buildCounter, building: false, result: 'SUCCESS', description: '' }));
      }
      return;
    }
    if (/^\/job\/hybrid-cloud-pipeline\/\d+\/wfapi\/describe$/.test(reqUrl.pathname)) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        stages: [
          { name: 'Checkout', status: 'SUCCESS', durationMillis: 200 },
          { name: 'Deploy PRIVATE (Ubuntu VM)', status: buildPhase === 'building' ? 'IN_PROGRESS' : 'SUCCESS', durationMillis: 500 }
        ]
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((r) => targetAppServer.listen(0, '127.0.0.1', r));
  await new Promise((r) => jenkinsServer.listen(0, '127.0.0.1', r));
  const targetAppUrl = `http://127.0.0.1:${targetAppServer.address().port}`;
  const jenkinsOrigin = `http://127.0.0.1:${jenkinsServer.address().port}`;

  process.env.DATA_DIR = tempDir;
  process.env.JENKINS_URL = jenkinsOrigin;
  process.env.JENKINS_JOB = 'hybrid-cloud-pipeline';
  process.env.PRIVATE_APP_URL = targetAppUrl;
  process.env.PUBLIC_APP_URL = targetAppUrl;

  const { saveConfig } = require('../config/store');
  saveConfig({
    jenkinsUrl: jenkinsOrigin,
    jenkinsJob: 'hybrid-cloud-pipeline',
    privateAppUrl: targetAppUrl,
    publicAppUrl: targetAppUrl
  });

  const deploymentService = require('./deploymentService');

  try {
    // Case A: PRIVATE deployment progresses queued -> building -> deployed with verified URL
    const created = await deploymentService.createDeployment({ target: 'PRIVATE', hypervisor: 'virtualbox', notes: 'e2e test' });
    assert.equal(created.ok, true);
    assert.equal(lastTriggerParams.DEPLOYMENT_TARGET, 'PRIVATE');
    assert.equal(created.deployment.deployedUrl, null);
    assert.equal(created.deployment.status, 'queued-in-jenkins');

    buildPhase = 'building';
    const syncing = await deploymentService.syncDeploymentById(created.deployment.id);
    assert.equal(syncing.deployment.status, 'building');
    assert.equal(syncing.deployment.jenkinsBuildNumber, 1);
    assert.equal(syncing.deployment.deployedUrl, null);
    assert.equal(syncing.deployment.stages.length, 2);

    buildPhase = 'success';
    const done = await deploymentService.syncDeploymentById(created.deployment.id);
    assert.equal(done.deployment.status, 'deployed');
    assert.equal(done.deployment.healthVerified, true);
    assert.equal(done.deployment.deployedUrl, targetAppUrl);

    // Case B: If deployed app URL is unhealthy, never fake deployedUrl
    appHealthy = false;
    buildPhase = 'queued';
    const failingCreate = await deploymentService.createDeployment({ target: 'PRIVATE', hypervisor: 'virtualbox' });
    buildPhase = 'success';
    const failedVerify = await deploymentService.syncDeploymentById(failingCreate.deployment.id);
    assert.equal(failedVerify.deployment.status, 'verification-failed');
    assert.equal(failedVerify.deployment.healthVerified, false);
    assert.equal(failedVerify.deployment.deployedUrl, null);

    // Case C: PUBLIC without AWS approval stops cleanly at AWS boundary with no deployedUrl
    appHealthy = true;
    buildPhase = 'queued';
    const pubCreate = await deploymentService.createDeployment({ target: 'PUBLIC', hypervisor: 'virtualbox', approveAwsDeploy: false });
    assert.equal(lastTriggerParams.DEPLOYMENT_TARGET, 'PUBLIC');
    assert.equal(lastTriggerParams.APPROVE_AWS_DEPLOY, 'false');
    buildPhase = 'public-boundary';
    const pubDone = await deploymentService.syncDeploymentById(pubCreate.deployment.id);
    assert.equal(pubDone.deployment.status, 'stopped-at-aws-boundary');
    assert.equal(pubDone.deployment.deployedUrl, null);
  } finally {
    await new Promise((r) => jenkinsServer.close(r));
    await new Promise((r) => targetAppServer.close(r));
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
