const fs = require('fs');
const path = require('path');
const { safeExec } = require('../utils/exec');
const { getConfig } = require('../config/store');

function getK8sDir() {
  return process.env.K8S_MANIFESTS_DIR
    ? path.resolve(process.env.K8S_MANIFESTS_DIR)
    : path.resolve(__dirname, '../../../k8s');
}

function listManifests() {
  const dir = getK8sDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((file) => /\.ya?ml$/i.test(file))
    .sort()
    .map((file) => ({
      name: file,
      path: path.join(dir, file),
      content: fs.readFileSync(path.join(dir, file), 'utf8')
    }));
}

async function getK8sStatus() {
  const config = getConfig();
  const namespace = config.k8sNamespace || 'hybrid-cloud';
  const manifests = listManifests().map(({ name }) => name);

  const versionCheck = await safeExec('kubectl', ['version', '--client', '--output=json'], { timeout: 4000 });
  if (!versionCheck.ok) {
    return {
      kubectlInstalled: false,
      clusterReachable: false,
      namespace,
      manifests,
      error: versionCheck.stderr || versionCheck.error || 'kubectl CLI not found',
      checkedAt: new Date().toISOString()
    };
  }

  const contextRes = await safeExec('kubectl', ['config', 'current-context'], { timeout: 4000 });
  if (!contextRes.ok || !contextRes.stdout) {
    return {
      kubectlInstalled: true,
      clusterReachable: false,
      context: null,
      namespace,
      manifests,
      error: contextRes.stderr || 'No active Kubernetes context configured in kubeconfig.',
      checkedAt: new Date().toISOString()
    };
  }

  const clusterInfo = await safeExec('kubectl', ['get', 'nodes', '-o', 'json'], { timeout: 6000 });
  if (!clusterInfo.ok) {
    return {
      kubectlInstalled: true,
      clusterReachable: false,
      context: contextRes.stdout,
      namespace,
      manifests,
      error: clusterInfo.stderr || clusterInfo.error || 'Kubernetes cluster is unreachable',
      checkedAt: new Date().toISOString()
    };
  }

  let nodes = [];
  try {
    const parsed = JSON.parse(clusterInfo.stdout);
    nodes = (parsed.items || []).map((node) => ({
      name: node.metadata?.name,
      ready: (node.status?.conditions || []).find((c) => c.type === 'Ready')?.status === 'True',
      kubeletVersion: node.status?.nodeInfo?.kubeletVersion,
      osImage: node.status?.nodeInfo?.osImage
    }));
  } catch {
    nodes = [];
  }

  const resourcesRes = await safeExec(
    'kubectl',
    ['get', 'deployments,pods,services,configmaps', '-n', namespace, '-o', 'json'],
    { timeout: 6000 }
  );

  const deployments = [];
  const pods = [];
  const services = [];
  const configMaps = [];

  if (resourcesRes.ok && resourcesRes.stdout) {
    try {
      const list = JSON.parse(resourcesRes.stdout);
      for (const item of list.items || []) {
        if (item.kind === 'Deployment') {
          deployments.push({
            name: item.metadata?.name,
            replicas: item.spec?.replicas ?? 0,
            readyReplicas: item.status?.readyReplicas ?? 0,
            availableReplicas: item.status?.availableReplicas ?? 0
          });
        } else if (item.kind === 'Pod') {
          pods.push({
            name: item.metadata?.name,
            phase: item.status?.phase,
            ready: (item.status?.containerStatuses || []).every((c) => c.ready),
            restarts: (item.status?.containerStatuses || []).reduce((acc, c) => acc + (c.restartCount || 0), 0)
          });
        } else if (item.kind === 'Service') {
          services.push({
            name: item.metadata?.name,
            type: item.spec?.type,
            clusterIP: item.spec?.clusterIP,
            ports: (item.spec?.ports || []).map((p) => `${p.port}${p.nodePort ? `:${p.nodePort}` : ''}/${p.protocol}`).join(', ')
          });
        } else if (item.kind === 'ConfigMap') {
          configMaps.push({
            name: item.metadata?.name,
            keys: Object.keys(item.data || {})
          });
        }
      }
    } catch {
      // Keep empty arrays if parse fails
    }
  }

  return {
    kubectlInstalled: true,
    clusterReachable: true,
    context: contextRes.stdout,
    namespace,
    manifests,
    nodes,
    deployments,
    pods,
    services,
    configMaps,
    checkedAt: new Date().toISOString()
  };
}

async function applyManifests({ dryRun = true, confirm = false } = {}) {
  if (!dryRun && !confirm) {
    return { ok: false, statusCode: 400, error: 'Explicit confirmation (confirm: true) is required to apply Kubernetes manifests.' };
  }
  const dir = getK8sDir();
  if (!fs.existsSync(dir)) {
    return { ok: false, statusCode: 404, error: 'Kubernetes manifests directory not found' };
  }

  const args = ['apply', '-k', dir];
  if (dryRun) {
    args.push('--dry-run=client');
  }
  const result = await safeExec('kubectl', args, { timeout: 20000 });
  if (!result.ok) {
    return {
      ok: false,
      statusCode: 502,
      dryRun,
      error: result.stderr || result.error || 'kubectl apply failed',
      stdout: result.stdout
    };
  }
  return {
    ok: true,
    dryRun,
    output: result.stdout
  };
}

module.exports = {
  getK8sDir,
  listManifests,
  getK8sStatus,
  applyManifests
};
