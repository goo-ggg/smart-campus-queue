// طبقة الربط بين الواجهة والباك إند (ASP.NET Core). كل الشاشات تستخدم هذا الملف فقط.
// العنوان: VITE_API_URL (مثلًا https://api.example.com) أو '/api' (بروكسي Vite محليًا / rewrite في Vercel).
const BASE = (import.meta.env.VITE_API_URL ?? '/api').replace(/\/$/, '')
const AUTH_KEY = 'scq.auth'

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

// ------------------------------------------------------------ الجلسة
const read = (k) => { try { return JSON.parse(window.localStorage.getItem(k) || 'null') } catch { return null } }
export const getAuth = () => read(AUTH_KEY)
const setAuth = (a) => window.localStorage.setItem(AUTH_KEY, JSON.stringify(a))
export const isLoggedIn = () => Boolean(getAuth()?.access)
export function logout() {
  const a = getAuth()
  if (a?.access) fetch(`${BASE}/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${a.access}` } }).catch(() => {})
  ;['scq.auth', 'scq.student.profile', 'scq.employee.profile', 'scq.student.active-ticket'].forEach((k) => window.localStorage.removeItem(k))
  window.sessionStorage.clear()
}

async function refresh() {
  const a = getAuth()
  if (!a?.refresh) return false
  const r = await fetch(`${BASE}/auth/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: a.refresh }) })
  if (!r.ok) return false
  const t = await r.json()
  setAuth({ ...a, access: t.access_token, refresh: t.refresh_token })
  return true
}

export async function request(path, { method = 'GET', body, form, raw = false, retry = true } = {}) {
  const headers = {}
  const a = getAuth()
  if (a?.access) headers.Authorization = `Bearer ${a.access}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  let res
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: form ?? (body !== undefined ? JSON.stringify(body) : undefined) })
  } catch {
    throw new ApiError(0, 'تعذّر الاتصال بالخادم. تأكد من الإنترنت وحاول مرة أخرى.')
  }
  if (res.status === 401 && retry && a?.refresh && await refresh()) return request(path, { method, body, form, raw, retry: false })
  if (!res.ok) {
    let msg = 'حدث خطأ غير متوقع'
    try { const j = await res.json(); msg = typeof j.detail === 'string' ? j.detail : msg } catch { /* ignore */ }
    throw new ApiError(res.status, msg)
  }
  if (raw) return res
  if (res.status === 204) return null
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

// ------------------------------------------------------------ الحسابات
const digits = (s) => String(s || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).trim()
export const normalizeDigits = digits

export async function login(identifier, password, remember = false) {
  const id = digits(identifier)
  const t = await request('/auth/login', { method: 'POST', body: { identifier: id.includes('@') ? id : id, password, remember } })
  setAuth({ access: t.access_token, refresh: t.refresh_token })
  return me()
}

export async function me() {
  const u = await request('/auth/me')
  const profile = { id: u.id, role: u.role, name: u.full_name, email: u.email, code: u.code, studyYear: u.academic_year, department: u.department, departmentId: u.department_id }
  window.localStorage.setItem(u.role === 'student' ? 'scq.student.profile' : 'scq.employee.profile', JSON.stringify(profile))
  window.sessionStorage.setItem(u.role === 'student' ? 'scq.student.name' : 'scq.employee.name', u.full_name)
  return profile
}

export async function registerStudent({ code, nationalId, email, password, confirm, division, academicYear }) {
  const t = await request('/auth/student/register', { method: 'POST', body: { code: digits(code), national_id: digits(nationalId), email, password, confirm_password: confirm, accept_terms: true, division, academic_year: academicYear } })
  setAuth({ access: t.access_token, refresh: t.refresh_token })
  return me()
}

export async function registerStaff({ name, nationalId, jobCode, email, password, confirm, jobTitle, departmentId }) {
  const t = await request('/auth/staff/register', { method: 'POST', body: { full_name: name, national_id: digits(nationalId), job_code: jobCode, email, password, confirm_password: confirm, accept_terms: true, job_title: jobTitle, department_id: departmentId } })
  if (t.status === 'pending_approval') return { pending: true, detail: t.detail }
  setAuth({ access: t.access_token, refresh: t.refresh_token })
  return me()
}

