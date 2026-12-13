import { useState } from 'react'
import StatusPill from './StatusPill'
import { api } from '../services/api'

export default function ContainersK8sTab({ docker, k8s, onRefresh }) {
  const [busyId, setBusyId] = useState('')
  const [message, setMessage] = useState('')
  const [containerLogs, setContainerLogs] = useState(null)
  const [manifests, setManifests] = useState(null)
  const [k8sOutput, setK8sOutput] = useState('')
  const [applyingK8s, setApplyingK8s] = useState(false)

  const handleContainerAction = async (id, action) => {
    setBusyId(id)
    setMessage('')
    try {
      await api.dockerContainerAction(id, action)
      setMessage(`Docker ${action} executed for ${id}`)
      await onRefresh()
    } catch (err) {
      setMessage(err.message)
    } finally {
      setBusyId('')
    }
  }

  const handleViewLogs = async (id, name) => {
    try {
      const res = await api.getDockerLogs(id)
      setContainerLogs({ name, logs: res.logs || '(no output)' })
    } catch (err) {
      setMessage(err.message)
    }
  }

  const loadManifests = async () => {
    try {
      const res = await api.getK8sManifests()
      setManifests(res.manifests || [])
    } catch (err) {
      setMessage(err.message)
    }
  }

  const runK8sApply = async (dryRun) => {
    if (!dryRun && !window.confirm('Apply Kubernetes manifests to the active cluster?')) {
      return
    }
    setApplyingK8s(true)
    setK8sOutput('')
    try {
      const res = await api.applyK8sManifests({ dryRun, confirm: !dryRun })
      setK8sOutput(res.output || 'Completed.')
      await onRefresh()
    } catch (err) {
      setK8sOutput(`ERROR: ${err.message}`)
    } finally {
      setApplyingK8s(false)
    }
  }

  return (
    <div className="stack">
      {message && <div className="info-banner">{message}</div>}

      <article className="card">
        <div className="card-top">
          <div>
            <div className="eyebrow">CONTAINER RUNTIME</div>
            <h3>Docker Containers</h3>
          </div>
          <StatusPill status={docker?.running ? 'Running' : 'Unavailable'} />
        </div>
        {docker?.running ? (
          <>
            <p className="muted-text">
              Engine v{docker.serverVersion} • {docker.operatingSystem} • Running: {docker.containersRunning}/{docker.containersTotal}
            </p>
            {docker.containers?.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Name</th><th>Image</th><th>State</th><th>Status</th><th>Ports</th><th>Actions</th></tr>
                  </thead>
                  <tbody>
                    {docker.containers.map((c) => (
                      <tr key={c.id}>
                        <td><strong>{c.name}</strong></td>
                        <td><code>{c.image}</code></td>
                        <td><StatusPill status={c.state} /></td>
                        <td>{c.status}</td>
                        <td><code>{c.ports || '-'}</code></td>
                        <td className="row-actions">
                          <button className="btn-secondary btn-sm" disabled={busyId === c.id} onClick={() => handleContainerAction(c.id, 'start')}>Start</button>
                          <button className="btn-secondary btn-sm" disabled={busyId === c.id} onClick={() => handleContainerAction(c.id, 'restart')}>Restart</button>
                          <button className="btn-secondary btn-sm" disabled={busyId === c.id} onClick={() => handleContainerAction(c.id, 'stop')}>Stop</button>
                          <button className="btn-secondary btn-sm" onClick={() => handleViewLogs(c.id, c.name)}>Logs</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted-text">No containers found on this Docker daemon.</p>
            )}
          </>
        ) : (
          <p className="error-text">{docker?.error || 'Docker daemon is not running.'}</p>
        )}
      </article>

      {containerLogs && (
        <article className="card">
          <div className="card-top">
            <h3>Container Logs: {containerLogs.name}</h3>
            <button className="btn-secondary btn-sm" onClick={() => setContainerLogs(null)}>Close</button>
          </div>
          <pre className="log-box">{containerLogs.logs}</pre>
        </article>
      )}

      <article className="card">
        <div className="card-top">
          <div>
            <div className="eyebrow">ORCHESTRATION</div>
            <h3>Kubernetes Cluster ({k8s?.namespace || 'hybrid-cloud'})</h3>
          </div>
          <StatusPill status={k8s?.clusterReachable ? 'Connected' : 'Unreachable'} />
        </div>

        <div className="row-actions" style={{ marginBottom: 14 }}>
          <button className="btn-secondary" onClick={loadManifests}>Inspect k8s/ Manifests</button>
          <button className="btn-secondary" disabled={applyingK8s} onClick={() => runK8sApply(true)}>Dry-Run Validate</button>
          <button disabled={applyingK8s || !k8s?.clusterReachable} onClick={() => runK8sApply(false)}>Apply to Cluster</button>
        </div>

        {k8s?.clusterReachable ? (
          <div className="stack-sm">
            <p className="muted-text">Context: <code>{k8s.context}</code></p>
            <div className="cloud-grid">
              <div>
                <h4 className="subhead">Nodes ({k8s.nodes?.length || 0})</h4>
                {(k8s.nodes || []).map((n) => (
                  <div className="mini-row" key={n.name}>
                    <span>{n.name} ({n.kubeletVersion})</span>
                    <StatusPill status={n.ready ? 'Running' : 'Error'} />
                  </div>
                ))}
              </div>
              <div>
                <h4 className="subhead">Deployments ({k8s.deployments?.length || 0})</h4>
                {(k8s.deployments || []).map((d) => (
                  <div className="mini-row" key={d.name}>
                    <span>{d.name} ({d.readyReplicas}/{d.replicas} ready)</span>
                    <StatusPill status={d.readyReplicas === d.replicas ? 'Running' : 'Pending'} />
                  </div>
                ))}
              </div>
            </div>
            <h4 className="subhead">Pods ({k8s.pods?.length || 0})</h4>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Pod</th><th>Phase</th><th>Ready</th><th>Restarts</th></tr></thead>
                <tbody>
                  {(k8s.pods || []).map((p) => (
                    <tr key={p.name}>
                      <td><code>{p.name}</code></td>
                      <td>{p.phase}</td>
                      <td><StatusPill status={p.ready ? 'Running' : 'Pending'} /></td>
                      <td>{p.restarts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <p className="error-text">{k8s?.error || 'No reachable Kubernetes cluster detected.'}</p>
        )}

        {k8sOutput && <pre className="log-box" style={{ marginTop: 12 }}>{k8sOutput}</pre>}
      </article>

      {manifests && (
        <article className="card">
          <div className="card-top">
            <h3>Kubernetes Manifests (<code>k8s/</code>)</h3>
            <button className="btn-secondary btn-sm" onClick={() => setManifests(null)}>Close</button>
          </div>
          {manifests.map((m) => (
            <details key={m.name} className="manifest-item">
              <summary>{m.name}</summary>
              <pre className="log-box">{m.content}</pre>
            </details>
          ))}
        </article>
      )}
    </div>
  )
}
