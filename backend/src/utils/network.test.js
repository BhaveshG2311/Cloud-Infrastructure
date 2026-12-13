const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveReachableUrl } = require('./network');

test('resolveReachableUrl rewrites loopback to host.docker.internal only when RUNNING_IN_DOCKER=true', () => {
  const prev = process.env.RUNNING_IN_DOCKER;
  process.env.RUNNING_IN_DOCKER = 'false';
  assert.equal(resolveReachableUrl('http://127.0.0.1:5001/health'), 'http://127.0.0.1:5001/health');

  process.env.RUNNING_IN_DOCKER = 'true';
  assert.equal(resolveReachableUrl('http://127.0.0.1:5001/health'), 'http://host.docker.internal:5001/health');
  assert.equal(resolveReachableUrl('http://localhost:3000'), 'http://host.docker.internal:3000');
  assert.equal(resolveReachableUrl('http://192.168.1.50:5001/health'), 'http://192.168.1.50:5001/health');
  process.env.RUNNING_IN_DOCKER = prev;
});