export const forgotPassword = (nationalId) => request('/auth/password/forgot', { method: 'POST', body: { national_id: digits(nationalId) } })
export const resetPassword = (token, newPassword) => request('/auth/password/reset', { method: 'POST', body: { token, new_password: newPassword } })

// ------------------------------------------------------------ الكتالوج (الأقسام الستة × 6 معاملات، نفس ترتيب الواجهة)
export const DEPT_SLUGS = ['student-success', 'treasury', 'registration', 'youth', 'graduate', 'clinic']
export const TX_IDS = {
  'student-success': ['graduation-statement', 'enrollment-certificate', 'university-card', 'military-deferment', 'clearance', 'record-update'],
  treasury: ['annual-fees', 'certificate-fees', 'transfer-fees', 'training-fees', 'postgraduate-fees', 'card-fees'],
  registration: ['course-registration', 'schedule-conflict', 'grades-statement', 'overload', 'advisor', 'program-transfer'],
  youth: ['social-support', 'trips', 'sports', 'arts', 'initiatives', 'sports-certificate'],
  graduate: ['research-plan', 'postgrad-enrollment', 'thesis-committee', 'turnitin', 'scholarships', 'research-data'],
  clinic: ['medical-exam', 'health-card', 'medical-excuse', 'dental', 'eye-clinic', 'specialist-clinic'],
}
let catalogCache = null
export async function loadCatalog(force = false) {
  if (!catalogCache || force) catalogCache = request('/catalog/departments').catch((e) => { catalogCache = null; throw e })
  return catalogCache
}
export const loadSummary = () => request('/catalog/summary')
export async function resolveService(deptSlug, txId) {
  const deps = await loadCatalog()
  const d = deps[DEPT_SLUGS.indexOf(deptSlug)]
  const s = d?.services?.[(TX_IDS[deptSlug] || []).indexOf(txId)]
  if (!d || !s) throw new ApiError(404, 'الخدمة غير موجودة في النظام')
  return { dept: d, svc: s }
}

// ------------------------------------------------------------ الحجز
const ar = (n) => Number(n).toLocaleString('ar-EG')
const timeLabel = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); const p = h >= 12 ? 'م' : 'ص'; return `${ar(h % 12 || 12)}:${ar(String(m).padStart(2, '0')).padStart(2, '٠')} ${p}` }
const loadLabel = (w) => (w === 0 ? 'منخفض جدًا' : w <= 5 ? 'منخفض' : w <= 10 ? 'متوسط' : 'مرتفع')

