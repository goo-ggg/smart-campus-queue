import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar.jsx'
import { adminAddHoliday, adminApproveStaff, adminCounters, adminSaveCounter, adminServices, adminDeleteHoliday, adminDepartments, adminExport, adminFeedback, adminHolidays, adminHours, adminOverview, adminPendingStaff, adminSetFeedback, adminSetHours, adminSetSupport, adminStaffStats, adminSupport, isLoggedIn } from '../api.js'
import './AdminPage.css'

const TABS = [['overview', 'نظرة عامة', 'bi-bar-chart'], ['staff', 'طلبات الموظفين', 'bi-person-check'], ['hours', 'المواعيد والإجازات', 'bi-clock'], ['counters', 'الشبابيك', 'bi-shop-window'], ['inbox', 'الشكاوى والدعم', 'bi-chat-left-text']]
// ترقيم الخادم: 0 = الاثنين ... 6 = الأحد
const DAYS = [[5, 'السبت'], [6, 'الأحد'], [0, 'الاثنين'], [1, 'الثلاثاء'], [2, 'الأربعاء'], [3, 'الخميس'], [4, 'الجمعة']]
const WORK_DAYS = [6, 0, 1, 2, 3]
const iso = (d) => new Intl.DateTimeFormat('en-CA').format(d)
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d) }
const when = (d) => new Date(d).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })
const num = (v, unit = '') => (v == null ? '—' : `${Math.round(v * 10) / 10}${unit}`)

function useAction(reload) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const run = async (fn, ok) => {
    setBusy(true); setMsg(null)
    try { await fn(); if (ok) setMsg({ ok }); if (reload) await reload() } catch (e) { setMsg({ error: e.message }) } finally { setBusy(false) }
  }
  return [run, busy, msg && <p role={msg.error ? 'alert' : 'status'} className={msg.error ? 'admin-msg is-bad' : 'admin-msg'}>{msg.error || msg.ok}</p>]
}

function useLoad(fn) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(() => fn().then((d) => { setData(d); setError('') }).catch((e) => setError(e.message)), [fn])
  useEffect(() => { load() }, [load])
  return [data, load, error ? <p role="alert" className="admin-msg is-bad">{error}</p> : data == null ? <p className="admin-empty">جارٍ التحميل…</p> : null]
}

function Overview() {
  const [span, setSpan] = useState(0)
  const fetcher = useCallback(() => Promise.all([adminOverview(daysAgo(span), daysAgo(0)), adminStaffStats(daysAgo(span), daysAgo(0))]), [span])
  const [data, , state] = useLoad(fetcher)
  const [run, busy, msg] = useAction()
  const [o, staff] = data || []
  const max = Math.max(1, ...(o?.by_hour || []).map((h) => h.tickets))
  return <>
    <div className="admin-row">
      <div className="admin-chips">{[[0, 'اليوم'], [6, 'آخر 7 أيام'], [29, 'آخر 30 يوم']].map(([v, l]) => <button key={v} type="button" className={span === v ? 'is-active' : ''} onClick={() => setSpan(v)}>{l}</button>)}</div>
      <button type="button" className="admin-btn" disabled={busy} onClick={() => run(() => adminExport(daysAgo(span), daysAgo(0)))}><i className="bi bi-file-earmark-excel" /> تنزيل Excel</button>
    </div>
    {msg}{state}
    {o && <>
      <div className="admin-stats">
        {[['التذاكر', o.total], ['تمت خدمتهم', o.by_status?.done || 0], ['متوسط الانتظار', num(o.avg_wait_minutes, ' د')], ['نسبة الغياب', o.no_show_rate == null ? '—' : `${Math.round(o.no_show_rate * 100)}%`], ['التقييم', o.avg_rating == null ? '—' : `${num(o.avg_rating)} / 5`], ['ساعة الذروة', o.peak_hour == null ? '—' : `${o.peak_hour}:00`]].map(([l, v]) => <div key={l}><small>{l}</small><strong>{v}</strong></div>)}
      </div>
      {o.total === 0 ? <p className="admin-empty">لا توجد تذاكر في الفترة دي.</p> : <div className="admin-grid">
        <section className="admin-card"><h2>التذاكر حسب الساعة</h2>{o.by_hour.map((h) => <div className="admin-bar" key={h.hour}><span>{h.hour}:00</span><i><b style={{ width: `${(h.tickets / max) * 100}%` }} /></i><em>{h.tickets}</em></div>)}</section>
        <section className="admin-card"><h2>أكثر الخدمات طلبًا</h2>{o.by_service.slice(0, 6).map((s) => <div className="admin-line" key={s.service}><span>{s.service}</span><b>{s.tickets}</b></div>)}</section>
        <section className="admin-card"><h2>أداء الموظفين</h2>{staff.length ? staff.map((s) => <div className="admin-line" key={s.user_id}><span>{s.name}<small>متوسط الخدمة {num(s.avg_service_minutes, ' د')} • التقييم {num(s.avg_rating)}</small></span><b>{s.served}</b></div>) : <p className="admin-empty">لا توجد معاملات منتهية بعد.</p>}</section>
      </div>}
    </>}
  </>
}

