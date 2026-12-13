const crypto = require('crypto');
const os = require('os');
const { getFirewallRules, saveFirewallRules, getConfig } = require('../config/store');
const { validateFirewallRule } = require('../utils/validation');
const { safeExec } = require('../utils/exec');

function listRules() {
  return getFirewallRules();
}

function createRule(input) {
  const validation = validateFirewallRule(input);
  if (!validation.valid) {
    return { ok: false, statusCode: 400, errors: validation.errors, warnings: validation.warnings };
  }
  const rules = getFirewallRules();
  const now = new Date().toISOString();
  const rule = {
    id: `rule-${crypto.randomBytes(4).toString('hex')}`,
    ...validation.normalized,
    appliedStatus: 'pending-apply',
    createdAt: now,
    updatedAt: now
  };
  rules.push(rule);
  saveFirewallRules(rules);
  return { ok: true, rule, warnings: validation.warnings, isDisruptive: validation.isDisruptive };
}

function updateRule(id, input) {
  const rules = getFirewallRules();
  const index = rules.findIndex((r) => r.id === id);
  if (index === -1) {
    return { ok: false, statusCode: 404, errors: ['Firewall rule not found'] };
  }
  const validation = validateFirewallRule({ ...rules[index], ...input });
  if (!validation.valid) {
    return { ok: false, statusCode: 400, errors: validation.errors, warnings: validation.warnings };
  }
  const updated = {
    ...rules[index],
    ...validation.normalized,
    appliedStatus: 'pending-apply',
    updatedAt: new Date().toISOString()
  };
  rules[index] = updated;
  saveFirewallRules(rules);
  return { ok: true, rule: updated, warnings: validation.warnings, isDisruptive: validation.isDisruptive };
}

function deleteRule(id) {
  const rules = getFirewallRules();
  const next = rules.filter((r) => r.id !== id);
  if (next.length === rules.length) {
    return { ok: false, statusCode: 404, error: 'Firewall rule not found' };
  }
  saveFirewallRules(next);
  return { ok: true, deletedId: id };
}

function generateRuleCommands(rules) {
  const config = getConfig();
  const ufwCommands = [];
  const windowsCommands = [];
  const awsSgRules = [];

  for (const rule of rules.filter((r) => r.enabled)) {
    const actionUfw = rule.action === 'ALLOW' ? 'allow' : 'deny';
    if (rule.target === 'private-vm') {
      ufwCommands.push(
        `sudo ufw ${actionUfw} from ${rule.sourceCidr} to any port ${rule.port} proto ${rule.protocol} comment "${rule.name.replace(/"/g, '')}"`
      );
    } else if (rule.target === 'host-windows') {
      const winAction = rule.action === 'ALLOW' ? 'allow' : 'block';
      windowsCommands.push(
        `netsh advfirewall firewall add rule name="HybridCloud-${rule.id}" dir=in action=${winAction} protocol=${rule.protocol.toUpperCase()} localport=${rule.port} remoteip=${rule.sourceCidr}`
      );
    } else if (rule.target === 'aws-ec2') {
      const [fromPortStr, toPortStr] = String(rule.port).split('-');
      const fromPort = Number(fromPortStr);
      const toPort = Number(toPortStr || fromPortStr);
      awsSgRules.push({
        ruleId: rule.id,
        name: rule.name,
        securityGroupId: config.aws?.securityGroupId || 'SET_AWS_SECURITY_GROUP_ID',
        action: rule.action,
        ipPermission: {
          IpProtocol: rule.protocol,
          FromPort: fromPort,
          ToPort: toPort,
          IpRanges: [{ CidrIp: rule.sourceCidr, Description: rule.name.slice(0, 100) }]
        }
      });
    }
  }

  return { ufwCommands, windowsCommands, awsSgRules };
}

async function applyRules({ dryRun = true, confirm = false, forceConfirmDisruptive = false } = {}) {
  const rules = getFirewallRules();
  const enabledRules = rules.filter((r) => r.enabled);
  const disruptiveRules = [];

  for (const rule of enabledRules) {
    const check = validateFirewallRule(rule);
    if (!check.valid) {
      return { ok: false, statusCode: 400, error: `Rule "${rule.name}" failed validation: ${check.errors.join('; ')}` };
    }
    if (check.isDisruptive) {
      disruptiveRules.push({ id: rule.id, name: rule.name, port: rule.port, action: rule.action });
    }
  }

  const commands = generateRuleCommands(enabledRules);

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      disruptiveRules,
      requiresForceConfirm: disruptiveRules.length > 0,
      preview: commands,
      message: 'Dry-run preview generated. Set confirm: true (and forceConfirmDisruptive if disruptive) to apply.'
    };
  }

  if (!confirm) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Confirmation required: set confirm: true before applying firewall rules.'
    };
  }

  if (disruptiveRules.length > 0 && !forceConfirmDisruptive) {
    return {
      ok: false,
      statusCode: 409,
      disruptiveRules,
      error: 'Potentially disruptive DENY rules detected on critical management/app ports. Explicit forceConfirmDisruptive confirmation is required.'
    };
  }

  const results = {
    privateVm: { status: 'prepared', commands: commands.ufwCommands },
    hostWindows: { status: 'prepared', commands: commands.windowsCommands },
    awsEc2: { status: 'aws-boundary-blocked', rules: commands.awsSgRules }
  };

  // Query live host firewall status if running on Linux or Windows (read-only check; never blind-lockout)
  if (os.platform() === 'win32' && commands.windowsCommands.length > 0) {
    const fwCheck = await safeExec('netsh', ['advfirewall', 'show', 'allprofiles', 'state'], { timeout: 4000 });
    results.hostWindows.hostFirewallDetected = fwCheck.ok;
    results.hostWindows.note = 'Windows Firewall rules require elevated Administrator PowerShell to modify; exact least-privilege commands generated.';
  }

  const now = new Date().toISOString();
  const updatedRules = rules.map((r) => {
    if (!r.enabled) return r;
    if (r.target === 'aws-ec2') {
      return { ...r, appliedStatus: 'aws-credentials-required', updatedAt: now };
    }
    return { ...r, appliedStatus: 'staged-validated', updatedAt: now };
  });
  saveFirewallRules(updatedRules);

  return {
    ok: true,
    dryRun: false,
    disruptiveRules,
    results,
    rules: updatedRules
  };
}

module.exports = {
  listRules,
  createRule,
  updateRule,
  deleteRule,
  generateRuleCommands,
  applyRules
};
