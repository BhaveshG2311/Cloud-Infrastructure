const API_BASE = import.meta.env.VITE_API_URL ?? ''

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  })

  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const msg =
      data.error ||
      (Array.isArray(data.errors) ? data.errors.join('; ') : null) ||
      `Request failed with HTTP ${response.status}`
    const err = new Error(msg)
    err.status = response.status
    err.data = data
    throw err
  }
  return data
}

export const api = {
  getCloudStatus: () => request('/api/cloud-status'),
  verifyCloudEndpoint: (payload) =>
    request('/api/cloud/verify', { method: 'POST', body: JSON.stringify(payload) }),
  getServerInfo: () => request('/api/server-info'),
  getAppInfo: () => request('/api/app-info'),
  getMonitoring: () => request('/api/monitoring'),

  getConfig: () => request('/api/config'),
  updateConfig: (payload) =>
    request('/api/config', { method: 'PUT', body: JSON.stringify(payload) }),

  getDeployments: () => request('/api/deployments'),
  triggerDeployment: (payload) =>
    request('/api/deployments', { method: 'POST', body: JSON.stringify(payload) }),
  syncDeployment: (id) =>
    request(`/api/deployments/${encodeURIComponent(id)}/sync`, { method: 'POST' }),
  getDeploymentLogs: (id) => request(`/api/deployments/${encodeURIComponent(id)}/logs`),
  verifyDeployment: (id) =>
    request(`/api/deployments/${encodeURIComponent(id)}/verify`, { method: 'POST' }),

  getJenkinsStatus: () => request('/api/jenkins/status'),
  getJenkinsBuildLogs: (num) => request(`/api/jenkins/builds/${num}/logs`),

  getDockerStatus: () => request('/api/docker/status'),
  dockerContainerAction: (id, action) =>
    request(`/api/docker/containers/${encodeURIComponent(id)}/action`, {
      method: 'POST',
      body: JSON.stringify({ action })
    }),
  getDockerLogs: (id) => request(`/api/docker/containers/${encodeURIComponent(id)}/logs`),

  getK8sStatus: () => request('/api/k8s/status'),
  getK8sManifests: () => request('/api/k8s/manifests'),
  applyK8sManifests: (payload) =>
    request('/api/k8s/apply', { method: 'POST', body: JSON.stringify(payload) }),

  getFirewallRules: () => request('/api/firewall/rules'),
  createFirewallRule: (rule) =>
    request('/api/firewall/rules', { method: 'POST', body: JSON.stringify(rule) }),
  updateFirewallRule: (id, rule) =>
    request(`/api/firewall/rules/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(rule)
    }),
  deleteFirewallRule: (id) =>
    request(`/api/firewall/rules/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  applyFirewallRules: (payload) =>
    request('/api/firewall/apply', { method: 'POST', body: JSON.stringify(payload) }),

  getHypervisors: () => request('/api/hypervisors'),
  selectHypervisors: (payload) =>
    request('/api/hypervisors/select', { method: 'POST', body: JSON.stringify(payload) }),
  hypervisorVmAction: (driver, vmName, payload) =>
    request(`/api/hypervisors/${encodeURIComponent(driver)}/vms/${encodeURIComponent(vmName)}/action`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  configureVboxPortForward: (vmName, payload) =>
    request(`/api/hypervisors/virtualbox/vms/${encodeURIComponent(vmName)}/port-forward`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  getAwsStatus: () => request('/api/aws/status'),
  packageAwsLambda: () => request('/api/aws/lambda/package', { method: 'POST' })
}
