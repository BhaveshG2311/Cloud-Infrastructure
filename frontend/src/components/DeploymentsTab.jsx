import { useEffect, useState } from 'react'
import StatusPill from './StatusPill'
import { api } from '../services/api'

const ACTIVE_STATES = new Set(['queued-in-jenkins', 'building', 'verifying'])

export default function DeploymentsTab({ deployments, jenkins, hypervisors, aws, config, onRefresh }) {
  const [target, setTarget] = useState('PRIVATE')
  const [hypervisor, setHypervisor] = useState(hypervisors?.selection?.primary || 'virtualbox')
  const [notes, setNotes] = useState('')
  const [approveAwsDeploy, setApproveAwsDeploy] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [selectedLogs, setSelectedLogs] = useState(null)
  const [jenkinsLogs, setJenkinsLogs] = useState(null)

  const hasActiveDeployment = (deployments || []).some((d) => ACTIVE_STATES.has(d.status))

  useEffect(() => {
    if (!hasActiveDeployment) return undefined
    const timer = setInterval(() => {
      onRefresh()
    }, 3000)
    return () => clearInterval(timer)
  }, [hasActiveDeployment, onRefresh])

  const handleDeploy = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    setFeedback(null)
    try {
      const res = await api.triggerDeployment({ target, hypervisor, notes, approveAwsDeploy })
      setFeedback({
        type: 'good',
        message: `Pipeline queued in Jenkins (${res.deployment?.id}). Tracking live progress…`
      })
      setNotes('')
      await onRefresh()
    } catch (err) {
      setFeedback({ type: 'bad', message: err.message })
      await onRefresh()
    } finally {
      setSubmitting(false)
    }
  }

  const syncOne = async (id) => {
    try {
      await api.syncDeployment(id)
      await onRefresh()
    } catch (err) {
      setFeedback({ type: 'bad', message: err.message })
    }
  }

  const viewLogs = async (id) => {
    try {
      const data = await api.getDeploymentLogs(id)
      setSelectedLogs(data)
    } catch (err) {
      setFeedback({ type: 'bad', message: err.message })
    }
  }

  const verifyHealth = async (id) => {
    try {
      const res = await api.verifyDeployment(id)
      setFeedback({
        type: res.health?.reachable ? 'good' : 'bad',
        message: res.health?.reachable
          ? `Live application verified at ${res.health.url}`
          : `Verification failed: ${res.health?.error || 'Unreachable'}`
      })
      await onRefresh()
    } catch (err) {
      setFeedback({ type: 'bad', message: err.message })
    }
  }

  const viewJenkinsBuildLog = async (buildNum) => {
    try {
      const res = await api.getJenkinsBuildLogs(buildNum)
      setJenkinsLogs(res)
    } catch (err) {
      setFeedback({ type: 'bad', message: err.message })
    }
  }

  const latestActive = (deployments || []).find((d) => ACTIVE_STATES.has(d.status))
  const latestVerifiedPrivate = (deployments || []).find(
    (d) => d.target === 'PRIVATE' && d.status === 'deployed' && d.healthVerified && d.deployedUrl
  )
  const latestVerifiedPublic = (deployments || []).find(
    (d) => d.target === 'PUBLIC' && d.status === 'deployed' && d.healthVerified && d.deployedUrl
  )

  return (
    <div className="stack">
      {(latestVerifiedPrivate || latestVerifiedPublic) && (
        <div className="cloud-grid">
          {latestVerifiedPrivate && (
            <article className="card deployed-banner">
              <div className="card-top">
                <div>
                  <div className="eyebrow">PRIVATE DEPLOYMENT LIVE</div>
                  <h3>Ubuntu VirtualBox Application</h3>
                </div>
                <StatusPill status="Deployed" />
              </div>
              <p className="endpoint">{latestVerifiedPrivate.deployedUrl}</p>
              <div className="card-actions">
                <a
                  className="btn-open"
                  href={latestVerifiedPrivate.deployedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open Private App ↗
                </a>
                <button className="btn-secondary btn-sm" onClick={() => verifyHealth(latestVerifiedPrivate.id)}>
                  Re-verify
                </button>
              </div>
            </article>
          )}

          {latestVerifiedPublic && (
            <article className="card deployed-banner">
              <div className="card-top">
                <div>
                  <div className="eyebrow">PUBLIC DEPLOYMENT LIVE</div>
                  <h3>AWS EC2 + Lambda Application</h3>
                </div>
                <StatusPill status="Deployed" />
              </div>
              <p className="endpoint">{latestVerifiedPublic.deployedUrl}</p>
              <div className="card-actions">
                <a
                  className="btn-open"
                  href={latestVerifiedPublic.deployedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open Public App ↗
                </a>
                <button className="btn-secondary btn-sm" onClick={() => verifyHealth(latestVerifiedPublic.id)}>
                  Re-verify
                </button>
              </div>
            </article>
          )}
        </div>
      )}

      {latestActive && (
        <article className="card">
          <div className="card-top">
            <div>
              <div className="eyebrow">LIVE PIPELINE PROGRESS (AUTO-POLLING)</div>
              <h3>
                {latestActive.target} Deployment <code>{latestActive.id}</code>
              </h3>
            </div>
            <StatusPill status={latestActive.status} />
          </div>
          <p className="muted-text">
            {latestActive.pipelineStatus}
            {latestActive.jenkinsBuildNumber ? ` • Jenkins Build #${latestActive.jenkinsBuildNumber}` : ''}
          </p>
          {latestActive.stages?.length > 0 && (
            <div className="pipeline-steps">
              {latestActive.stages.map((st) => (
                <span key={st.name}>
                  {st.name} ({st.status})
                </span>
              ))}
            </div>
          )}
        </article>
      )}

      <div className="cloud-grid">
        <article className="card">
          <div className="eyebrow">CI/CD DEPLOYMENT TRIGGER</div>
          <h3>Deploy Hybrid Cloud App via Jenkins</h3>
          <p className="muted-text">
            Deploys the unified application stack to your chosen cloud via Jenkins <code>DEPLOYMENT_TARGET</code>.
            A deployed URL is displayed only after Jenkins succeeds and live HTTP 200 verification passes.
          </p>

          <form className="form-grid" onSubmit={handleDeploy}>
            <label>
              <span>Deployment Target</span>
              <div className="segmented">
                <button
                  type="button"
                  className={target === 'PRIVATE' ? 'seg active' : 'seg'}
                  onClick={() => setTarget('PRIVATE')}
                >
                  PRIVATE (Ubuntu VM)
                </button>
                <button
                  type="button"
                  className={target === 'PUBLIC' ? 'seg active' : 'seg'}
                  onClick={() => setTarget('PUBLIC')}
                >
                  PUBLIC (AWS EC2 + Lambda)
                </button>
              </div>
            </label>

            <div className="meta-row">
              <span className="chip">
                Target App URL:{' '}
                {target === 'PRIVATE'
                  ? (config?.privateAppUrl || 'Not configured')
                  : (config?.publicAppUrl || 'Not configured')}
              </span>
            </div>

            <label>
              <span>Hypervisor Profile</span>
              <select value={hypervisor} onChange={(e) => setHypervisor(e.target.value)}>
                <option value="virtualbox">Oracle VirtualBox</option>
                <option value="multi-hypervisor">Multi-Hypervisor Profile</option>
                <option value="hyperv">Microsoft Hyper-V</option>
                <option value="vmware">VMware Workstation/Player</option>
              </select>
            </label>

            <label>
              <span>Deployment Notes</span>
              <input
                type="text"
                placeholder="e.g. Deploy v1.1 to Ubuntu VM"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>

            {target === 'PUBLIC' && (
              <div className="alert">
                <strong>AWS Security Boundary:</strong>{' '}
                {aws?.connected
                  ? 'AWS credentials detected. Check approval below to allow Jenkins to execute the AWS stage.'
                  : 'AWS credentials are NOT configured yet. Jenkins will test, build, package Lambda, and stop safely at the AWS approval boundary without creating paid resources.'}
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={approveAwsDeploy}
                    onChange={(e) => setApproveAwsDeploy(e.target.checked)}
                  />
                  <span>Approve AWS deployment stage (APPROVE_AWS_DEPLOY=true)</span>
                </label>
              </div>
            )}

            <button type="submit" disabled={submitting}>
              {submitting ? 'Triggering Jenkins…' : `Deploy to ${target} Cloud`}
            </button>
          </form>

          {feedback && (
            <div className={feedback.type === 'good' ? 'info-banner' : 'alert'} style={{ marginTop: 12 }}>
              {feedback.message}
            </div>
          )}
        </article>

        <article className="card">
          <div className="card-top">
            <div>
              <div className="eyebrow">JENKINS SERVER</div>
              <h3>Pipeline Status</h3>
            </div>
            <StatusPill status={jenkins?.status || 'Not configured'} />
          </div>
          {jenkins?.reachable ? (
            <>
              <div className="info-list">
                <div><span>Jenkins URL</span><strong>{jenkins.jenkinsUrl}</strong></div>
                <div><span>Pipeline Job</span><strong>{jenkins.jobName}</strong></div>
                <div><span>In Queue</span><strong>{jenkins.inQueue ? 'Yes' : 'No'}</strong></div>
              </div>
              <h4 className="subhead">Recent Builds</h4>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>#</th><th>Result</th><th>Time</th><th>Logs</th></tr>
                  </thead>
                  <tbody>
                    {(jenkins.builds || []).map((b) => (
                      <tr key={b.number}>
                        <td>#{b.number}</td>
                        <td><StatusPill status={b.building ? 'Building' : b.result || 'Unknown'} /></td>
                        <td>{b.timestamp ? new Date(b.timestamp).toLocaleTimeString() : '-'}</td>
                        <td>
                          <button className="btn-secondary btn-sm" onClick={() => viewJenkinsBuildLog(b.number)}>
                            Console
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="stack-sm">
              <p className="error-text">{jenkins?.error || 'Jenkins is not connected.'}</p>
              <p className="muted-text">
                Start Jenkins (<code>docker compose -f jenkins/docker-compose.jenkins.yml up -d</code>) and set <code>JENKINS_URL</code>, <code>JENKINS_USER</code>, and <code>JENKINS_API_TOKEN</code> in backend <code>.env</code>.
              </p>
            </div>
          )}
        </article>
      </div>

      <article className="card">
        <div className="section-heading">
          <div>
            <div className="eyebrow">AUDIT TRAIL</div>
            <h3>Deployment History</h3>
          </div>
        </div>
        {deployments?.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Target</th>
                  <th>Status</th>
                  <th>Deployed App URL</th>
                  <th>Timestamp</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {deployments.map((d) => (
                  <tr key={d.id}>
                    <td><code>{d.id}</code></td>
                    <td><strong>{d.target}</strong><div className="small-muted">{d.hypervisor}</div></td>
                    <td>
                      <StatusPill status={d.status} />
                      <div className="small-muted">{d.pipelineStatus}</div>
                    </td>
                    <td>
                      {d.status === 'deployed' && d.healthVerified && d.deployedUrl ? (
                        <a href={d.deployedUrl} target="_blank" rel="noopener noreferrer">
                          {d.deployedUrl} ↗
                        </a>
                      ) : (
                        <span className="small-muted">Not deployed</span>
                      )}
                    </td>
                    <td>{new Date(d.createdAt).toLocaleString()}</td>
                    <td className="row-actions">
                      {ACTIVE_STATES.has(d.status) && (
                        <button className="btn-secondary btn-sm" onClick={() => syncOne(d.id)}>Sync</button>
                      )}
                      <button className="btn-secondary btn-sm" onClick={() => viewLogs(d.id)}>Logs</button>
                      <button className="btn-secondary btn-sm" onClick={() => verifyHealth(d.id)}>Verify</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted-text">No deployments recorded yet.</p>
        )}
      </article>

      {selectedLogs && (
        <article className="card">
          <div className="card-top">
            <h3>Deployment Logs ({selectedLogs.id})</h3>
            <button className="btn-secondary btn-sm" onClick={() => setSelectedLogs(null)}>Close</button>
          </div>
          <pre className="log-box">{(selectedLogs.logs || []).join('\n')}</pre>
          {selectedLogs.jenkinsConsole && (
            <>
              <h4 className="subhead">Jenkins Console Output</h4>
              <pre className="log-box">{selectedLogs.jenkinsConsole}</pre>
            </>
          )}
        </article>
      )}

      {jenkinsLogs && (
        <article className="card">
          <div className="card-top">
            <h3>Jenkins Build #{jenkinsLogs.buildNumber} Console</h3>
            <button className="btn-secondary btn-sm" onClick={() => setJenkinsLogs(null)}>Close</button>
          </div>
          <pre className="log-box">{jenkinsLogs.logs}</pre>
        </article>
      )}
    </div>
  )
}
