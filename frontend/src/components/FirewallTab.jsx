import { useState } from 'react'
import StatusPill from './StatusPill'
import { api } from '../services/api'

const INITIAL_FORM = {
  name: '',
  target: 'private-vm',
  port: '5001',
  protocol: 'tcp',
  sourceCidr: '192.168.1.0/24',
  destination: 'any',
  action: 'ALLOW'
}

export default function FirewallTab({ rules, onRefresh }) {
  const [form, setForm] = useState(INITIAL_FORM)
  const [editingId, setEditingId] = useState(null)
  const [error, setError] = useState('')
  const [warnings, setWarnings] = useState([])
  const [preview, setPreview] = useState(null)
  const [confirmApply, setConfirmApply] = useState(false)
  const [forceDisruptive, setForceDisruptive] = useState(false)
  const [applyResult, setApplyResult] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setWarnings([])
    try {
      const res = editingId
        ? await api.updateFirewallRule(editingId, form)
        : await api.createFirewallRule(form)
      if (res.warnings?.length) setWarnings(res.warnings)
      setForm(INITIAL_FORM)
      setEditingId(null)
      await onRefresh()
    } catch (err) {
      setError(err.message)
    }
  }

  const startEdit = (rule) => {
    setEditingId(rule.id)
    setForm({
      name: rule.name,
      target: rule.target,
      port: rule.port,
      protocol: rule.protocol,
      sourceCidr: rule.sourceCidr,
      destination: rule.destination,
      action: rule.action
    })
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this firewall rule?')) return
    try {
      await api.deleteFirewallRule(id)
      await onRefresh()
    } catch (err) {
      setError(err.message)
    }
  }

  const runPreview = async () => {
    setError('')
    setApplyResult(null)
    try {
      const res = await api.applyFirewallRules({ dryRun: true })
      setPreview(res)
    } catch (err) {
      setError(err.message)
    }
  }

  const applyConfirmed = async () => {
    setError('')
    try {
      const res = await api.applyFirewallRules({
        dryRun: false,
        confirm: confirmApply,
        forceConfirmDisruptive: forceDisruptive
      })
      setApplyResult(res)
      setConfirmApply(false)
      setForceDisruptive(false)
      await onRefresh()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="stack">
      <article className="card">
        <div className="eyebrow">LEAST-PRIVILEGE NETWORK SECURITY</div>
        <h3>{editingId ? 'Edit Firewall Rule' : 'Add Firewall / Security Group Rule'}</h3>
        <p className="muted-text">
          Rules are validated against least-privilege policies (for example, opening SSH/RDP to <code>0.0.0.0/0</code> is blocked).
        </p>

        {error && <div className="alert">{error}</div>}
        {warnings.length > 0 && <div className="info-banner">{warnings.join(' ')}</div>}

        <form className="grid-form" onSubmit={handleSubmit}>
          <label>
            <span>Rule Name</span>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Allow backend from subnet" />
          </label>
          <label>
            <span>Target</span>
            <select value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })}>
              <option value="private-vm">Ubuntu Private VM (UFW)</option>
              <option value="host-windows">Windows Host Firewall</option>
              <option value="aws-ec2">AWS EC2 Security Group</option>
            </select>
          </label>
          <label>
            <span>Port / Range</span>
            <input required value={form.port} onChange={(e) => setForm({ ...form, port: e.target.value })} placeholder="5001 or 8000-8010" />
          </label>
          <label>
            <span>Protocol</span>
            <select value={form.protocol} onChange={(e) => setForm({ ...form, protocol: e.target.value })}>
              <option value="tcp">TCP</option>
              <option value="udp">UDP</option>
            </select>
          </label>
          <label>
            <span>Source IP / CIDR</span>
            <input required value={form.sourceCidr} onChange={(e) => setForm({ ...form, sourceCidr: e.target.value })} placeholder="192.168.1.0/24" />
          </label>
          <label>
            <span>Destination</span>
            <input required value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} placeholder="any or 10.0.2.15" />
          </label>
          <label>
            <span>Action</span>
            <select value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value })}>
              <option value="ALLOW">ALLOW</option>
              <option value="DENY">DENY</option>
            </select>
          </label>
          <div className="row-actions align-end">
            <button type="submit">{editingId ? 'Save Changes' : 'Add Rule'}</button>
            {editingId && (
              <button type="button" className="btn-secondary" onClick={() => { setEditingId(null); setForm(INITIAL_FORM) }}>
                Cancel
              </button>
            )}
          </div>
        </form>
      </article>

      <article className="card">
        <div className="section-heading">
          <div>
            <div className="eyebrow">CONFIGURED RULES</div>
            <h3>Firewall &amp; Security Rules ({rules?.length || 0})</h3>
          </div>
          <button className="btn-secondary" onClick={runPreview}>Preview Rule Commands (Dry Run)</button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Target</th>
                <th>Port/Proto</th>
                <th>Source CIDR</th>
                <th>Destination</th>
                <th>Action</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {(rules || []).map((r) => (
                <tr key={r.id}>
                  <td>{r.name}</td>
                  <td><code>{r.target}</code></td>
                  <td><code>{r.port}/{r.protocol}</code></td>
                  <td><code>{r.sourceCidr}</code></td>
                  <td><code>{r.destination}</code></td>
                  <td><StatusPill status={r.action === 'ALLOW' ? 'Active' : 'Blocked'} /></td>
                  <td><StatusPill status={r.appliedStatus} /></td>
                  <td className="row-actions">
                    <button className="btn-secondary btn-sm" onClick={() => startEdit(r)}>Edit</button>
                    <button className="btn-secondary btn-sm" onClick={() => handleDelete(r.id)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>

      {preview && (
        <article className="card">
          <h3>Firewall Change Preview &amp; Confirmation</h3>
          {preview.disruptiveRules?.length > 0 && (
            <div className="alert">
              Potentially disruptive DENY rules detected: {preview.disruptiveRules.map((d) => `${d.name} (${d.port})`).join(', ')}
            </div>
          )}
          <div className="stack-sm">
            {preview.preview?.ufwCommands?.length > 0 && (
              <>
                <h4 className="subhead">Ubuntu UFW Commands</h4>
                <pre className="log-box">{preview.preview.ufwCommands.join('\n')}</pre>
              </>
            )}
            {preview.preview?.windowsCommands?.length > 0 && (
              <>
                <h4 className="subhead">Windows Firewall Commands</h4>
                <pre className="log-box">{preview.preview.windowsCommands.join('\n')}</pre>
              </>
            )}
            {preview.preview?.awsSgRules?.length > 0 && (
              <>
                <h4 className="subhead">AWS EC2 Security Group Payload</h4>
                <pre className="log-box">{JSON.stringify(preview.preview.awsSgRules, null, 2)}</pre>
              </>
            )}
          </div>

          <div className="stack-sm" style={{ marginTop: 14 }}>
            <label className="checkbox-row">
              <input type="checkbox" checked={confirmApply} onChange={(e) => setConfirmApply(e.target.checked)} />
              <span>I have reviewed the rules above and confirm staging/applying non-AWS firewall updates.</span>
            </label>
            {preview.requiresForceConfirm && (
              <label className="checkbox-row">
                <input type="checkbox" checked={forceDisruptive} onChange={(e) => setForceDisruptive(e.target.checked)} />
                <span>Force confirm potentially disruptive DENY rules on critical ports.</span>
              </label>
            )}
            <div>
              <button disabled={!confirmApply} onClick={applyConfirmed}>Confirm &amp; Stage Rules</button>
            </div>
          </div>
        </article>
      )}

      {applyResult && (
        <article className="card">
          <h3>Rule Staging Result</h3>
          <pre className="log-box">{JSON.stringify(applyResult.results, null, 2)}</pre>
        </article>
      )}
    </div>
  )
}
