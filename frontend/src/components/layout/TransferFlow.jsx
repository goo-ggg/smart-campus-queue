import { useEffect, useState } from 'react'
import { loadCatalog, request } from '../../api.js'

// نافذتا «تحويل التذكرة» و«تم التحويل»: القسم والخدمة والشباك من الخادم، والأقدمية محفوظة دائمًا.
export default function TransferFlow({ ticket, onClose, onSubmit }) {
  const [departments, setDepartments] = useState([])
  const [deptId, setDeptId] = useState('')
  const [serviceId, setServiceId] = useState('')
  const [windows, setWindows] = useState([])
  const [counterId, setCounterId] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null)

  useEffect(() => { if (ticket) loadCatalog().then((d) => { setDepartments(d); setDeptId(String(d[0]?.id || '')); setServiceId(String(d[0]?.services?.[0]?.id || '')) }).catch((e) => setError(e.message)) }, [ticket])
  const dept = departments.find((d) => String(d.id) === deptId)
  useEffect(() => {
    if (!serviceId) { setWindows([]); return }
    request(`/catalog/services/${serviceId}/counters`).then((w) => { setWindows(w.filter((x) => x.status !== 'closed')); setCounterId('') }).catch(() => setWindows([]))
  }, [serviceId])

  if (done) return <div className="employee-transfer-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) { setDone(null); onClose() } }}>
    <section className="employee-transfer-success" role="dialog" aria-modal="true">
      <button className="employee-transfer-modal__close" type="button" onClick={() => { setDone(null); onClose() }} aria-label="إغلاق">×</button>
      <span className="employee-transfer-success__icon"><i className="bi bi-check-lg" /><i className="bi bi-bell-fill" /></span>
      <h2>تم تحويل التذكرة بنجاح</h2>
      <p>تمت إعادة توجيه التذكرة مع الحفاظ على أقدمية الطالب في قائمة الدور.</p>
      <div className="employee-transfer-success__details">
        <div><span>رقم التذكرة:</span><strong>{done.ticket.number}</strong></div>
        <div><span>اسم الطالب:</span><strong>{done.ticket.name}</strong></div>
        <div><span>تم التحويل إلى:</span><strong>{done.where}</strong></div>
      </div>
      <div className="employee-transfer-modal__actions"><button type="button" className="employee-transfer-modal__confirm" onClick={() => { setDone(null); onClose() }}>العودة للطابور</button></div>
    </section>
  </div>
  if (!ticket) return null

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true); setError('')
    const svc = dept?.services?.find((s) => String(s.id) === serviceId)
    const win = windows.find((w) => String(w.id) === counterId)
    const ok = await onSubmit(ticket, { serviceId: Number(serviceId), counterId: counterId ? Number(counterId) : null })
    setBusy(false)
    if (!ok) return setError('تعذّر التحويل. راجع حالة التذكرة والشباك المختار.')
    setDone({ ticket, where: `${dept?.name} — ${svc?.name}${win ? ` — ${win.name}` : ''}` })
  }

  return <div className="employee-transfer-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
    <form className="employee-transfer-modal" onSubmit={submit}>
      <button className="employee-transfer-modal__close" type="button" onClick={onClose} aria-label="إغلاق">×</button>
      <span className="employee-transfer-modal__icon"><i className="bi bi-box-arrow-in-right" /><i className="bi bi-arrow-left-right" /></span>
      <h2>تحويل التذكرة لشباك أو قسم آخر</h2>
      <p>يمكنك إعادة توجيه المعاملة مباشرة مع الاحتفاظ بأقدمية الطالب دون إلغاء التذكرة أو حجز جديد.</p>
      <div className="employee-transfer-modal__ticket">
        <div><span>رقم التذكرة:</span><strong>{ticket.number}</strong><b>{ticket.name}</b></div>
        <div><span>الخدمة الحالية:</span><strong>{ticket.service}</strong></div>
      </div>
      <label className="employee-transfer-field"><span><i className="bi bi-building" /> القسم أو الإدارة المحول إليها</span>
        <select value={deptId} onChange={(e) => { setDeptId(e.target.value); setServiceId(String(departments.find((d) => String(d.id) === e.target.value)?.services?.[0]?.id || '')) }}>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </label>
      <label className="employee-transfer-field"><span><i className="bi bi-journal-text" /> الخدمة المحول إليها</span>
        <select value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
          {(dept?.services || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label className="employee-transfer-field"><span><i className="bi bi-display" /> اختيار الشباك (اختياري)</span>
        <select value={counterId} onChange={(e) => setCounterId(e.target.value)}>
          <option value="">أي شباك متاح</option>
          {windows.map((w) => <option key={w.id} value={w.id}>{w.name}{w.operator ? ` — ${w.operator}` : ''} • {w.waiting} في الانتظار</option>)}
        </select>
      </label>
      {error && <p className="employee-transfer-field" role="alert" style={{ color: '#b42318' }}>{error}</p>}
      <div className="employee-transfer-modal__actions">
        <button type="button" className="employee-transfer-modal__cancel" onClick={onClose}>إلغاء والعودة للطابور</button>
        <button type="submit" className="employee-transfer-modal__confirm" disabled={busy || !serviceId}><i className="bi bi-arrow-left-right" /> تأكيد تحويل التذكرة</button>
      </div>
    </form>
  </div>
}
