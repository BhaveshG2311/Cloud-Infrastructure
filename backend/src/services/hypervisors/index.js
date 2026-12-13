const { getConfig, saveConfig } = require('../../config/store');
const virtualbox = require('./virtualbox');
const hyperv = require('./hyperv');
const vmware = require('./vmware');

const DRIVERS = {
  virtualbox,
  hyperv,
  vmware
};

async function getHypervisorsOverview() {
  const config = getConfig();
  const driverResults = await Promise.all(
    Object.values(DRIVERS).map((driver) => driver.listVms())
  );

  return {
    selection: config.hypervisor,
    drivers: driverResults,
    checkedAt: new Date().toISOString()
  };
}

async function selectHypervisors({ primary, secondary = [], multiHypervisorEnabled = false, vmName }) {
  if (!DRIVERS[primary]) {
    return { ok: false, statusCode: 400, error: `Unknown primary hypervisor "${primary}". Supported: ${Object.keys(DRIVERS).join(', ')}` };
  }
  const cleanSecondary = (Array.isArray(secondary) ? secondary : [])
    .filter((id) => DRIVERS[id] && id !== primary);

  const current = getConfig();
  const updated = saveConfig({
    hypervisor: {
      ...current.hypervisor,
      primary,
      secondary: cleanSecondary,
      multiHypervisorEnabled: Boolean(multiHypervisorEnabled),
      vmName: vmName ? String(vmName).trim() : current.hypervisor.vmName
    }
  });

  return { ok: true, selection: updated.hypervisor };
}

function getDriver(driverId) {
  return DRIVERS[driverId] || null;
}

module.exports = {
  DRIVERS,
  getHypervisorsOverview,
  selectHypervisors,
  getDriver
};
