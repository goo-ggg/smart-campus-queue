import { useEffect, useState } from 'react'
import { disablePush, enablePush, pushEnabled, pushSupported } from '../api.js'

// زرار «نبّهني على الموبايل»: يشترك في إشعارات الموبايل أو يلغيها
export default function PushButton({ className = '', onLabel = 'إشعارات الموبايل شغالة', offLabel = 'نبّهني على الموبايل لما دوري يقرّب' }) {
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  useEffect(() => { pushEnabled().then(setOn).catch(() => {}) }, [])
  if (!pushSupported()) return null
  const toggle = async () => {
    setBusy(true); setMsg('')
    try { if (on) { await disablePush(); setOn(false) } else { await enablePush(); setOn(true) } }
    catch (e) { setMsg(e.message) }
    finally { setBusy(false) }
  }
  return <>
    <button type="button" className={`${className}${on ? ' is-done' : ''}`} onClick={toggle} disabled={busy} aria-pressed={on}>
      <i className={`bi ${on ? 'bi-bell-fill' : 'bi-bell'}`} /> {busy ? 'لحظة...' : on ? onLabel : offLabel}
    </button>
    {msg && <p className="push-msg" role="alert">{msg}</p>}
  </>
}
