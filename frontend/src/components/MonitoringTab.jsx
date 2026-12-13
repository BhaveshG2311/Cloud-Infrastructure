import StatusPill from './StatusPill'

function formatBytes(bytes) {
  if (!bytes) return '0 B'
  const gb = bytes / (1024 * 1024 * 1024)
  if (gb >= 1) return `${gb.toFixed(2)} GB`
  return `${(bytes / (1024 * 1024)).toFixed(0)} MB`
}

export default function MonitoringTab({ monitoring, aws, onRefresh, loading }) {
  const local = monitoring?.localBackend
  const priv = monitoring?.privateNode
  const pub = monitoring?.publicNode

  return (
    <div className="stack">
      <div className="section-heading">
        <div>
          <div className="eyebrow">REAL-TIME TELEMETRY</div>
          <h2>Server &amp; Node Monitoring</h2>
        </div>
        <button onClick={onRefresh} disabled={loading}>
          {loading ? 'Polling…' : '↻ Poll metrics'}
        </button>
      </div>

      <div className="cloud-grid">
        <article className="card">
          <div className="card-top">
            <div>
              <div className="eyebrow">CONTROL PLANE</div>
              <h3>Local Backend Host</h3>
            </div>
            <StatusPill status={local ? 'Connected' : 'Unavailable'} />
          </div>
          {local ? (
            <div className="info-list">
              <div><span>Hostname</span><strong>{local.hostname}</strong></div>
              <div><span>OS / Release</span><strong>{local.platform} {local.release}</strong></div>
              <div><span>CPU</span><strong>{local.cpuCount} cores ({local.cpuModel})</strong></div>
              <div><span>Memory</span><strong>{formatBytes(local.usedMemoryBytes)} / {formatBytes(local.totalMemoryBytes)} ({local.memoryUsagePercent}%)</strong></div>
              <div><span>Load Average</span><strong>{(local.loadAverage || []).join(', ')}</strong></div>
              <div><span>Uptime</span><strong>{Math.floor(local.uptimeSeconds / 60)} min</strong></div>
              <div><span>Node.js</span><strong>{local.nodeVersion}</strong></div>
            </div>
          ) : (
            <p className="muted-text">Loading local host telemetry…</p>
          )}
        </article>

        <article className="card">
          <div className="card-top">
            <div>
              <div className="eyebrow">PRIVATE CLOUD NODE</div>
              <h3>Ubuntu VirtualBox VM</h3>
            </div>
            <StatusPill status={priv?.health?.status || 'Disconnected'} />
          </div>
          {priv?.metrics ? (
            <div className="info-list">
              <div><span>Hostname</span><strong>{priv.metrics.hostname}</strong></div>
              <div><span>OS / Release</span><strong>{priv.metrics.platform} {priv.metrics.release}</strong></div>
              <div><span>CPU Cores</span><strong>{priv.metrics.cpuCount}</strong></div>
              <div><span>Memory</span><strong>{formatBytes(priv.metrics.usedMemoryBytes)} / {formatBytes(priv.metrics.totalMemoryBytes)} ({priv.metrics.memoryUsagePercent}%)</strong></div>
              <div><span>Load Average</span><strong>{(priv.metrics.loadAverage || []).join(', ')}</strong></div>
              <div><span>Uptime</span><strong>{Math.floor((priv.metrics.uptimeSeconds || 0) / 60)} min</strong></div>
              <div><span>Latency</span><strong>{priv.health?.latencyMs ?? '-'} ms</strong></div>
            </div>
          ) : (
            <div className="stack-sm">
              <p className="error-text">{priv?.error || priv?.health?.error || 'Private node unreachable'}</p>
              <p className="muted-text">
                Start the Ubuntu VM in VirtualBox, ensure <code>private-node</code> is running on TCP 5001, and verify NAT port forwarding (5001 → 5001) or bridged IP.
              </p>
            </div>
          )}
        </article>
      </div>

      <article className="card">
        <div className="card-top">
          <div>
            <div className="eyebrow">PUBLIC CLOUD</div>
            <h3>AWS EC2 &amp; Lambda Telemetry</h3>
          </div>
          <StatusPill status={pub?.health?.status || aws?.status || 'Not configured'} />
        </div>
        <div className="info-list">
          <div><span>Health Endpoint</span><strong>{pub?.health?.url || 'Not configured'}</strong></div>
          <div><span>Endpoint Status</span><strong>{pub?.health?.status || 'Not configured'}</strong></div>
          <div><span>AWS SDK Status</span><strong>{aws?.status || 'Checking'}</strong></div>
          <div><span>EC2 Instance State</span><strong>{aws?.ec2?.status || 'Credentials required'}</strong></div>
          <div><span>Lambda Function State</span><strong>{aws?.lambda?.status || 'Credentials required'}</strong></div>
        </div>
      </article>
    </div>
  )
}
