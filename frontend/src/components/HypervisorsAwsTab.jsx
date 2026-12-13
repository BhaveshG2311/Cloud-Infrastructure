import { useState } from 'react'
import StatusPill from './StatusPill'
import { api } from '../services/api'

export default function HypervisorsAwsTab({ hypervisors, aws, onRefresh }) {
  const [primary, setPrimary] = useState(hypervisors?.selection?.primary || 'virtualbox')
  const [secondary, setSecondary] = useState(hypervisors?.selection?.secondary || [])
  const [multiEnabled, setMultiEnabled] = useState(Boolean(hypervisors?.selection?.multiHypervisorEnabled))
  const [vmName, setVmName] = useState(hypervisors?.selection?.vmName || 'Cloud-Server')
  const [hostPort, setHostPort] = useState('5001')
  const [guestPort, setGuestPort] = useState('5001')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const toggleSecondary = (id) => {
    setSecondary((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const saveSelection = async (e) => {
    e.preventDefault()
    setMsg('')
    setErr('')
    try {
      await api.selectHypervisors({
        primary,
        secondary,
        multiHypervisorEnabled: multiEnabled,
        vmName
      })
      setMsg('Hypervisor selection saved.')
      await onRefresh()
    } catch (e2) {
      setErr(e2.message)
    }
  }

  const handleVmAction = async (driverId, name, action) => {
    if (action === 'stop' && !window.confirm(`Send ACPI shutdown to VM "${name}"?`)) return
    setBusy(true)
    setMsg('')
    setErr('')
    try {
      await api.hypervisorVmAction(driverId, name, { action, confirm: action === 'stop' })
      setMsg(`Action "${action}" sent to ${name}.`)
      await onRefresh()
    } catch (e2) {
      setErr(e2.message)
    } finally {
      setBusy(false)
    }
  }

  const handlePortForward = async (name, ruleName = 'hybrid-private-node', hp = hostPort, gp = guestPort) => {
    setBusy(true)
    setMsg('')
    setErr('')
    try {
      await api.configureVboxPortForward(name, {
        ruleName,
        hostPort: Number(hp),
        guestPort: Number(gp)
      })
      setMsg(`Configured VirtualBox NAT forwarding 127.0.0.1:${hp} → ${name}:${gp}`)
      await onRefresh()
    } catch (e2) {
      setErr(e2.message)
    } finally {
      setBusy(false)
    }
  }

  const handlePackageLambda = async () => {
    setBusy(true)
    setMsg('')
    setErr('')
    try {
      const res = await api.packageAwsLambda()
      setMsg(res.output || 'AWS Lambda ZIP packaged.')
      await onRefresh()
    } catch (e2) {
      setErr(e2.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      {msg && <div className="info-banner">{msg}</div>}
      {err && <div className="alert">{err}</div>}

      <div className="cloud-grid">
        <article className="card">
          <div className="eyebrow">EXTENSIBLE HYPERVISOR ARCHITECTURE</div>
          <h3>Hypervisor &amp; Multi-Hypervisor Selection</h3>
          <form className="form-grid" onSubmit={saveSelection}>
            <label>
              <span>Primary Hypervisor</span>
              <select value={primary} onChange={(e) => setPrimary(e.target.value)}>
                <option value="virtualbox">Oracle VirtualBox</option>
                <option value="hyperv">Microsoft Hyper-V</option>
                <option value="vmware">VMware Workstation / Player</option>
              </select>
            </label>
            <label>
              <span>Default Private Cloud VM Name</span>
              <input value={vmName} onChange={(e) => setVmName(e.target.value)} />
            </label>
            <label className="checkbox-row">
              <input type="checkbox" checked={multiEnabled} onChange={(e) => setMultiEnabled(e.target.checked)} />
              <span>Enable Multi-Hypervisor deployment profile</span>
            </label>
            {multiEnabled && (
              <div>
                <span className="small-muted">Secondary Hypervisors:</span>
                <div className="row-actions" style={{ marginTop: 6 }}>
                  {['virtualbox', 'hyperv', 'vmware'].filter((id) => id !== primary).map((id) => (
                    <label key={id} className="checkbox-row">
                      <input type="checkbox" checked={secondary.includes(id)} onChange={() => toggleSecondary(id)} />
                      <span>{id}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <button type="submit">Save Hypervisor Profile</button>
          </form>
        </article>

        <article className="card">
          <div className="eyebrow">HOST HYPERVISOR PROBES</div>
          <h3>Detected Hypervisor Drivers</h3>
          <div className="stack-sm">
            {(hypervisors?.drivers || []).map((drv) => (
              <div className="driver-box" key={drv.id}>
                <div className="card-top">
                  <strong>{drv.name}</strong>
                  <StatusPill status={drv.available ? 'Connected' : 'Unavailable'} />
                </div>
                <p className="muted-text" style={{ margin: '6px 0 0' }}>
                  {drv.available ? `Version: ${drv.version || 'Detected'} • VMs: ${drv.vms?.length || 0}` : drv.error}
                </p>
              </div>
            ))}
          </div>
        </article>
      </div>

      {(hypervisors?.drivers || []).filter((d) => d.vms?.length > 0).map((drv) => (
        <article className="card" key={drv.id}>
          <h3>Discovered {drv.name} VMs</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Name</th><th>OS</th><th>State</th><th>CPU / RAM</th><th>NIC / NAT Forwards</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {drv.vms.map((vm) => (
                  <tr key={vm.uuid || vm.name}>
                    <td><strong>{vm.name}</strong></td>
                    <td>{vm.osType || '-'}</td>
                    <td><StatusPill status={vm.running ? 'Running' : vm.state} /></td>
                    <td>{vm.cpus || '-'} vCPU / {vm.memoryMb || '-'} MB</td>
                    <td>
                      <code>{vm.nic1 || '-'}</code>
                      {vm.portForwards?.length > 0 && (
                        <div className="small-muted">
                          {vm.portForwards.map((pf) => `${pf.name}: ${pf.hostPort}→${pf.guestPort}`).join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="row-actions">
                      {!vm.running && drv.id === 'virtualbox' && (
                        <button className="btn-secondary btn-sm" disabled={busy} onClick={() => handleVmAction(drv.id, vm.name, 'start')}>
                          Start Headless
                        </button>
                      )}
                      {vm.running && drv.id === 'virtualbox' && (
                        <button className="btn-secondary btn-sm" disabled={busy} onClick={() => handleVmAction(drv.id, vm.name, 'stop')}>
                          ACPI Stop
                        </button>
                      )}
                      {drv.id === 'virtualbox' && (
                        <>
                          <button className="btn-secondary btn-sm" disabled={busy} onClick={() => handlePortForward(vm.name, 'hybrid-private-app', 3000, 3000)}>
                            Forward App 3000→3000
                          </button>
                          <button className="btn-secondary btn-sm" disabled={busy} onClick={() => handlePortForward(vm.name)}>
                            Forward {hostPort}→{guestPort}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {drv.id === 'virtualbox' && (
            <div className="row-actions" style={{ marginTop: 12 }}>
              <span className="small-muted">NAT Forwarding Ports:</span>
              <input style={{ width: 90 }} value={hostPort} onChange={(e) => setHostPort(e.target.value)} placeholder="Host" />
              <span>→</span>
              <input style={{ width: 90 }} value={guestPort} onChange={(e) => setGuestPort(e.target.value)} placeholder="Guest" />
            </div>
          )}
        </article>
      ))}

      <article className="card">
        <div className="card-top">
          <div>
            <div className="eyebrow">AWS PREPARATION &amp; SECURITY BOUNDARY</div>
            <h3>AWS EC2 &amp; Lambda Readiness</h3>
          </div>
          <StatusPill status={aws?.status || 'Checking'} />
        </div>
        <div className="info-list">
          <div><span>Auth Mode</span><strong>{aws?.readiness?.authMode || 'none'}</strong></div>
          <div><span>Region</span><strong>{aws?.readiness?.region || 'us-east-1'}</strong></div>
          <div><span>Lambda ZIP Package</span><strong>{aws?.readiness?.lambdaPackageReady ? 'Ready (dist/hybrid-cloud-lambda.zip)' : 'Not built yet'}</strong></div>
          <div><span>Missing Config / Env</span><strong>{(aws?.readiness?.missingConfiguration || []).join(', ') || 'None'}</strong></div>
        </div>
        <div className="row-actions" style={{ marginTop: 14 }}>
          <button onClick={handlePackageLambda} disabled={busy}>Build AWS Lambda ZIP Package</button>
        </div>
        {aws?.readiness?.requiredResources && (
          <div className="stack-sm" style={{ marginTop: 14 }}>
            <h4 className="subhead">Required AWS Resources (User Approval Needed)</h4>
            <ul className="plain-list">
              {aws.readiness.requiredResources.map((r) => <li key={r}>{r}</li>)}
            </ul>
            <p className="small-muted">Estimated Cost: {aws.readiness.estimatedCostNote}</p>
          </div>
        )}
      </article>
    </div>
  )
}
