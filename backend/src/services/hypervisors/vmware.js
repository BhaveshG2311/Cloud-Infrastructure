const fs = require('fs');
const { safeExec } = require('../../utils/exec');

function resolveVmrunPath() {
  if (process.env.VMRUN_PATH && fs.existsSync(process.env.VMRUN_PATH)) {
    return process.env.VMRUN_PATH;
  }
  const winCandidates = [
    'C:\\Program Files (x86)\\VMware\\VMware Workstation\\vmrun.exe',
    'C:\\Program Files\\VMware\\VMware Workstation\\vmrun.exe',
    'C:\\Program Files (x86)\\VMware\\VMware VIX\\vmrun.exe'
  ];
  for (const candidate of winCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return 'vmrun';
}

async function checkAvailability() {
  const bin = resolveVmrunPath();
  const res = await safeExec(bin, ['list'], { timeout: 5000 });
  if (!res.ok) {
    return {
      id: 'vmware',
      name: 'VMware Workstation / Player',
      available: false,
      implemented: true,
      binary: bin,
      error: res.stderr || res.error || 'VMware vmrun CLI is not installed on this host.'
    };
  }
  return {
    id: 'vmware',
    name: 'VMware Workstation / Player',
    available: true,
    implemented: true,
    binary: bin
  };
}

async function listVms() {
  const availability = await checkAvailability();
  if (!availability.available) return { ...availability, vms: [] };
  const res = await safeExec(availability.binary, ['list'], { timeout: 5000 });
  if (!res.ok) return { ...availability, vms: [] };
  const lines = res.stdout.split(/\r?\n/).slice(1).map((l) => l.trim()).filter(Boolean);
  return {
    ...availability,
    vms: lines.map((vmxPath) => ({
      name: vmxPath.split(/[\\/]/).pop(),
      vmxPath,
      running: true,
      state: 'running'
    }))
  };
}

module.exports = {
  id: 'vmware',
  name: 'VMware Workstation / Player',
  implemented: true,
  checkAvailability,
  listVms
};
