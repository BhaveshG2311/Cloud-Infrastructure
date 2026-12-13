import { useCallback, useEffect, useState } from 'react'
import { api } from './services/api'
import OverviewTab from './components/OverviewTab'
import MonitoringTab from './components/MonitoringTab'
import DeploymentsTab from './components/DeploymentsTab'
import ContainersK8sTab from './components/ContainersK8sTab'
import FirewallTab from './components/FirewallTab'
import HypervisorsAwsTab from './components/HypervisorsAwsTab'
import ConfigTab from './components/ConfigTab'

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: '◫' },
  { id: 'monitoring', label: 'Server Monitoring', icon: '▤' },
  { id: 'deployments', label: 'Deployments & CI/CD', icon: '⇄' },
  { id: 'containers', label: 'Docker & Kubernetes', icon: '⌁' },
  { id: 'firewall', label: 'Firewall & Security', icon: '⛨' },
  { id: 'hypervisors', label: 'Hypervisors & AWS', icon: '◩' },
  { id: 'config', label: 'Configuration', icon: '⚙' }
]

export default function App() {
  const [activeTab, setActiveTab] = useState('overview')
  const [clouds, setClouds] = useState(null)
  const [server, setServer] = useState(null)
  const [appInfo, setAppInfo] = useState(null)
  const [monitoring, setMonitoring] = useState(null)
  const [deployments, setDeployments] = useState([])
  const [jenkins, setJenkins] = useState(null)
  const [docker, setDocker] = useState(null)
  const [k8s, setK8s] = useState(null)
  const [firewallRules, setFirewallRules] = useState([])
  const [hypervisors, setHypervisors] = useState(null)
  const [aws, setAws] = useState(null)
  const [config, setConfig] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const refreshAll = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [
        cloudData,
        serverData,
        appInfoData,
        monitoringData,
        depData,
        jenkinsData,
        dockerData,
        k8sData,
        fwData,
        hypData,
        awsData,
        cfgData
      ] = await Promise.all([
        api.getCloudStatus(),
        api.getServerInfo(),
        api.getAppInfo().catch(() => null),
        api.getMonitoring(),
        api.getDeployments(),
        api.getJenkinsStatus(),
        api.getDockerStatus(),
        api.getK8sStatus(),
        api.getFirewallRules(),
        api.getHypervisors(),
        api.getAwsStatus(),
        api.getConfig()
      ])

      setClouds(cloudData)
      setServer(serverData)
      setAppInfo(appInfoData)
      setMonitoring(monitoringData)
      setDeployments(depData.deployments || [])
      setJenkins(jenkinsData)
      setDocker(dockerData)
      setK8s(k8sData)
      setFirewallRules(fwData.rules || [])
      setHypervisors(hypData)
      setAws(awsData)
      setConfig(cfgData)
    } catch (err) {
      setError(err.message || 'Backend is unavailable')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshAll()
  }, [refreshAll])

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0]

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-mark">HC</div>
        <div className="brand-name">Hybrid<span>Cloud</span></div>
        <div className="side-label">CONTROL PLANE</div>
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={activeTab === item.id ? 'nav-item active' : 'nav-item'}
            onClick={() => setActiveTab(item.id)}
          >
            <span>{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
        <div className="sidebar-bottom">
          Hybrid Cloud Project
          <br />
          <span className="small-muted">v1.1 • Real API Mode</span>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <div className="eyebrow">
              CLOUD MANAGEMENT {appInfo?.deploymentEnv ? `• ENV: ${appInfo.deploymentEnv}` : ''}
            </div>
            <h1>{currentNav.label}</h1>
          </div>
          <button onClick={refreshAll} disabled={loading}>
            {loading ? 'Refreshing…' : '↻ Refresh all'}
          </button>
        </header>

        {error && (
          <div className="alert">
            <strong>Backend Connection Error:</strong> {error}. Make sure the Express backend is running on port 5000.
          </div>
        )}

        {activeTab === 'overview' && (
          <OverviewTab
            clouds={clouds}
            server={server}
            appInfo={appInfo}
            deployments={deployments}
            jenkins={jenkins}
            docker={docker}
            k8s={k8s}
            hypervisors={hypervisors}
            aws={aws}
            onNavigate={setActiveTab}
            onRefresh={refreshAll}
          />
        )}

        {activeTab === 'monitoring' && (
          <MonitoringTab
            monitoring={monitoring}
            aws={aws}
            onRefresh={refreshAll}
            loading={loading}
          />
        )}

        {activeTab === 'deployments' && (
          <DeploymentsTab
            deployments={deployments}
            jenkins={jenkins}
            hypervisors={hypervisors}
            aws={aws}
            config={config}
            onRefresh={refreshAll}
          />
        )}

        {activeTab === 'containers' && (
          <ContainersK8sTab
            docker={docker}
            k8s={k8s}
            onRefresh={refreshAll}
          />
        )}

        {activeTab === 'firewall' && (
          <FirewallTab
            rules={firewallRules}
            onRefresh={refreshAll}
          />
        )}

        {activeTab === 'hypervisors' && (
          <HypervisorsAwsTab
            hypervisors={hypervisors}
            aws={aws}
            onRefresh={refreshAll}
          />
        )}

        {activeTab === 'config' && (
          <ConfigTab
            config={config}
            onRefresh={refreshAll}
          />
        )}

        <footer>
          Hybrid Cloud Management Platform <span>•</span> VirtualBox + Docker + Kubernetes + Jenkins + AWS Ready
        </footer>
      </main>
    </div>
  )
}