export async function buildBookingData(deptSlug, txId) {
  const { dept, svc } = await resolveService(deptSlug, txId)
  const [days, counters, live] = await Promise.all([
    request(`/catalog/services/${svc.id}/days?days=7`),
    request(`/catalog/services/${svc.id}/counters`),
    request(`/catalog/departments/${dept.id}/live`),
  ])
  const withSlots = await Promise.all(days.map(async (d) => ({ d, slots: d.available_slots > 0 ? await request(`/catalog/services/${svc.id}/slots?date=${d.date}`) : [] })))
  const chosen = withSlots.filter((x) => x.slots.length).slice(0, 5)
  const dates = (chosen.length ? chosen : withSlots.slice(0, 4)).map(({ d, slots }) => {
    const dt = new Date(`${d.date}T12:00:00`)
    const full = !slots.some((s) => s.available)
    return {
      id: d.date, weekday: dt.toLocaleDateString('ar-EG', { weekday: 'long' }), day: ar(dt.getDate()),
      month: dt.toLocaleDateString('ar-EG', { month: 'long' }), shortMonth: dt.toLocaleDateString('ar-EG', { month: 'short' }),
      availabilityLabel: full ? 'مكتمل' : 'متاح للحجز',
      availabilityMessage: 'عذرًا، لا يوجد موعد متاح حاليًا لهذه الخدمة',
      availabilityDescription: 'جميع الفترات اكتملت في هذا اليوم. اختر أقرب موعد متاح للمتابعة.',
      statusLabel: 'لا توجد فترات متاحة في اليوم المحدد',
      slots: slots.map((s) => ({ id: s.start, label: timeLabel(s.start), available: s.available, recommended: s.recommended })),
    }
  })
  const auto = { id: 'auto', name: 'أي شباك متاح (توزيع تلقائي)', department: dept.name, waiting: live.waiting, averageMinutes: Math.round(live.avg_service_minutes), load: loadLabel(live.waiting), available: true }
  const real = counters.map((c) => ({ id: String(c.id), name: c.name, department: c.operator ? `الموظف: ${c.operator}` : dept.name, waiting: c.waiting, averageMinutes: c.avg_wait_minutes, load: loadLabel(c.waiting), available: c.status !== 'closed', backendId: c.id }))
  const rec = counters.find((c) => c.recommended && c.status !== 'closed')
  const pct = live.congestion_percent
  return {
    serviceInfo: { expectedDuration: `${ar(svc.avg_minutes)} دقائق`, location: dept.location || dept.name, fee: `${ar(svc.fee)} ج.م`, paymentMethod: svc.payment_note || 'يُحدد عند الشباك' },
    crowd: { percentage: pct, label: pct >= 70 ? 'مرتفع' : pct >= 35 ? 'متوسط' : 'منخفض', summary: 'مؤشر الازدحام الحالي لهذا القسم.', waitingStudents: live.waiting, averageMinutes: Math.round(live.avg_service_minutes), activeWindows: live.active_counters },
    smartRouting: { enabled: true, recommendation: rec ? 'التوجيه الذكي رشّح أسرع شباك متاح.' : 'لا توجد شبابيك مفتوحة الآن؛ سيتم توزيع دورك تلقائيًا.', recommendedWindowId: rec ? String(rec.id) : 'auto' },
    isOpenNow: Boolean(live.is_open_now), dates, windows: [auto, ...real], backend: { serviceId: svc.id, departmentId: dept.id },
  }
}

export async function createRequestWithFiles(svc, files = {}, transactionId, userFields = {}) {
  // بيانات «داخل الطلب» يكتبها الطالب في صفحة المستندات؛ الخادم يرفض الطلب لو ناقص بند إلزامي
  const fields = {}
  svc.required_documents.filter((d) => d.method === 'data').forEach((d) => { const v = String(userFields[d.name] ?? '').trim(); if (v) fields[d.name] = v })
  const req = await request('/requests', { method: 'POST', body: { service_id: svc.id, note: '', fields } })
  const uploadDocs = svc.required_documents.filter((d) => d.method === 'upload')
  const idDoc = uploadDocs[0]
  const others = uploadDocs.slice(1)
  for (const [key, file] of Object.entries(files)) {
    if (!(file instanceof Blob)) continue
    const m = key.match(new RegExp(`^${transactionId}-doc-(\\d+)`))
    const target = key.startsWith('national-id') ? idDoc : m ? others[Number(m[1])] : null
    const form = new FormData()
    form.append('file', file, file.name)
    if (target) form.append('required_document_id', String(target.id))
    await request(`/requests/${req.id}/documents`, { method: 'POST', form })
  }
  return req
}

export async function bookTicket({ bookingData, appointment, files, transactionId, deptSlug, fields }) {
  const { svc } = await resolveService(deptSlug, transactionId)
  await createRequestWithFiles(svc, files, transactionId, fields)
  const win = appointment.window
  const body = { service_id: svc.id }
  if (win?.backendId) body.counter_id = win.backendId
  if (appointment.date?.id && appointment.slot?.id) { body.slot_date = appointment.date.id; body.slot_time = appointment.slot.id }
  const t = await request('/tickets', { method: 'POST', body })
  const live = await request(`/tickets/${t.id}/live`).catch(() => null)
  const rec = ticketRecord(t, { svc, appointment })
  rec.ticket = ticketView(t, live)
  return rec
}

