import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { downloadCertificate, myRequests } from '../api.js'
import Navbar from '../components/layout/Navbar.jsx'
import './StudentRequestsPage.css'

const STATUS = {
  submitted: ['تم التقديم', 'info', 'bi-send-check'],
  under_review: ['قيد المراجعة', 'warn', 'bi-hourglass-split'],
  needs_changes: ['مطلوب تعديل', 'bad', 'bi-exclamation-triangle'],
  ready: ['جاهز للاستلام', 'good', 'bi-check2-circle'],
  delivered: ['تم الاستلام', 'done', 'bi-bag-check'],
  rejected: ['مرفوض', 'bad', 'bi-x-circle'],
}
const STEPS = ['submitted', 'under_review', 'ready', 'delivered']
const date = (d) => new Date(d).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' })

// صفحة «طلباتي»: حالة كل طلب، المطلوب من الطالب، وتحميل شهادة الإتمام لما يجهز
export default function StudentRequestsPage() {
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(0)
  useEffect(() => { myRequests().then(setItems).catch((e) => { setError(e.message); setItems([]) }) }, [])
  const name = (() => { try { return JSON.parse(window.localStorage.getItem('scq.student.profile') || '{}').name || '' } catch { return '' } })()

  const download = async (id) => {
    setBusy(id); setError('')
    try { await downloadCertificate(id) } catch (e) { setError(e.message) } finally { setBusy(0) }
  }

  return <div className="student-requests-page" dir="rtl">
    <Navbar variant="student" userName={name} />
    <main className="student-requests">
      <header className="student-requests__head">
        <h1><i className="bi bi-folder2-open" /> طلباتي</h1>
        <p>تابع حالة كل طلب، ولما يجهز تقدر تنزّل شهادة الإتمام بـ QR للتحقق.</p>
      </header>
      {error && <p className="student-requests__error" role="alert">{error}</p>}
      {items === null && <p className="student-requests__empty">جاري التحميل...</p>}
      {items?.length === 0 && !error && <div className="student-requests__empty">
        <i className="bi bi-inbox" /><p>مفيش طلبات لسه.</p><Link to="/student/services" className="student-requests__btn">اطلب خدمة</Link>
      </div>}
      <div className="student-requests__list">
        {items?.map((r) => {
          const [label, tone, icon] = STATUS[r.status] || [r.status, 'info', 'bi-circle']
          const step = STEPS.indexOf(r.status === 'needs_changes' ? 'under_review' : r.status)
          const certOk = r.status === 'ready' || r.status === 'delivered'
          return <article className="req-card" key={r.id}>
            <div className="req-card__top">
              <div><h2>{r.service_name}</h2><small>REQ-{String(r.id).padStart(5, '0')} · {date(r.created_at)}</small></div>
              <span className={`req-pill req-pill--${tone}`}><i className={`bi ${icon}`} /> {label}</span>
            </div>
            {r.status !== 'rejected' && <ol className="req-steps">
              {STEPS.map((s, i) => <li key={s} className={i <= step ? 'is-on' : ''}><span />{STATUS[s][0]}</li>)}
            </ol>}
            {r.staff_note && <p className="req-note"><i className="bi bi-chat-left-text" /> ملاحظة الموظف: {r.staff_note}</p>}
            {r.missing_documents?.length > 0 && <p className="req-note req-note--warn"><i className="bi bi-paperclip" /> ناقص: {r.missing_documents.join('، ')}</p>}
            {r.ticket && <p className="req-meta"><i className="bi bi-ticket-perforated" /> تذكرة {r.ticket.number}{r.ticket.position ? ` · قدامك ${r.ticket.position}` : ''}</p>}
            {certOk && <button type="button" className="student-requests__btn" disabled={busy === r.id} onClick={() => download(r.id)}>
              <i className="bi bi-file-earmark-pdf" /> {busy === r.id ? 'لحظة...' : 'تحميل شهادة الإتمام'}
            </button>}
          </article>
        })}
      </div>
    </main>
  </div>
}
