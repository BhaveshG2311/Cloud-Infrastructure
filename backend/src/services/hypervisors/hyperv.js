const { safeExec } = require('../../utils/exec');

async function checkAvailability() {
  if (process.platform !== 'win32') {
    return {
      id: 'hyperv',
      name: 'Microsoft Hyper-V',
      available: false,
      implemented: true,
      error: 'Hyper-V is only supported on Windows hosts.'
    };
  }
  const res = await safeExec(
    'powershell',
    ['-NoProfile', '-Command', 'Get-Command Get-VM -ErrorAction Stop | Select-Object -ExpandProperty Name'],
    { timeout: 5000 }
  );
  if (!res.ok) {
    return {
      id: 'hyperv',
      name: 'Microsoft Hyper-V',
      available: false,
      implemented: true,
      error: 'Hyper-V PowerShell module is not installed or enabled on this Windows host.'
    };
  }

  const vmProbe = await safeExec(
    'powershell',
    ['-NoProfile', '-Command', 'Get-VM | Select-Object Name,State | ConvertTo-Json -Compress'],
    { timeout: 6000 }
  );
  if (!vmProbe.ok) {
    return {
      id: 'hyperv',
      name: 'Microsoft Hyper-V',
      available: false,
      implemented: true,
      error: vmProbe.stderr || 'Hyper-V service unreachable or requires Administrator privileges.'
    };
  }

  return {
    id: 'hyperv',
    name: 'Microsoft Hyper-V',
    available: true,
    implemented: true,
    version: 'Windows Hyper-V PowerShell'
  };
}

async function listVms() {
  const availability = await checkAvailability();
  if (!availability.available) return { ...availability, vms: [] };
  const res = await safeExec(
    'powershell',
    ['-NoProfile', '-Command', 'Get-VM | Select-Object Name,State,MemoryAssigned,ProcessorCount | ConvertTo-Json -Compress'],
    { timeout: 6000 }
  );
  if (!res.ok || !res.stdout) return { ...availability, vms: [] };
  try {
    const parsed = JSON.parse(res.stdout);
    const items = Array.isArray(parsed) ? parsed : [parsed];
    return {
      ...availability,
      vms: items.map((vm) => ({
        name: vm.Name,
        state: String(vm.State),
        running: String(vm.State) === 'Running',
        memoryMb: vm.MemoryAssigned ? Math.round(vm.MemoryAssigned / (1024 * 1024)) : null,
        cpus: vm.ProcessorCount || null
      }))
    };
  } catch {
    return { ...availability, vms: [] };
  }
}

module.exports = {
  id: 'hyperv',
  name: 'Microsoft Hyper-V',
  implemented: true,
  checkAvailability,
  listVms
};
