import { useEffect, useState } from 'react'
import { api } from '../services/api'

export default function ConfigTab({ config, onRefresh }) {
  const [form, setForm] = useState({
    privateCloudUrl: '',
    privateAppUrl: '',
    publicCloudHealthUrl: '',
    publicAppUrl: '',
    jenkinsUrl: '',
    jenkinsJob: 'hybrid-cloud-pipeline',
    k8sNamespace: 'hybrid-cloud',
    healthTimeoutMs: 3000,
    awsRegion: 'us-east-1',
    ec2InstanceId: '',
    securityGroupId: '',
    lambdaFunctionName: 'hybrid-cloud-public-health'
  })
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!config) return
    setForm({
      privateCloudUrl: config.privateCloudUrl || '',
      privateAppUrl: config.privateAppUrl || '',
      publicCloudHealthUrl: config.publicCloudHealthUrl || '',
      publicAppUrl: config.publicAppUrl || '',
      jenkinsUrl: config.jenkinsUrl || '',
      jenkinsJob: config.jenkinsJob || 'hybrid-cloud-pipeline',
      k8sNamespace: config.k8sNamespace || 'hybrid-cloud',
      healthTimeoutMs: config.healthTimeoutMs || 3000,
      awsRegion: config.aws?.region || 'us-east-1',
      ec2InstanceId: config.aws?.ec2InstanceId || '',
      securityGroupId: config.aws?.securityGroupId || '',
      lambdaFunctionName: config.aws?.lambdaFunctionName || 'hybrid-cloud-public-health'
    })
  }, [config])

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    setMsg('')
    setErr('')
    try {
      await api.updateConfig({
        privateCloudUrl: form.privateCloudUrl,
        privateAppUrl: form.privateAppUrl,
        publicCloudHealthUrl: form.publicCloudHealthUrl,
        publicAppUrl: form.publicAppUrl,
        jenkinsUrl: form.jenkinsUrl,
        jenkinsJob: form.jenkinsJob,
        k8sNamespace: form.k8sNamespace,
        healthTimeoutMs: Number(form.healthTimeoutMs),
        aws: {
          region: form.awsRegion,
          ec2InstanceId: form.ec2InstanceId,
          securityGroupId: form.securityGroupId,
          lambdaFunctionName: form.lambdaFunctionName
        }
      })
      setMsg('Configuration saved and persisted.')
      await onRefresh()
    } catch (e2) {
      setErr(e2.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <article className="card">
      <div className="eyebrow">ENVIRONMENT &amp; ENDPOINTS</div>
      <h3>Configuration Management</h3>
      <p className="muted-text">
        Non-secret endpoint and infrastructure settings are persisted by the backend. Secrets (Jenkins API tokens, AWS IAM keys, SSH keys) must only be set in <code>.env</code> or Jenkins Credentials.
      </p>

      {msg && <div className="info-banner">{msg}</div>}
      {err && <div className="alert">{err}</div>}

      <form className="grid-form" onSubmit={handleSave}>
        <label>
          <span>Private Node Telemetry URL (Ubuntu VM :5001)</span>
          <input value={form.privateCloudUrl} onChange={(e) => setForm({ ...form, privateCloudUrl: e.target.value })} placeholder="http://127.0.0.1:5001" />
        </label>
        <label>
          <span>Private Deployed App URL (Ubuntu VM :3000)</span>
          <input value={form.privateAppUrl} onChange={(e) => setForm({ ...form, privateAppUrl: e.target.value })} placeholder="http://127.0.0.1:3000" />
        </label>
        <label>
          <span>Public Health / Lambda URL</span>
          <input value={form.publicCloudHealthUrl} onChange={(e) => setForm({ ...form, publicCloudHealthUrl: e.target.value })} placeholder="https://.../health" />
        </label>
        <label>
          <span>Public Deployed App URL (AWS EC2 :3000)</span>
          <input value={form.publicAppUrl} onChange={(e) => setForm({ ...form, publicAppUrl: e.target.value })} placeholder="http://<EC2_PUBLIC_IP>:3000" />
        </label>
        <label>
          <span>Jenkins URL</span>
          <input value={form.jenkinsUrl} onChange={(e) => setForm({ ...form, jenkinsUrl: e.target.value })} placeholder="http://127.0.0.1:8080" />
        </label>
        <label>
          <span>Jenkins Job Name</span>
          <input value={form.jenkinsJob} onChange={(e) => setForm({ ...form, jenkinsJob: e.target.value })} />
        </label>
        <label>
          <span>Kubernetes Namespace</span>
          <input value={form.k8sNamespace} onChange={(e) => setForm({ ...form, k8sNamespace: e.target.value })} />
        </label>
        <label>
          <span>Health Timeout (ms)</span>
          <input type="number" min={500} max={30000} value={form.healthTimeoutMs} onChange={(e) => setForm({ ...form, healthTimeoutMs: e.target.value })} />
        </label>
        <label>
          <span>AWS Region</span>
          <input value={form.awsRegion} onChange={(e) => setForm({ ...form, awsRegion: e.target.value })} />
        </label>
        <label>
          <span>AWS EC2 Instance ID</span>
          <input value={form.ec2InstanceId} onChange={(e) => setForm({ ...form, ec2InstanceId: e.target.value })} placeholder="i-0123456789abcdef0" />
        </label>
        <label>
          <span>AWS Security Group ID</span>
          <input value={form.securityGroupId} onChange={(e) => setForm({ ...form, securityGroupId: e.target.value })} placeholder="sg-0123456789abcdef0" />
        </label>
        <label>
          <span>AWS Lambda Function Name</span>
          <input value={form.lambdaFunctionName} onChange={(e) => setForm({ ...form, lambdaFunctionName: e.target.value })} />
        </label>
        <div className="row-actions align-end">
          <button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save Configuration'}</button>
        </div>
      </form>
    </article>
  )
}