// شكل التذكرة الذي تعرضه الشاشات (ticket.number / reference / progressPercent ...)
export function ticketView(t, live) {
  const ahead = live?.position ?? t.position ?? 0
  const [lo, hi] = t.estimated_range || []
  const called = ['called', 'serving'].includes(t.status)
  const mins = t.estimated_minutes == null ? null : Math.round(t.estimated_minutes)
  return {
    statusLabel: { called: 'تم نداؤك، توجّه للشباك', serving: 'قيد الخدمة الآن' }[t.status] || 'مؤكد ونشط',
    statusNote: t.scheduled_for ? 'موعد مسبق' : 'معاملة فورية',
    peopleAhead: ahead, queuePosition: String(ahead), queueProgressPercent: live?.progress_percent ?? 0,
    estimatedWait: called ? 'دورك الآن' : t.scheduled_for ? 'في موعدك المحجوز' : mins == null ? 'يتحدد عند فتح الشباك' : hi > lo ? `${arN(lo)} – ${arN(hi)} دقيقة` : mins < 1 ? 'أقل من دقيقة' : `حوالي ${arN(mins)} دقيقة`,
    canPostpone: t.status === 'waiting' && !t.scheduled_for,
    id: t.id, number: t.number, queueNumber: t.number, reference: t.ref, status: t.status, position: t.position,
    windowLabel: t.counter_name || 'أي شباك متاح', qrToken: t.qr_token, arrived: t.arrived, canRate: t.can_rate,
    estimatedMinutes: t.estimated_minutes, estimatedRange: t.estimated_range, scheduledFor: t.scheduled_for,
    servingNumber: live?.now_serving?.[0]?.number, progressPercent: live?.progress_percent ?? 0,
    nextNumber: live?.next_number, previousNumber: live?.previous_number,
  }
}
function ticketRecord(t, ctx = {}) {
  const rec = { ticket: ticketView(t), ...ctx, svc: undefined, arrivalConfirmed: t.arrived, serviceName: t.service_name }
  window.localStorage.setItem('scq.student.active-ticket', JSON.stringify(rec))
  return rec
}
export async function currentTicket() {
  const t = await request('/tickets/current')
  if (!t) { window.localStorage.removeItem('scq.student.active-ticket'); return null }
  const live = await request(`/tickets/${t.id}/live`).catch(() => null)
  let cached = null
  try { cached = JSON.parse(window.localStorage.getItem('scq.student.active-ticket') || 'null') } catch { cached = null }
  const rec = { ...(cached || {}), ticket: ticketView(t, live), arrivalConfirmed: t.arrived, serviceName: t.service_name, live, queueEntries: queueEntriesFromLive(t, live, t.arrived) }
  window.localStorage.setItem('scq.student.active-ticket', JSON.stringify(rec))
  return rec
}
export const cancelTicket = async (id) => { await request(`/tickets/${id}/cancel`, { method: 'POST' }); window.localStorage.removeItem('scq.student.active-ticket') }
export const postponeTicket = (id) => request(`/tickets/${id}/postpone`, { method: 'POST' })
export const arriveTicket = (id, code) => request(`/tickets/${id}/arrive`, { method: 'POST', body: { code } })
export async function ticketQrUrl(id) {
  const r = await request(`/tickets/${id}/qr.png`, { raw: true })
  return URL.createObjectURL(await r.blob())
}
export const rateTicket = (id, stars, comment) => request(`/tickets/${id}/rating`, { method: 'POST', body: { stars, comment } })
export const loadNotifications = () => request('/notifications?limit=20')

