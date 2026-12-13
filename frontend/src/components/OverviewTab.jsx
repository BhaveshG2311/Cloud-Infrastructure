import { useState } from 'react'
import StatusPill from './StatusPill'
import { api } from '../services/api'

function CloudCard({ title, item, description, onVerify, verifying }) {
  return (
    <article className="card cloud-card">
      <div className="card-top">
        <div>
          <div className="eyebrow">INFRASTRUCTURE</div>
          <h3>{title}</h3>
        </div>
        <StatusPill status={item?.status || 'Checking'} />
      </div>
      <p className="muted-text">{description}</p>
      {item?.url && <p className="endpoint">{item.url}</p>}
      <div className="meta-row">
        {item?.latencyMs !== null && item?.latencyMs !== undefined && (
          <span className="chip">Latency: {item.latencyMs} ms</span>
        )}
        {item?.details?.hostname && <span className="chip">Host: {item.details.hostname}</span>}
        {item?.details?.platform && <span className="chip">OS: {item.details.platform}</span>}
      </div>
      {item?.error && <p className="error-text">{item.error}</p>}
      <div className="card-actions">
        <button className="btn-secondary" onClick={onVerify} disabled={verifying}>
          {verifying ? 'Verifying…' : 'Verify connection'}
        </button>
      </div>
    </article>
  )
}

