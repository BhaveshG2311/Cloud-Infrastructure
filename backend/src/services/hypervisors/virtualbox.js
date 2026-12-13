const fs = require('fs');
const { safeExec: localExec } = require('../../utils/exec');

async function safeExec(bin, args, options = {}) {
  const bridgeUrl = process.env.VBOX_BRIDGE_URL;
  const token = process.env.VBOX_BRIDGE_TOKEN;

  if (!bridgeUrl) {
    return localExec(bin, args, options);
  }

  let endpoint;
  let method = 'GET';

  if (args[0] === '--version') {
    endpoint = '/version';
  } else if (args[0] === 'list' && args[1] === 'vms') {
    endpoint = '/vms';
  } else if (args[0] === 'list' && args[1] === 'runningvms') {
    endpoint = '/runningvms';
  } else if (args[0] === 'showvminfo') {
    endpoint = '/info';
  } else if (args[0] === 'startvm' && args[1] === 'Cloud-Server') {
    endpoint = '/start';
    method = 'POST';
  } else if (
    args[0] === 'controlvm' &&
    args[1] === 'Cloud-Server' &&
    args[2] === 'acpipowerbutton'
  ) {
    endpoint = '/stop';
    method = 'POST';
  } else {
    return {
      ok: false,
      stdout: '',
      stderr: 'This operation is not supported by the host bridge yet.'
    };
  }

  try {
    const response = await fetch(bridgeUrl + endpoint, {
      method,
      headers: {
        'x-bridge-token': token
      },
      signal: AbortSignal.timeout(options.timeout || 10000)
    });

    if (!response.ok) {
      throw new Error('Bridge HTTP error: ' + response.status);
    }

    return await response.json();
  } catch (error) {
    return {
      ok: false,
      stdout: '',
      stderr: error.message,
      error: error.message
    };
  }
}

function resolveVBoxManagePath() {
  if (
    process.env.VBOXMANAGE_PATH &&
    fs.existsSync(process.env.VBOXMANAGE_PATH)
  ) {
    return process.env.VBOXMANAGE_PATH;
  }

  const winDefault = 'C:\\Program Files\\Oracle\\VirtualBox\\VBoxManage.exe';

  if (process.platform === 'win32' && fs.existsSync(winDefault)) {
    return winDefault;
  }

  return 'VBoxManage';
}

function parseVmList(output) {
  if (!output) return [];

  const results = [];

  for (const line of output.split(/\r?\n/)) {
    const match = /^"(.+)"\s+\{([^}]+)\}$/.exec(line.trim());

    if (match) {
      results.push({
        name: match[1],
        uuid: match[2]
      });
    }
  }

  return results;
}

function parseMachineReadableInfo(output) {
  const raw = {};
  const portForwards = [];

  for (const line of (output || '').split(/\r?\n/)) {
    const idx = line.indexOf('=');

    if (idx === -1) continue;

    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();

    if (val.startsWith('"') && val.endsWith('"')) {
      val = val.slice(1, -1);
    }

    raw[key] = val;

    if (key.startsWith('Forwarding(')) {
      const parts = val.split(',');

      if (parts.length >= 6) {
        portForwards.push({
          name: parts[0],
          protocol: parts[1],
          hostIp: parts[2] || '0.0.0.0',
          hostPort: Number(parts[3]),
          guestIp: parts[4] || '',
          guestPort: Number(parts[5])
        });
      }
    }
  }

  return {
    name: raw.name || null,
    osType: raw.ostype || null,
    state: raw.VMState || 'unknown',
    memoryMb: raw.memory ? Number(raw.memory) : null,
    cpus: raw.cpus ? Number(raw.cpus) : null,
    nic1: raw.nic1 || null,
    natNet1: raw.natnet1 || null,
    bridgeAdapter1: raw.bridgeadapter1 || null,
    portForwards
  };
}

async function checkAvailability() {
  const bin = resolveVBoxManagePath();

  const res = await safeExec(
    bin,
    ['--version'],
    { timeout: 5000 }
  );

  if (!res.ok) {
    return {
      id: 'virtualbox',
      name: 'Oracle VirtualBox',
      available: false,
      implemented: true,
      binary: bin,
      error: res.stderr || res.error ||
        'VBoxManage not accessible from current runtime'
    };
  }

  return {
    id: 'virtualbox',
    name: 'Oracle VirtualBox',
    available: true,
    implemented: true,
    version: res.stdout,
    binary: bin
  };
}

async function listVms() {
  const availability = await checkAvailability();

  if (!availability.available) {
    return { ...availability, vms: [] };
  }

  const bin = availability.binary;

  const [allRes, runningRes] = await Promise.all([
    safeExec(bin, ['list', 'vms'], { timeout: 6000 }),
    safeExec(bin, ['list', 'runningvms'], { timeout: 6000 })
  ]);

  if (!allRes.ok || !runningRes.ok) {
    return {
      ...availability,
      available: false,
      error: allRes.stderr || allRes.error ||
        runningRes.stderr || runningRes.error,
      vms: []
    };
  }

  let all = parseVmList(allRes.stdout);

  if (process.env.VBOX_BRIDGE_URL) {
    all = all.filter(vm => vm.name === 'Cloud-Server');
  }

  const runningSet = new Set(
    parseVmList(runningRes.stdout).map(v => v.uuid)
  );

  const detailed = await Promise.all(
    all.map(async (vm) => {
      const infoRes = await safeExec(
        bin,
        ['showvminfo', vm.uuid, '--machinereadable'],
        { timeout: 6000 }
      );

      const info = infoRes.ok
        ? parseMachineReadableInfo(infoRes.stdout)
        : {};

      return {
        ...vm,
        running: runningSet.has(vm.uuid),
        ...info
      };
    })
  );

  return {
    ...availability,
    vms: detailed
  };
}