// ------------------------------------------------------------ الموظف
export const myCounter = () => request('/counters/mine')
export const listCounters = () => request('/counters')
export const openCounter = (id) => request(`/counters/${id}/open`, { method: 'POST' })
export const closeCounter = (id) => request(`/counters/${id}/close`, { method: 'POST' })
export const pauseCounter = (id) => request(`/counters/${id}/pause`, { method: 'POST' })
export const resumeCounter = (id) => request(`/counters/${id}/resume`, { method: 'POST' })
export const callNext = (id) => request(`/counters/${id}/call-next`, { method: 'POST' })
export const callTicket = (cid, tid) => request(`/counters/${cid}/call/${tid}`, { method: 'POST' })
export const counterQueue = (id, filter = 'all', q = '') => request(`/counters/${id}/queue?filter=${filter}${q ? `&q=${encodeURIComponent(q)}` : ''}`)
export const serveTicket = (id, qrToken) => request(`/tickets/${id}/serve`, { method: 'POST', body: { qr_token: qrToken } })
export const ticketByQr = (token) => request(`/tickets/by-qr/${encodeURIComponent(token)}`)
export const finishTicket = (id) => request(`/tickets/${id}/finish`, { method: 'POST', body: {} })
export const absentTicket = (id) => request(`/tickets/${id}/absent`, { method: 'POST' })
export const recallTicket = (id) => request(`/tickets/${id}/recall`, { method: 'POST' })
export const todayStats = (counterId) => request(`/stats/today${counterId ? `?counter_id=${counterId}` : ''}`)

// ---- أداء الشباك: يحوّل /stats/today إلى الشكل الذي تعرضه صفحات الأداء
const arN = (n) => Number(n).toLocaleString('ar-EG')
const hourLabel = (h) => `${arN(h % 12 === 0 ? 12 : h % 12)} ${h < 12 ? 'ص' : 'م'}`
export function performanceFromStats(st = {}) {
  const tones = ['purple', 'violet', 'green', 'gray']
  const reviews = (st.rating?.latest || []).map((r) => ({ name: `${r.student} • الفرقة ${arN(r.academic_year)}`, text: r.comment || 'بدون تعليق', rating: r.stars }))
  return {
    completedToday: st.done_today ?? 0, completedChangePercent: st.done_change_percent ?? 0,
    averageMinutes: st.avg_service_minutes ?? 0, averageTargetMinutes: st.wait_target_minutes ?? 0,
    callCommitmentPercent: st.call_compliance_percent ?? 0, studentRating: st.rating?.avg ?? 0, reviewCount: st.rating?.count ?? 0,
    peakWindow: st.peak_hour != null ? `${hourLabel(st.peak_hour)} - ${hourLabel((st.peak_hour + 1) % 24)}` : null,
    quality: [
      { key: 'fastest', label: 'أسرع معاملة', value: st.fastest_minutes ?? 0, unit: 'دقيقة', icon: 'bi-lightning-charge-fill', tone: 'green' },
      { key: 'wait', label: 'متوسط انتظار الطالب', value: st.avg_wait_minutes ?? 0, unit: 'دقائق', icon: 'bi-hourglass-split', tone: 'purple' },
      { key: 'transfer', label: 'تذاكر محولة', value: st.transfers ?? 0, unit: 'تذاكر', icon: 'bi-arrow-left-right', tone: 'purple' },
      { key: 'noShow', label: 'حالات عدم الحضور', value: st.no_shows ?? 0, unit: 'حالات', icon: 'bi-person-x-fill', tone: 'red' },
    ],
    hourlyTransactions: (st.hourly || []).map((h) => ({ label: `${hourLabel(h.hour)} - ${hourLabel((h.hour + 1) % 24)}`, count: h.done })),
    services: (st.top_services || []).map((s, i) => ({ label: s.name, percent: s.percent ?? 0, tone: tones[i % tones.length] })),
    reviews,
    raw: st,
  }
}
export async function loadPerformance() {
  const c = await myCounter().catch(() => null)
  return performanceFromStats(await todayStats(c?.id))
}