export default function OverviewTab({ clouds, server, appInfo, deployments, jenkins, docker, k8s, hypervisors, aws, onNavigate, onRefresh }) {
  const [verifyingTarget, setVerifyingTarget] = useState('')
  const [verifyMsg, setVerifyMsg] = useState('')

  const handleVerify = async (target) => {
    setVerifyingTarget(target)
    setVerifyMsg('')
    try {
      const res = await api.verifyCloudEndpoint({ target })
      setVerifyMsg(`${res.name}: ${res.status}${res.latencyMs !== null ? ` (${res.latencyMs} ms)` : ''}${res.error ? ` - ${res.error}` : ''}`)
      await onRefresh()
    } catch (err) {
      setVerifyMsg(err.message)
    } finally {
      setVerifyingTarget('')
    }
  }

  const vbox = hypervisors?.drivers?.find((d) => d.id === 'virtualbox')
  const primaryVm = vbox?.vms?.[0]
  const verifiedPrivate = (deployments || []).find((d) => d.target === 'PRIVATE' && d.status === 'deployed' && d.healthVerified && d.deployedUrl)
  const verifiedPublic = (deployments || []).find((d) => d.target === 'PUBLIC' && d.status === 'deployed' && d.healthVerified && d.deployedUrl)

  return (
    <>
      <section className="welcome">
        <div>
          <div className="eyebrow light">
            INFRASTRUCTURE CONTROL CENTER {appInfo?.deploymentEnv ? `• RUNNING AS ${appInfo.deploymentEnv}` : ''}
          </div>
          <h2>Hybrid Cloud Operations Dashboard</h2>
          <p>
            Deploy the unified application to your Ubuntu VirtualBox VM (Private) or AWS EC2 + Lambda (Public) via Jenkins CI/CD,
            and monitor live status, containers, Kubernetes, and firewall rules.
          </p>
          {(verifiedPrivate || verifiedPublic) && (
            <div className="row-actions" style={{ marginTop: 14 }}>
              {verifiedPrivate && (
                <a className="btn-open" href={verifiedPrivate.deployedUrl} target="_blank" rel="noopener noreferrer">
                  Open Private App ({verifiedPrivate.deployedUrl}) ↗
                </a>
              )}
              {verifiedPublic && (
                <a className="btn-open" href={verifiedPublic.deployedUrl} target="_blank" rel="noopener noreferrer">
                  Open Public App ({verifiedPublic.deployedUrl}) ↗
                </a>
              )}
            </div>
          )}
        </div>
        <div className="welcome-symbol">☁</div>
      </section>

      {verifyMsg && <div className="info-banner">{verifyMsg}</div>}

      <section className="section">
        <div className="section-heading">
          <div>
            <div className="eyebrow">ENVIRONMENTS</div>
            <h2>Cloud connectivity</h2>
          </div>
          <span className="small-muted">
            {clouds?.checkedAt ? `Checked ${new Date(clouds.checkedAt).toLocaleTimeString()}` : 'Awaiting check'}
          </span>
        </div>
        <div className="cloud-grid">
          <CloudCard
            title="Private Cloud (Ubuntu VM)"
            item={clouds?.privateCloud}
            description="Ubuntu private-node container/service hosted in VirtualBox"
            onVerify={() => handleVerify('private')}
            verifying={verifyingTarget === 'private'}
          />
          <CloudCard
            title="Public Cloud (AWS EC2 / Lambda)"
            item={clouds?.publicCloud}
            description="AWS EC2 health endpoint or API Gateway / Lambda Function URL"
            onVerify={() => handleVerify('public')}
            verifying={verifyingTarget === 'public'}
          />
        </div>
      </section>

      <section className="section summary-grid">
        <article className="card">
          <div className="card-top">
            <div>
              <div className="eyebrow">CI/CD ENGINE</div>
              <h3>Jenkins Pipeline</h3>
            </div>
            <StatusPill status={jenkins?.status || 'Checking'} />
          </div>
          <p className="muted-text">
            {jenkins?.reachable
              ? `Job: ${jenkins.jobName} • Last build #${jenkins.lastBuild?.number || 'none'}`
              : jenkins?.error || 'Jenkins not connected yet'}
          </p>
          <button className="btn-link" onClick={() => onNavigate('deployments')}>Open Deployments &amp; CI/CD →</button>
        </article>

        <article className="card">
          <div className="card-top">
            <div>
              <div className="eyebrow">CONTAINERS &amp; K8S</div>
              <h3>Docker &amp; Kubernetes</h3>
            </div>
            <StatusPill status={docker?.running ? 'Running' : 'Unavailable'} />
          </div>
          <p className="muted-text">
            Docker: {docker?.running ? `${docker.containersRunning}/${docker.containersTotal} running` : docker?.error || 'Daemon offline'}
            {' • '}
            K8s: {k8s?.clusterReachable ? `${k8s.nodes?.length || 0} node(s) ready` : 'Cluster offline/unconfigured'}
          </p>
          <button className="btn-link" onClick={() => onNavigate('containers')}>Inspect Docker &amp; K8s →</button>
        </article>

        <article className="card">
          <div className="card-top">
            <div>
              <div className="eyebrow">HYPERVISOR &amp; AWS</div>
              <h3>{hypervisors?.selection?.primary || 'virtualbox'}</h3>
            </div>
            <StatusPill status={vbox?.available ? 'Connected' : 'Unavailable'} />
          </div>
          <p className="muted-text">
            VM: {primaryVm ? `${primaryVm.name} (${primaryVm.state})` : 'No VM discovered'}
            {' • '}
            AWS: {aws?.status || 'Checking'}
          </p>
          <button className="btn-link" onClick={() => onNavigate('hypervisors')}>Manage Hypervisors &amp; AWS →</button>
        </article>
      </section>

      <section className="section lower-grid">
        <article className="card">
          <div className="eyebrow">LOCAL CONTROL PLANE HOST</div>
          <h3>Backend host metrics</h3>
          {server ? (
            <div className="info-list">
              <div><span>Hostname</span><strong>{server.hostname}</strong></div>
              <div><span>Platform / Arch</span><strong>{server.platform} ({server.architecture})</strong></div>
              <div><span>CPU Cores</span><strong>{server.cpuCount}</strong></div>
              <div><span>Memory Used</span><strong>{server.memoryUsagePercent}%</strong></div>
              <div><span>Uptime</span><strong>{Math.floor(server.uptimeSeconds / 60)} min</strong></div>
            </div>
          ) : (
            <p className="muted-text">Waiting for backend…</p>
          )}
        </article>

        <article className="card">
          <div className="eyebrow">DELIVERY WORKFLOW</div>
          <h3>CI/CD deployment policy</h3>
          <div className="pipeline-steps">
            <span>Checkout</span><i>→</i><span>Test</span><i>→</i><span>Docker</span><i>→</i><span>PRIVATE / PUBLIC</span><i>→</i><span>Verify</span>
          </div>
          <p className="muted-text">
            Direct manual deployment is disabled by project policy. Use the Deployments tab to trigger the Jenkins pipeline
            with <code>DEPLOYMENT_TARGET=PRIVATE</code> or <code>PUBLIC</code>.
          </p>
        </article>
      </section>
    </>
  )
}
