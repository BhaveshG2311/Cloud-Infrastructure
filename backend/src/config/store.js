const fs = require('fs');
const path = require('path');

const DEFAULT_DATA_DIR = path.resolve(__dirname, '../../data');

function getDataDir() {
  return process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : DEFAULT_DATA_DIR;
}

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function readJsonFile(filename, fallbackValue) {
  const dir = getDataDir();
  ensureDir(dir);
  const filePath = path.join(dir, filename);
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(fallbackValue, null, 2), 'utf8');
    return JSON.parse(JSON.stringify(fallbackValue));
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return JSON.parse(JSON.stringify(fallbackValue));
  }
}

function writeJsonFile(filename, data) {
  const dir = getDataDir();
  ensureDir(dir);
  const filePath = path.join(dir, filename);
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
  return data;
}

function getDefaultConfig() {
  return {
    privateCloudUrl: process.env.PRIVATE_CLOUD_URL || 'http://127.0.0.1:5001',
    privateAppUrl: process.env.PRIVATE_APP_URL || 'http://127.0.0.1:3000',
    publicCloudHealthUrl: process.env.PUBLIC_CLOUD_HEALTH_URL || '',
    publicAppUrl: process.env.PUBLIC_APP_URL || '',
    healthTimeoutMs: Number(process.env.HEALTH_TIMEOUT_MS || 3000),
    jenkinsUrl: process.env.JENKINS_URL || '',
    jenkinsJob: process.env.JENKINS_JOB || 'hybrid-cloud-pipeline',
    k8sNamespace: process.env.K8S_NAMESPACE || 'hybrid-cloud',
    hypervisor: {
      primary: process.env.PRIMARY_HYPERVISOR || 'virtualbox',
      secondary: process.env.SECONDARY_HYPERVISOR ? [process.env.SECONDARY_HYPERVISOR] : [],
      multiHypervisorEnabled: process.env.MULTI_HYPERVISOR === 'true',
      vmName: process.env.VBOX_VM_NAME || 'Cloud-Server'
    },
    aws: {
      region: process.env.AWS_REGION || 'us-east-1',
      ec2InstanceId: process.env.EC2_INSTANCE_ID || '',
      securityGroupId: process.env.AWS_SECURITY_GROUP_ID || '',
      lambdaFunctionName: process.env.AWS_LAMBDA_FUNCTION_NAME || 'hybrid-cloud-public-health'
    }
  };
}

function getDefaultFirewallRules() {
  return [
    {
      id: 'rule-private-node-5001',
      name: 'Allow private-node API from VirtualBox NAT/LAN',
      target: 'private-vm',
      port: '5001',
      protocol: 'tcp',
      sourceCidr: '10.0.2.0/24',
      destination: '10.0.2.15',
      action: 'ALLOW',
      enabled: true,
      appliedStatus: 'pending-apply',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: 'rule-private-ssh-restricted',
      name: 'Allow SSH on Ubuntu VM from host-only/NAT gateway',
      target: 'private-vm',
      port: '22',
      protocol: 'tcp',
      sourceCidr: '10.0.2.2/32',
      destination: '10.0.2.15',
      action: 'ALLOW',
      enabled: true,
      appliedStatus: 'pending-apply',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: 'rule-aws-ec2-http',
      name: 'Allow HTTP/API health endpoint on AWS EC2 (trusted CIDR)',
      target: 'aws-ec2',
      port: '5000',
      protocol: 'tcp',
      sourceCidr: '203.0.113.10/32',
      destination: 'ec2-instance',
      action: 'ALLOW',
      enabled: true,
      appliedStatus: 'aws-pending',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  ];
}

function getConfig() {
  const defaults = getDefaultConfig();
  const saved = readJsonFile('config.json', defaults);
  return {
    ...defaults,
    ...saved,
    hypervisor: { ...defaults.hypervisor, ...(saved.hypervisor || {}) },
    aws: { ...defaults.aws, ...(saved.aws || {}) }
  };
}

function saveConfig(patch) {
  const current = getConfig();
  const next = {
    ...current,
    ...patch,
    hypervisor: { ...current.hypervisor, ...(patch.hypervisor || {}) },
    aws: { ...current.aws, ...(patch.aws || {}) }
  };
  return writeJsonFile('config.json', next);
}

function getDeployments() {
  return readJsonFile('deployments.json', []);
}

function saveDeployments(deployments) {
  return writeJsonFile('deployments.json', deployments.slice(0, 100));
}

function getFirewallRules() {
  return readJsonFile('firewall.json', getDefaultFirewallRules());
}

function saveFirewallRules(rules) {
  return writeJsonFile('firewall.json', rules);
}

module.exports = {
  getDataDir,
  getConfig,
  saveConfig,
  getDeployments,
  saveDeployments,
  getFirewallRules,
  saveFirewallRules
};