// ---- الإحصائية اليومية السريعة
export function dailyFromStats(st = {}) {
  const p = st.periods || {}
  return {
    completedTickets: st.done_today ?? 0, completionTargetPercent: st.target_percent ?? 0,
    averageWaitMinutes: st.avg_wait_minutes ?? 0, waitImprovementPercent: st.wait_vs_target_percent != null ? Math.max(0, 100 - st.wait_vs_target_percent) : 0,
    waitingStudents: st.waiting_now ?? 0, expectedWaitMinutes: st.expected_clear_minutes ?? 0,
    exceptionCount: (st.no_shows ?? 0) + (st.transfers ?? 0), noShows: st.no_shows ?? 0, transfers: st.transfers ?? 0,
    periods: [
      { label: 'الفترة الصباحية (قبل ١٢ ظهرًا)', tickets: p.morning?.done ?? 0, percent: p.morning?.percent ?? 0 },
      { label: 'فترة الظهيرة وما بعدها', tickets: p.afternoon?.done ?? 0, percent: p.afternoon?.percent ?? 0 },
    ],
    peakTime: st.peak_hour != null ? `${hourLabel(st.peak_hour)} - ${hourLabel((st.peak_hour + 1) % 24)}` : '—',
    services: (st.top_services || []).map((s) => ({ label: s.name, requests: s.count })),
    recommendation: st.recommendation || '',
  }
}
export async function loadDaily() {
  const c = await myCounter().catch(() => null)
  const st = await todayStats(c?.id)
  return { daily: dailyFromStats(st), performance: performanceFromStats(st), counter: c }
}

// ---- طلبات المستندات (الموظف)
export const listRequests = () => request('/requests?limit=200')
export const approveRequest = (id) => request(`/requests/${id}/approve-documents`, { method: 'POST' })
export const setRequestStatus = (id, status, staff_note) => request(`/requests/${id}`, { method: 'PATCH', body: { status, staff_note } })
export async function documentBlobUrl(docId) {
  const r = await request(`/documents/${docId}/file`, { raw: true })
  return URL.createObjectURL(await r.blob())
}
const REQ_STATUS = { submitted: 'new', under_review: 'review', needs_changes: 'needs-documents', ready: 'approved', delivered: 'approved', rejected: 'rejected' }
const fmtSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
export function requestView(r) {
  const missing = r.missing_documents || []
  let status = REQ_STATUS[r.status] || 'review'
  if ((status === 'new' || status === 'review') && missing.length) status = 'needs-documents'
  const docs = (r.documents || []).map((d) => ({
    id: d.id, name: d.original_name, fileName: d.original_name, size: fmtSize(d.size), mimeType: d.content_type, required: true,
    type: d.content_type === 'application/pdf' ? 'PDF' : d.content_type === 'image/png' ? 'PNG' : 'JPG',
  }))
  missing.forEach((m) => docs.push({ name: m, required: true, missing: true, type: 'مطلوب' }))
  return {
    id: r.ticket?.number || `R-${r.id}`, requestId: r.id, student: r.student_name || '—', universityId: r.academic_year ? `الفرقة ${arN(r.academic_year)}` : '',
    studentCode: r.student_code || '', department: '', service: r.service_name, status, documents: docs, fields: r.fields || {},
    reason: r.staff_note || '', submittedAt: new Intl.DateTimeFormat('ar-EG', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(r.created_at)),
    reviewedAt: ['approved', 'rejected', 'needs-documents'].includes(status) ? r.updated_at : null,
  }
}

// ---- الدعم الفني
export const openSupportTicket = ({ category, priority, description }) => request('/support/tickets', { method: 'POST', body: { category, priority, description } })
export const supportPriority = { 'عادية': 'normal', 'متوسطة': 'medium', 'عاجلة': 'urgent' }

export const changePassword = (oldPassword, newPassword) => request('/auth/password/change', { method: 'POST', body: { old_password: oldPassword, new_password: newPassword } })

// ---- الملف الشخصي
export const getProfile = () => request('/profile')
export const updateProfile = (body) => request('/profile', { method: 'PATCH', body })

