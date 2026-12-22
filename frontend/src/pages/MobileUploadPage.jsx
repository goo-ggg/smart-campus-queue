import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { relayInfo, relayUpload } from '../api.js'
import './MobileUploadPage.css'

// صفحة الموبايل: الطالب مسح QR من الكمبيوتر، يصوّر كل مستند وهو بيوصل للكمبيوتر لوحده
export default function MobileUploadPage() {
  const { token } = useParams()
  const [targets, setTargets] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const load = () => relayInfo(token).then((r) => setTargets(r.targets)).catch((e) => setError(e.message))
  useEffect(() => { load() }, [token]) // eslint-disable-line react-hooks/exhaustive-deps

  const send = async (key, file) => {
    if (!file) return
    setBusy(key); setError('')
    try { await relayUpload(token, key, file); await load() } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  return <main className="m-upload" dir="rtl">
    <header><i className="bi bi-phone" /><h1>رفع المستندات من الموبايل</h1><p>صوّر كل مستند، وهيظهر على الكمبيوتر تلقائيًا.</p></header>
    {error && <p className="m-upload__error" role="alert">{error}</p>}
    {!targets && !error && <p className="m-upload__hint">جاري التحميل...</p>}
    <ul>
      {targets?.map((t) => <li key={t.key} className={t.done ? 'is-done' : ''}>
        <span><i className={`bi ${t.done ? 'bi-check-circle-fill' : 'bi-file-earmark-image'}`} /> {t.label}</span>
        <label className="m-upload__btn">
          <input type="file" accept="image/*,application/pdf" capture="environment" hidden onChange={(e) => { send(t.key, e.target.files?.[0]); e.target.value = '' }} />
          <i className="bi bi-camera" /> {busy === t.key ? 'بيترفع...' : t.done ? 'صوّر تاني' : 'صوّر'}
        </label>
      </li>)}
    </ul>
    {targets?.length > 0 && targets.every((t) => t.done) && <p className="m-upload__ok"><i className="bi bi-check2-all" /> تمام، كمّل على الكمبيوتر.</p>}
  </main>
}