async function startVm(vmName) {
  const bin = resolveVBoxManagePath();

  const res = await safeExec(
    bin,
    ['startvm', vmName, '--type', 'headless'],
    { timeout: 25000 }
  );

  if (!res.ok) {
    return {
      ok: false,
      statusCode: 502,
      error: res.stderr || res.error || 'Failed to start VM'
    };
  }

  return {
    ok: true,
    vmName,
    action: 'start',
    output: res.stdout
  };
}

async function stopVm(vmName, mode = 'acpipowerbutton') {
  const bin = resolveVBoxManagePath();

  const safeMode = mode === 'poweroff'
    ? 'poweroff'
    : 'acpipowerbutton';

  const res = await safeExec(
    bin,
    ['controlvm', vmName, safeMode],
    { timeout: 15000 }
  );

  if (!res.ok) {
    return {
      ok: false,
      statusCode: 502,
      error: res.stderr || res.error || 'Failed to stop VM'
    };
  }

  return {
    ok: true,
    vmName,
    action: safeMode,
    output: res.stdout
  };
}

async function configurePortForward(
  vmName,
  {
    ruleName = 'hybrid-private-node',
    protocol = 'tcp',
    hostIp = '127.0.0.1',
    hostPort = 5001,
    guestPort = 5001
  }
) {
  if (process.env.VBOX_BRIDGE_URL) {
  if (vmName !== 'Cloud-Server' ||
      protocol.toLowerCase() !== 'tcp' ||
      hostIp !== '127.0.0.1') {
    return {
      ok: false,
      statusCode: 400,
      error: 'Only localhost TCP forwarding for Cloud-Server is supported.'
    };
  }

  try {
    const params = new URLSearchParams({
      ruleName,
      hostPort: String(hostPort),
      guestPort: String(guestPort)
    });

    const response = await fetch(
      process.env.VBOX_BRIDGE_URL + '/nat?' + params.toString(),
      {
        method: 'POST',
        headers: {
          'x-bridge-token': process.env.VBOX_BRIDGE_TOKEN
        },
        signal: AbortSignal.timeout(120000)
      }
    );

    const result = await response.json();

    if (!response.ok || !result.ok) {
      return {
        ok: false,
        statusCode: response.ok ? 502 : response.status,
        error: result.error || result.stderr || 'NAT configuration failed',
        rollbackSuccessful: result.rollbackSuccessful
      };
    }

    return {
      ok: true,
      vmName,
      rule: {
        ruleName,
        protocol: 'tcp',
        hostIp: '127.0.0.1',
        hostPort: Number(hostPort),
        guestPort: Number(guestPort)
      },
      output: result.stdout
    };

  } catch (error) {
    return {
      ok: false,
      statusCode: 502,
      error: error.message
    };
  }
}

  const bin = resolveVBoxManagePath();

  const infoRes = await safeExec(
    bin,
    ['showvminfo', vmName, '--machinereadable'],
    { timeout: 6000 }
  );

  if (!infoRes.ok) {
    return {
      ok: false,
      statusCode: 404,
      error: infoRes.stderr || infoRes.error ||
        `VM "${vmName}" not found`
    };
  }

  const info = parseMachineReadableInfo(infoRes.stdout);

  if (info.state === 'saved') {
    return {
      ok: false,
      statusCode: 409,
      error: `VM "${vmName}" is currently in "saved" state. Start/resume the VM (or power it off) before modifying NAT port-forwarding rules.`
    };
  }

  const proto = protocol.toLowerCase() === 'udp'
    ? 'udp'
    : 'tcp';

  const ruleSpec =
    `${ruleName},${proto},${hostIp},${Number(hostPort)},,${Number(guestPort)}`;

  const cmdArgs = info.state === 'running'
    ? ['controlvm', vmName, 'natpf1', ruleSpec]
    : ['modifyvm', vmName, '--natpf1', ruleSpec];

  if (info.portForwards.some(r => r.name === ruleName)) {
    const deleteArgs = info.state === 'running'
      ? ['controlvm', vmName, 'natpf1', 'delete', ruleName]
      : ['modifyvm', vmName, '--natpf1', 'delete', ruleName];

    await safeExec(bin, deleteArgs, { timeout: 6000 });
  }

  const applyRes = await safeExec(
    bin,
    cmdArgs,
    { timeout: 8000 }
  );

  if (!applyRes.ok) {
    return {
      ok: false,
      statusCode: 502,
      error: applyRes.stderr || applyRes.error ||
        'Failed to configure NAT port forwarding'
    };
  }

  return {
    ok: true,
    vmName,
    vmState: info.state,
    rule: {
      ruleName,
      protocol: proto,
      hostIp,
      hostPort: Number(hostPort),
      guestPort: Number(guestPort)
    }
  };
}

module.exports = {
  id: 'virtualbox',
  name: 'Oracle VirtualBox',
  implemented: true,
  parseVmList,
  parseMachineReadableInfo,
  checkAvailability,
  listVms,
  startVm,
  stopVm,
  configurePortForward
};