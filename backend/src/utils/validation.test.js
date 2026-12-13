const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateHttpUrl,
  validatePort,
  validateCidr,
  validateFirewallRule,
  validateDeploymentRequest
} = require('./validation');

test('validateHttpUrl accepts http/https and rejects invalid schemes', () => {
  assert.equal(validateHttpUrl('http://127.0.0.1:5001/').value, 'http://127.0.0.1:5001');
  assert.equal(validateHttpUrl('ftp://example.com').valid, false);
  assert.equal(validateHttpUrl('', { allowEmpty: false }).valid, false);
});

test('validatePort checks single ports and ranges', () => {
  assert.equal(validatePort('5001').valid, true);
  assert.equal(validatePort('8000-8010').valid, true);
  assert.equal(validatePort('0').valid, false);
  assert.equal(validatePort('70000').valid, false);
  assert.equal(validatePort('9000-8000').valid, false);
});

test('validateCidr enforces IPv4 CIDR syntax', () => {
  assert.equal(validateCidr('10.0.2.0/24').valid, true);
  assert.equal(validateCidr('192.168.1.5/32').valid, true);
  assert.equal(validateCidr('999.0.0.1/24').valid, false);
  assert.equal(validateCidr('10.0.2.0').valid, false);
});

test('validateFirewallRule blocks 0.0.0.0/0 on SSH/admin ports and flags disruptive DENY', () => {
  const openSsh = validateFirewallRule({
    name: 'Open SSH',
    target: 'aws-ec2',
    port: '22',
    protocol: 'tcp',
    sourceCidr: '0.0.0.0/0',
    destination: 'any',
    action: 'ALLOW'
  });
  assert.equal(openSsh.valid, false);
  assert.match(openSsh.errors[0], /Least-privilege/);

  const denyApi = validateFirewallRule({
    name: 'Block API',
    target: 'private-vm',
    port: '5001',
    protocol: 'tcp',
    sourceCidr: '10.0.2.0/24',
    destination: 'any',
    action: 'DENY'
  });
  assert.equal(denyApi.valid, true);
  assert.equal(denyApi.isDisruptive, true);
});

test('validateDeploymentRequest accepts PRIVATE and PUBLIC only', () => {
  assert.equal(validateDeploymentRequest({ target: 'PRIVATE', hypervisor: 'virtualbox' }).valid, true);
  assert.equal(validateDeploymentRequest({ target: 'PUBLIC', hypervisor: 'multi-hypervisor' }).valid, true);
  assert.equal(validateDeploymentRequest({ target: 'MANUAL' }).valid, false);
});
