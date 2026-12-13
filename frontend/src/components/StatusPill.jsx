export default function StatusPill({ status }) {
  const s = String(status || 'Unknown').toLowerCase()
  let kind = 'muted'
  if (
    s === 'connected' ||
    s === 'ok' ||
    s === 'running' ||
    s === 'active' ||
    s === 'success' ||
    s === 'deployed' ||
    s === 'aws configured' ||
    s === 'staged-validated'
  ) {
    kind = 'good'
  } else if (
    s.includes('disconnect') ||
    s.includes('unreachable') ||
    s.includes('error') ||
    s.includes('fail') ||
    s.includes('blocked') ||
    s === 'exited' ||
    s === 'poweroff'
  ) {
    kind = 'bad'
  } else if (
    s.includes('warn') ||
    s.includes('pending') ||
    s.includes('queued') ||
    s.includes('building') ||
    s.includes('verifying') ||
    s.includes('boundary') ||
    s.includes('credentials')
  ) {
    kind = 'warn'
  }

  return <span className={`pill ${kind}`}>{status || 'Unknown'}</span>
}