// ---- أرقام رئيسية الطالب (من بيانات الأقسام الحية)
export async function loadHomeDashboard() {
  const [sum, depts] = await Promise.all([request('/catalog/summary'), request('/catalog/departments')])
  const open = depts.reduce((n, d) => n + (d.active_counters || 0), 0)
  const total = depts.reduce((n, d) => n + (d.total_counters || 0), 0)
  const maxPct = depts.reduce((m, d) => (d.is_open_now ? Math.max(m, d.congestion_percent || 0) : m), 0)
  const level = maxPct >= 70 ? ['مرتفعة', 'high', 'ازدحام ملحوظ، يُفضَّل الحجز بموعد'] : maxPct >= 35 ? ['متوسطة', 'medium', 'حركة متوسطة داخل الكلية'] : ['منخفضة', 'low', 'حركة هادئة داخل الكلية الآن']
  const now = new Date(); const y = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1
  return {
    academicYear: `${y}/${y + 1}`, openWindows: open, totalWindows: total, waitingStudents: sum.waiting,
    averageWaitMinutes: Math.round(sum.avg_wait_minutes), collegeLoad: { level: level[0], tone: level[1], message: level[2] },
    peakMessage: 'متوسط وقت الانتظار العام',
    waitTimes: depts.map((d) => {
      const est = d.services?.length ? Math.round(d.services.reduce((s, x) => s + (x.estimated_minutes || 0), 0) / d.services.length) : Math.round(d.avg_service_minutes)
      const status = !d.is_open_now ? 'مغلق' : (d.congestion_percent || 0) >= 70 ? 'مزدحم' : est <= 6 ? 'سريع' : 'متوسط'
      return { name: d.name, period: d.is_open_now ? `${arN(d.waiting)} في الانتظار` : 'خارج ساعات العمل', minutes: est, status }
    }),
  }
}
export function queueEntriesFromLive(t, live, arrived) {
  const entries = []
  const serving = live?.now_serving?.[0]?.number
  if (serving && serving !== t.number) entries.push({ number: serving, title: 'الدور الحالي عند الشباك', description: 'يجري تقديم الخدمة الآن', state: 'جارية الآن', kind: 'serving' })
  if (live?.previous_number && live.previous_number !== serving) entries.push({ number: live.previous_number, title: 'الدور الذي قبلك مباشرة', description: 'يرجى الاستعداد للتوجه للشباك', state: 'قبلك مباشرة', kind: 'next' })
  const ahead = live?.position ?? t.position ?? 0
  entries.push({ number: t.number, title: 'تذكرتك أنت', description: ahead > 0 ? `متبقي ${arN(ahead)} قبلك` : 'دورك الآن', state: arrived ? 'حاضر بالصالة ✓' : 'لم يتم تأكيد الوصول', kind: 'mine' })
  return entries
}

