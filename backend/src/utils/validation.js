const ADMIN_PORTS = new Set([22, 3389, 5985, 5986]);
const PROTECTED_LOCAL_PORTS = new Set([5000, 5001, 5173, 8080]);

function validateHttpUrl(value, { allowEmpty = true } = {}) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return allowEmpty ? { valid: true, value: '' } : { valid: false, error: 'URL is required' };
  }
  const trimmed = String(value).trim();
  try {
    const parsed = new URL(trimmed);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { valid: false, error: 'URL must use http:// or https://' };
    }
    return { valid: true, value: trimmed.replace(/\/+$/, '') };
  } catch {
    return { valid: false, error: 'Invalid URL format' };
  }
}

function validatePort(portInput) {
  const str = String(portInput ?? '').trim();
  if (/^\d+$/.test(str)) {
    const n = Number(str);
    if (n >= 1 && n <= 65535) return { valid: true, value: str, ports: [n] };
    return { valid: false, error: 'Port must be between 1 and 65535' };
  }
  const rangeMatch = /^(\d+)-(\d+)$/.exec(str);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    if (start >= 1 && end <= 65535 && start < end) {
      return { valid: true, value: str, ports: [start, end] };
    }
  }
  return { valid: false, error: 'Port must be a number (1-65535) or range (e.g. 8000-8010)' };
}

function validateCidr(cidrInput) {
  const str = String(cidrInput ?? '').trim();
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(str);
  if (!match) {
    return { valid: false, error: 'Source CIDR must be valid IPv4 CIDR notation (e.g. 192.168.1.0/24 or 10.0.2.2/32)' };
  }
  const octets = match.slice(1, 5).map(Number);
  const prefix = Number(match[5]);
  if (octets.some((o) => o < 0 || o > 255) || prefix < 0 || prefix > 32) {
    return { valid: false, error: 'Invalid IPv4 octets or prefix length (0-32)' };
  }
  return { valid: true, value: str };
}

function validateFirewallRule(input) {
  const errors = [];
  const warnings = [];

  const name = String(input.name || '').trim();
  if (!name || name.length > 80) {
    errors.push('Rule name is required (max 80 characters)');
  }

  const target = String(input.target || 'private-vm').trim();
  if (!['private-vm', 'host-windows', 'aws-ec2'].includes(target)) {
    errors.push('Target must be one of: private-vm, host-windows, aws-ec2');
  }

  const portCheck = validatePort(input.port);
  if (!portCheck.valid) errors.push(portCheck.error);

  const protocol = String(input.protocol || '').toLowerCase().trim();
  if (!['tcp', 'udp'].includes(protocol)) {
    errors.push('Protocol must be tcp or udp');
  }

  const cidrCheck = validateCidr(input.sourceCidr);
  if (!cidrCheck.valid) errors.push(cidrCheck.error);

  const destination = String(input.destination || 'any').trim();
  if (!destination || destination.length > 80 || /[;&|`$]/.test(destination)) {
    errors.push('Destination must be a valid host, CIDR, or "any" without shell metacharacters');
  }

  const action = String(input.action || '').toUpperCase().trim();
  if (!['ALLOW', 'DENY'].includes(action)) {
    errors.push('Action must be ALLOW or DENY');
  }

  if (errors.length === 0 && action === 'ALLOW' && cidrCheck.value === '0.0.0.0/0') {
    const involvesAdminPort = portCheck.ports.some((p) => ADMIN_PORTS.has(p));
    if (involvesAdminPort) {
      errors.push('Least-privilege policy blocks allowing 0.0.0.0/0 on administrative ports (22, 3389, 5985, 5986). Restrict to your trusted IP/CIDR.');
    } else {
      warnings.push('Allowing 0.0.0.0/0 opens this port to all sources; prefer a specific subnet CIDR.');
    }
  }

  const isDisruptive =
    action === 'DENY' &&
    portCheck.valid &&
    portCheck.ports.some((p) => ADMIN_PORTS.has(p) || PROTECTED_LOCAL_PORTS.has(p));

  if (isDisruptive) {
    warnings.push(`Potentially disruptive rule: DENY on port ${portCheck.value} may sever SSH, dashboard, or management connectivity.`);
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    isDisruptive,
    normalized: {
      name,
      target,
      port: portCheck.value,
      protocol,
      sourceCidr: cidrCheck.value,
      destination,
      action,
      enabled: input.enabled !== false
    }
  };
}

function validateDeploymentRequest(body = {}) {
  const target = String(body.target || '').toUpperCase().trim();
  if (!['PRIVATE', 'PUBLIC'].includes(target)) {
    return { valid: false, error: 'target must be PRIVATE or PUBLIC' };
  }
  const hypervisor = String(body.hypervisor || 'virtualbox').toLowerCase().trim();
  if (!['virtualbox', 'hyperv', 'vmware', 'multi-hypervisor'].includes(hypervisor)) {
    return { valid: false, error: 'Unsupported hypervisor selection' };
  }
  const notes = String(body.notes || '').slice(0, 300).trim();
  return {
    valid: true,
    value: {
      target,
      hypervisor,
      notes,
      approveAwsDeploy: Boolean(body.approveAwsDeploy)
    }
  };
}

function validateSafeIdentifier(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_.:-]{1,128}$/.test(id);
}

module.exports = {
  ADMIN_PORTS,
  PROTECTED_LOCAL_PORTS,
  validateHttpUrl,
  validatePort,
  validateCidr,
  validateFirewallRule,
  validateDeploymentRequest,
  validateSafeIdentifier
};