const loadStaff = () => Promise.all([adminPendingStaff(), adminDepartments()])
function PendingStaff() {
  const [data, reload, state] = useLoad(loadStaff)
  const [run, busy, msg] = useAction(reload)
  const [list, depts] = data || []
  return <section className="admin-card">
    <h2>موظفون في انتظار الاعتماد</h2>
    <p className="admin-hint">دول سجّلوا حساب واسمهم مش في كشف الموظفين. راجع بياناتهم قبل الاعتماد.</p>
    {msg}{state}
    {list && !list.length && <p className="admin-empty">لا توجد طلبات حاليًا.</p>}
    {list?.map((s) => <article className="admin-item" key={s.id}>
      <div><strong>{s.full_name}</strong><small>{depts.find((d) => d.id === s.department_id)?.name || 'بدون قسم'} • {s.job_title || 'موظف'} • كود {s.job_code || '—'} • آخر الرقم القومي {s.nid_last4}</small></div>
      <div className="admin-actions">
        <button type="button" className="admin-btn" disabled={busy} onClick={() => run(() => adminApproveStaff(s.id, true), `تم اعتماد ${s.full_name}.`)}>اعتماد</button>
        <button type="button" className="admin-btn is-danger" disabled={busy} onClick={() => { if (window.confirm(`رفض طلب ${s.full_name} وحذفه نهائيًا؟`)) run(() => adminApproveStaff(s.id, false), 'تم رفض الطلب.') }}>رفض</button>
      </div>
    </article>)}
  </section>
}

const loadHours = async () => {
  const depts = await adminDepartments()
  return Promise.all(depts.map(async (d) => ({ ...d, hours: await adminHours(d.id) })))
}
const hoursText = (h) => {
  if (!h.length) return 'مفتوح 24 ساعة كل الأيام'
  const byTime = {}
  for (const [n, l] of DAYS) for (const x of h.filter((y) => y.weekday === n)) (byTime[`${x.opens.slice(0, 5)} إلى ${x.closes.slice(0, 5)}`] ||= []).push(l)
  return Object.entries(byTime).map(([t, d]) => `${d.join('، ')}: من ${t}`).join(' | ')
}
function Hours() {
  const [depts, reload, state] = useLoad(loadHours)
  const [run, busy, msg] = useAction(reload)
  const [target, setTarget] = useState('all')
  const [days, setDays] = useState(WORK_DAYS)
  const [opens, setOpens] = useState('09:00')
  const [closes, setCloses] = useState('14:00')
  const pick = (id) => {
    setTarget(id)
    const h = depts?.find((d) => String(d.id) === id)?.hours
    if (h?.length) { setDays(h.map((x) => x.weekday)); setOpens(h[0].opens.slice(0, 5)); setCloses(h[0].closes.slice(0, 5)) }
  }
  const save = (hours, ok) => run(async () => { for (const d of depts.filter((x) => target === 'all' || String(x.id) === target)) await adminSetHours(d.id, hours) }, ok)
  const name = target === 'all' ? 'كل الأقسام' : depts?.find((d) => String(d.id) === target)?.name
  return <section className="admin-card">
    <h2>مواعيد العمل</h2>
    {state}
    {depts?.map((d) => <div className="admin-line" key={d.id}><span>{d.name}<small>{hoursText(d.hours)}</small></span></div>)}
    {depts && <div className="admin-form">
      <label>القسم<select value={target} onChange={(e) => pick(e.target.value)}><option value="all">كل الأقسام</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <div className="admin-chips" role="group" aria-label="أيام العمل">{DAYS.map(([n, l]) => <button key={n} type="button" aria-pressed={days.includes(n)} className={days.includes(n) ? 'is-active' : ''} onClick={() => setDays((c) => (c.includes(n) ? c.filter((x) => x !== n) : [...c, n]))}>{l}</button>)}</div>
      <div className="admin-row"><label>من<input type="time" value={opens} onChange={(e) => setOpens(e.target.value)} /></label><label>إلى<input type="time" value={closes} onChange={(e) => setCloses(e.target.value)} /></label></div>
      <div className="admin-actions">
        <button type="button" className="admin-btn" disabled={busy || !days.length || !opens || !closes} onClick={() => save(days.map((weekday) => ({ weekday, opens, closes })), `تم حفظ مواعيد ${name}.`)}>حفظ المواعيد</button>
        <button type="button" className="admin-btn is-soft" disabled={busy} onClick={() => { if (window.confirm(`فتح ${name} 24 ساعة كل الأيام؟ الطلبة هتقدر تحجز والكلية مقفولة.`)) save([], `${name}: مفتوح 24 ساعة.`) }}>فتح 24 ساعة (للتجربة)</button>
      </div>
      {msg}
    </div>}
  </section>
}