// ---- استيراد الكشوف (أدمن فقط)
export const importStudents = (year, file) => { const form = new FormData(); form.append('file', file, file.name); return request(`/admin/students/import?year=${year}`, { method: 'POST', form }) }
export const importStaff = (file) => { const form = new FormData(); form.append('file', file, file.name); return request('/admin/staff/import', { method: 'POST', form }) }
// ---- إدارة النظام (أدمن)
export const adminOverview = (from, to) => request(`/stats/overview?date_from=${from}&date_to=${to}`)
export const adminStaffStats = (from, to) => request(`/stats/staff?date_from=${from}&date_to=${to}`)
export async function adminExport(from, to) {
  const r = await request(`/stats/export.xlsx?date_from=${from}&date_to=${to}`, { raw: true })
  const url = URL.createObjectURL(await r.blob())
  const a = document.createElement('a'); a.href = url; a.download = `scq-${from}_${to}.xlsx`; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
export const adminPendingStaff = () => request('/admin/staff?pending=true')
export const adminApproveStaff = (id, approve) => request(`/admin/staff/${id}/approve?approve=${approve}`, { method: 'POST' })
export const adminDepartments = () => request('/admin/departments')
export const adminHours = (id) => request(`/admin/departments/${id}/hours`)
export const adminSetHours = (id, hours) => request(`/admin/departments/${id}/hours`, { method: 'PUT', body: hours })
export const adminServices = () => request('/admin/services')
export const adminCounters = () => request('/admin/counters')
export const adminSaveCounter = (id, body) => request(`/admin/counters${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body })
export const adminHolidays = () => request('/admin/holidays')
export const adminAddHoliday = (day, reason) => request('/admin/holidays', { method: 'POST', body: { day, reason } })
export const adminDeleteHoliday = (id) => request(`/admin/holidays/${id}`, { method: 'DELETE' })
export const adminFeedback = () => request('/feedback?limit=100')
export const adminSetFeedback = (id, status) => request(`/feedback/${id}?status=${status}`, { method: 'PATCH' })
export const adminSupport = () => request('/support/tickets')
export const adminSetSupport = (id, status) => request(`/support/tickets/${id}?status=${status}`, { method: 'PATCH' })
export const adminResetPassword = (nationalId, newPassword) =>
  request('/admin/users/reset-password', { method: 'POST', body: { national_id: digits(nationalId), new_password: newPassword } })

// ---------------- إشعارات الموبايل (Web Push)
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const b64ToBytes = (s) => {
  const raw = atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}
export async function pushEnabled() {
  if (!pushSupported() || Notification.permission !== 'granted') return false
  const reg = await navigator.serviceWorker.getRegistration()
  return Boolean(reg && (await reg.pushManager.getSubscription()))
}
export async function enablePush() {
  if (!pushSupported()) throw new ApiError(0, 'المتصفح ده مش بيدعم الإشعارات. على الآيفون ضيف الموقع للشاشة الرئيسية الأول.')
  const { public_key: key, enabled } = await request('/push/key')
  if (!enabled || !key) throw new ApiError(0, 'الإشعارات مش متفعلة على السيرفر لسه.')
  if ((await Notification.requestPermission()) !== 'granted') throw new ApiError(0, 'لازم تسمح بالإشعارات من إعدادات المتصفح.')
  const reg = await navigator.serviceWorker.register('/sw.js')
  await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) })
  await request('/push/subscribe', { method: 'POST', body: sub.toJSON() })
  return true
}
export async function disablePush() {
  const reg = pushSupported() && await navigator.serviceWorker.getRegistration()
  const sub = reg && await reg.pushManager.getSubscription()
  if (!sub) return
  await request('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(() => {})
  await sub.unsubscribe()
}

// ---------------- طلباتي + الشهادة + التحقق
export const myRequests = () => request('/requests/mine')
export async function downloadCertificate(id) {
  const r = await request(`/requests/${id}/certificate.pdf`, { raw: true })
  const url = URL.createObjectURL(await r.blob())
  const a = Object.assign(document.createElement('a'), { href: url, download: `certificate-REQ-${String(id).padStart(5, '0')}.pdf` })
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
export const verifyCertificate = (code) => request(`/verify/${encodeURIComponent(code)}`)

// ---------------- رفع المستندات من الموبايل بـ QR
export const createRelay = (targets) => request('/relay', { method: 'POST', body: { targets } })
export const relayInfo = (token) => request(`/relay/${token}`)
export async function relayQrUrl(token) {
  const r = await request(`/relay/${token}/qr.png`, { raw: true })
  return URL.createObjectURL(await r.blob())
}
export const relayList = (token) => request(`/relay/${token}/files`)
export async function relayFile(token, f) {
  const r = await request(`/relay/${token}/files/${f.id}`, { raw: true })
  return new File([await r.blob()], f.name, { type: f.type })
}
export function relayUpload(token, key, file) {
  const form = new FormData()
  form.append('key', key)
  form.append('file', file, file.name || 'photo.jpg')
  return request(`/relay/${token}/files`, { method: 'POST', form, retry: false })
}
export const serviceDetails = (id) => request(`/catalog/services/${id}`)
export function uploadRequestDoc(requestId, requiredDocumentId, file) {
  const form = new FormData()
  form.append('file', file, file.name || 'file')
  if (requiredDocumentId) form.append('required_document_id', String(requiredDocumentId))
  return request(`/requests/${requestId}/documents`, { method: 'POST', form, retry: false })
}
