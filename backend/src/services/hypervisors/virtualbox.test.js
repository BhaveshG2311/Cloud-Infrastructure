const test = require('node:test');
const assert = require('node:assert/strict');
const { parseVmList, parseMachineReadableInfo } = require('./virtualbox');

test('parseVmList extracts VM name and UUID', () => {
  const sample = `"Cloud-Server" {598c2434-835e-4d2d-9f68-d554e4700d20}\n"Other VM" {11111111-2222-3333-4444-555555555555}`;
  const vms = parseVmList(sample);
  assert.equal(vms.length, 2);
  assert.deepEqual(vms[0], { name: 'Cloud-Server', uuid: '598c2434-835e-4d2d-9f68-d554e4700d20' });
});

test('parseMachineReadableInfo parses VirtualBox VM state, memory, NIC, and NAT forwards', () => {
  const sample = [
    'name="Cloud-Server"',
    'ostype="Ubuntu (64-bit)"',
    'VMState="poweroff"',
    'memory=2048',
    'cpus=2',
    'nic1="nat"',
    'natnet1="nat"',
    'Forwarding(0)="hybrid-private-node,tcp,127.0.0.1,5001,,5001"'
  ].join('\n');

  const info = parseMachineReadableInfo(sample);
  assert.equal(info.name, 'Cloud-Server');
  assert.equal(info.state, 'poweroff');
  assert.equal(info.memoryMb, 2048);
  assert.equal(info.cpus, 2);
  assert.equal(info.nic1, 'nat');
  assert.equal(info.portForwards.length, 1);
  assert.deepEqual(info.portForwards[0], {
    name: 'hybrid-private-node',
    protocol: 'tcp',
    hostIp: '127.0.0.1',
    hostPort: 5001,
    guestIp: '',
    guestPort: 5001
  });
});