function Holidays() {
  const [list, reload, state] = useLoad(adminHolidays)
  const [run, busy, msg] = useAction(reload)
  const [day, setDay] = useState('')
  const [reason, setReason] = useState('')
  return <section className="admin-card">
    <h2>الإجازات الرسمية</h2>
    <p className="admin-hint">الحجز بيقفل لوحده في الأيام دي لكل الأقسام.</p>
    {state}
    {list && !list.length && <p className="admin-empty">لا توجد إجازات مسجّلة.</p>}
    {list?.map((h) => <div className="admin-line" key={h.id}><span>{new Date(`${h.day}T12:00:00`).toLocaleDateString('ar-EG', { dateStyle: 'full' })}<small>{h.reason || 'إجازة'}</small></span><button type="button" className="admin-btn is-danger" disabled={busy} onClick={() => run(() => adminDeleteHoliday(h.id), 'تم حذف الإجازة.')}>حذف</button></div>)}
    <div className="admin-form">
      <label>التاريخ<input type="date" min={daysAgo(0)} value={day} onChange={(e) => setDay(e.target.value)} /></label>
      <label>السبب<input type="text" maxLength={100} placeholder="مثال: عيد الشرطة" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <button type="button" className="admin-btn" disabled={busy || !day} onClick={() => run(async () => { await adminAddHoliday(day, reason.trim()); setDay(''); setReason('') }, 'تمت إضافة الإجازة.')}>إضافة إجازة</button>
      {msg}
    </div>
  </section>
}

const loadCounters = () => Promise.all([adminCounters(), adminDepartments(), adminServices()])
function Counters() {
  const [data, reload, state] = useLoad(loadCounters)
  const [run, busy, msg] = useAction(reload)
  const [form, setForm] = useState(null)
  const [counters, depts, services] = data || []
  const inDept = (services || []).filter((s) => s.department_id === form?.department_id)
  const open = (c) => setForm(c ? { id: c.id, name: c.name, department_id: c.department_id, service_ids: c.service_ids }
    : { name: '', department_id: depts[0]?.id, service_ids: services.filter((s) => s.department_id === depts[0]?.id).map((s) => s.id) })
  const setDept = (id) => setForm((f) => ({ ...f, department_id: id, service_ids: services.filter((s) => s.department_id === id).map((s) => s.id) }))
  const toggle = (id) => setForm((f) => ({ ...f, service_ids: f.service_ids.includes(id) ? f.service_ids.filter((x) => x !== id) : [...f.service_ids, id] }))
  const save = (e) => {
    e.preventDefault()
    const { id, ...body } = form
    run(async () => { await adminSaveCounter(id, { ...body, name: body.name.trim() }); setForm(null) }, id ? 'تم حفظ الشباك.' : 'تمت إضافة الشباك.')
  }
  return <section className="admin-card">
    <div className="admin-row"><h2>شبابيك الأقسام</h2>{data && !form && <button type="button" className="admin-btn" onClick={() => open()}><i className="bi bi-plus-lg" /> شباك جديد</button>}</div>
    {msg}{state}
    {form && <form className="admin-form" onSubmit={save}>
      <label>اسم الشباك<input required maxLength={60} placeholder="مثال: شباك 3" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
      <label>القسم<select value={form.department_id} disabled={Boolean(form.id)} onChange={(e) => setDept(Number(e.target.value))}>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <fieldset className="admin-checks"><legend>الخدمات اللي الشباك بيقدمها</legend>{inDept.map((s) => <label key={s.id}><input type="checkbox" checked={form.service_ids.includes(s.id)} onChange={() => toggle(s.id)} /><span>{s.name}</span></label>)}</fieldset>
      <div className="admin-actions"><button type="submit" className="admin-btn" disabled={busy || !form.name.trim() || !form.service_ids.length}>حفظ الشباك</button><button type="button" className="admin-btn is-soft" onClick={() => setForm(null)}>إلغاء</button></div>
    </form>}
    {!form && depts?.map((d) => <div className="admin-dept" key={d.id}><h3>{d.name}</h3>
      {counters.filter((c) => c.department_id === d.id).map((c) => <div className="admin-line" key={c.id}><span>{c.name}<small>{c.is_open ? `${c.is_paused ? 'متوقف مؤقتًا' : 'مفتوح'}${c.operator_name ? ` • ${c.operator_name}` : ''}` : 'مغلق'} • {c.service_ids.length} خدمة • {c.waiting} في الانتظار</small></span><button type="button" className="admin-btn is-soft" onClick={() => open(c)}>تعديل</button></div>)}
    </div>)}
  </section>
}

const FB = { new: 'جديدة', reviewed: 'تمت المراجعة', closed: 'مغلقة' }
const SP = { open: 'مفتوح', in_progress: 'جارٍ العمل', resolved: 'تم الحل' }
const PR = { normal: 'عادية', medium: 'متوسطة', urgent: 'عاجلة' }
const loadInbox = () => Promise.all([adminFeedback(), adminSupport(), adminDepartments()])
function Inbox() {
  const [data, reload, state] = useLoad(loadInbox)
  const [run, busy, msg] = useAction(reload)
  const [feedback, support, depts] = data || []
  const pickStatus = (value, map, label, onChange) => <select aria-label={label} value={value} disabled={busy} onChange={(e) => onChange(e.target.value)}>{Object.entries(map).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
  return <>
    {msg}{state}
    {data && <div className="admin-grid">
      <section className="admin-card"><h2>شكاوى واقتراحات الطلاب</h2>
        {!feedback.length && <p className="admin-empty">لا توجد رسائل.</p>}
        {feedback.map((f) => <article className="admin-item" key={f.id}><div><strong>{f.kind === 'complaint' ? 'شكوى' : 'اقتراح'}</strong><p>{f.details}</p><small>{depts.find((d) => d.id === f.department_id)?.name || 'عام'} • {when(f.created_at)}</small></div>{pickStatus(f.status, FB, 'حالة الرسالة', (v) => run(() => adminSetFeedback(f.id, v)))}</article>)}
      </section>
      <section className="admin-card"><h2>طلبات الدعم من الموظفين</h2>
        {!support.length && <p className="admin-empty">لا توجد طلبات دعم.</p>}
        {support.map((t) => <article className="admin-item" key={t.id}><div><strong>{t.category} <em className={`admin-tag is-${t.priority}`}>{PR[t.priority]}</em></strong><p>{t.description}</p><small>{when(t.created_at)}</small></div>{pickStatus(t.status, SP, 'حالة طلب الدعم', (v) => run(() => adminSetSupport(t.id, v)))}</article>)}
      </section>
    </div>}
  </>
}

export default function AdminPage() {
  const [tab, setTab] = useState('overview')
  return <div className="admin-page" dir="rtl">
    <Navbar variant="account" backLabel="الرئيسية" backTo="/" />
    <main className="admin-main">
      <h1>لوحة الأدمن</h1>
      {!isLoggedIn() ? <p>سجّل الدخول بحساب الأدمن أولًا: <Link to="/employee/login">دخول الموظف</Link></p> : <>
        <div className="admin-links"><Link to="/admin/import"><i className="bi bi-upload" /> الكشوف وكلمات المرور</Link><Link to="/display" target="_blank" rel="noopener noreferrer"><i className="bi bi-tv" /> شاشة عرض الطابور</Link></div>
        <div className="admin-tabs" role="tablist">{TABS.map(([k, l, i]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-active' : ''} onClick={() => setTab(k)}><i className={`bi ${i}`} /> {l}</button>)}</div>
        {tab === 'overview' && <Overview />}
        {tab === 'staff' && <PendingStaff />}
        {tab === 'hours' && <div className="admin-grid"><Hours /><Holidays /></div>}
        {tab === 'counters' && <Counters />}
        {tab === 'inbox' && <Inbox />}
      </>}
    </main>
  </div>
}
