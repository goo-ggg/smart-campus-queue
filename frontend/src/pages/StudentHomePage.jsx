import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { arriveTicket, cancelTicket, currentTicket } from '../api.js'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import TicketQrCode from '../components/booking/TicketQrCode.jsx'
import './StudentHomePage.css'

const serviceCategories = [
  { id: 'student-affairs', label: 'شؤون الطلاب', icon: 'bi-mortarboard', target: 'شؤون الطلاب' },
  { id: 'finance', label: 'الخزينة المالية', icon: 'bi-cash-stack', target: 'الخزينة' },
  { id: 'registration', label: 'التسجيل والإرشاد', icon: 'bi-journal-bookmark', target: 'التسجيل والإرشاد' },
  { id: 'youth', label: 'رعاية الشباب', icon: 'bi-lightbulb', target: 'رعاية الشباب' },
  { id: 'clinics', label: 'العيادات الطبية', icon: 'bi-briefcase-medical', target: 'العيادات الطبية' },
  { id: 'graduate', label: 'الدراسات العليا', icon: 'bi-award', target: 'الدراسات العليا' },
]

const demoDashboard = {
  academicYear: '2026/2027',
  openWindows: 15,
  totalWindows: 18,
  waitingStudents: 51,
  averageWaitMinutes: 5,
  collegeLoad: { level: 'منخفضة', tone: 'low', message: 'حركة هادئة داخل الكلية الآن' },
  peakMessage: 'متوسط وقت الانتظار العام',
  waitTimes: [
    { name: 'شؤون الطلاب', period: 'الفترة الصباحية (٨–١٢)', minutes: 5, status: 'سريع' },
    { name: 'الخزينة', period: 'الفترة المسائية (١–٤)', minutes: 8, status: 'متوسط' },
    { name: 'الدراسات العليا', period: 'الفترة الصباحية (٨–١٢)', minutes: 4, status: 'سريع' },
    { name: 'التسجيل والخريجين', period: 'الفترة المسائية (٥–٧)', minutes: 11, status: 'مزدحم' },
  ],
}

const activeTicketStorageKey = 'scq.student.active-ticket'

function readActiveTicket() {
  try {
    return JSON.parse(window.localStorage.getItem(activeTicketStorageKey) || 'null')
  } catch {
    return null
  }
}

function SuggestionCard({ suggestionType, setSuggestionType, suggestionService, setSuggestionService, suggestionText, setSuggestionText, suggestionSent, sentSuggestionType, submitSuggestion }) {
  return <section className="student-suggestion-card student-suggestion-card--active" aria-labelledby="student-suggestion-title">
    <div className="student-suggestion-card__heading">
      <span className="student-section-heading__icon"><i className="bi bi-envelope-paper" /></span>
      <div><span className="student-suggestion-card__badge"><i className="bi bi-megaphone" /> صوت الطالب والتطوير</span><h2 id="student-suggestion-title">صندوق الشكاوى والمقترحات الطلابية</h2><p>رأيك يهمنا لتطوير تجربة الانتظار وجودة الخدمات بالكلية وتحسين كفاءة الموظفين.</p></div>
    </div>
    <form onSubmit={submitSuggestion}>
      <fieldset className="student-suggestion-types"><legend>نوع المشاركة</legend>
        {['مقترح تطوير', 'شكوى بخصوص الخدمة'].map((type) => <label className={suggestionType === type ? 'is-selected' : ''} key={type}>
          <input type="radio" name="suggestionType" value={type} checked={suggestionType === type} onChange={() => setSuggestionType(type)} />
          <i className={`bi ${type === 'مقترح تطوير' ? 'bi-lightbulb' : 'bi-exclamation-triangle'}`} />{type}
        </label>)}
      </fieldset>
      <div className="student-suggestion-service"><span>القسم أو الإدارة المعنية</span><ServiceDropdown value={suggestionService} onChange={setSuggestionService} /></div>
      <label className="student-suggestion-message"><span>تفاصيل الملاحظة أو المقترح</span><textarea value={suggestionText} onChange={(event) => setSuggestionText(event.target.value)} placeholder="اكتب ملاحظاتك بالتفصيل هنا، سيساعدنا ذلك على تطوير الخدمات..." rows="3" /></label>
      <div className="student-suggestion-footer">
        {suggestionSent ? <span className="student-suggestion-success"><i className="bi bi-check-circle-fill" />تم إرسال {sentSuggestionType === 'مقترح تطوير' ? 'المقترح' : 'الشكوى'} بنجاح، شكرًا لك.</span> : <small>سيتم فحص {suggestionType === 'مقترح تطوير' ? 'المقترح' : 'الشكوى'} من إدارة الجودة وتطوير الخدمات بالكلية.</small>}
        <button type="submit" disabled={!suggestionText.trim()}><span>إرسال {suggestionType === 'مقترح تطوير' ? 'المقترح' : 'الشكوى'}</span><i className="bi bi-send" /></button>
      </div>
    </form>
  </section>
}

function ServiceDropdown({ value, onChange }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="student-suggestion-select">
      <i className="bi bi-building" aria-hidden="true" />
      <button type="button" className="student-suggestion-select__trigger" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <span>{value}</span><i className="bi bi-chevron-down" aria-hidden="true" />
      </button>
      {open && <div className="student-suggestion-select__menu" role="listbox" aria-label="اختار القسم أو الخدمة">
        {serviceCategories.map((service) => <button type="button" role="option" aria-selected={value === service.target} className={value === service.target ? 'is-selected' : ''} key={service.id} onClick={() => { onChange(service.target); setOpen(false) }}>{service.target}</button>)}
      </div>}
    </div>
  )
}

export default function StudentHomePage() {
  const location = useLocation()
  const navigate = useNavigate()
  const studentName = location.state?.student?.name || window.sessionStorage.getItem('scq.student.name') || 'الطالب'
  const [serverTicket, setServerTicket] = useState(undefined)
  useEffect(() => {
    let on = true
    const load = () => currentTicket().then((t) => { if (on) setServerTicket(t) }).catch(() => {})
    load()
    const timer = setInterval(load, 10000)
    return () => { on = false; clearInterval(timer) }
  }, [])
  const activeTicket = serverTicket !== undefined ? serverTicket : (location.state?.activeTicket || readActiveTicket())
  const ticket = activeTicket?.ticket || {}
  const appointment = activeTicket?.appointment || {}
  const appointmentWindow = appointment.window
  const ticketNumber = ticket.number || ticket.queueNumber || 'A-024'
  const ticketPrefix = ticketNumber.match(/^[A-Z-]*/)?.[0] || 'A-'
  const ticketSequence = Number(ticketNumber.match(/\d+$/)?.[0] || 24)
  const makeQueueNumber = (offset) => `${ticketPrefix}${String(Math.max(1, ticketSequence + offset)).padStart(3, '0')}`
  const queueEntries = Array.isArray(activeTicket?.queueEntries) ? activeTicket.queueEntries : [
    { number: ticket.servingNumber || makeQueueNumber(-2), title: 'الدور الحالي عند الشباك', description: 'يجري تقديم الخدمة الآن', state: 'جارية الآن', kind: 'serving' },
    { number: makeQueueNumber(-1), title: 'الدور التالي مباشرة', description: 'يرجى الاستعداد للتوجه للشباك', state: 'متبقي ١ طالب • ٣ دقائق', kind: 'next' },
    { number: ticketNumber, title: `تذكرتك أنت (${studentName})`, description: 'تم تأكيد وصولك • متبقي طالبان قبلك', state: 'حاضر بالصالة ✓', kind: 'mine' },
    { number: makeQueueNumber(1), title: 'في قائمة الانتظار', description: 'سيتم النداء بعد انتهاء دورك', state: 'قادم', kind: 'waiting' },
    { number: makeQueueNumber(2), title: 'في قائمة الانتظار', description: 'سيتم النداء حسب ترتيب الدور', state: 'قادم', kind: 'waiting' },
  ]
  const transactionTitle = activeTicket?.transaction?.title || activeTicket?.transactionTitle || activeTicket?.serviceName || 'استخراج بيان نجاح / شهادة تخرج'
  const ticketDepartment = activeTicket?.transaction?.department || activeTicket?.service?.department || 'شؤون الطلاب'
  const ticketProgress = Math.max(0, Math.min(100, Number(ticket.progressPercent ?? 80)))
  const requiredDocumentsValue = activeTicket?.requiredDocuments || activeTicket?.transaction?.requiredDocuments
  const requiredDocuments = Array.isArray(requiredDocumentsValue) ? requiredDocumentsValue : [
    'بطاقة الرقم القومي الأصلية أو كارنيه الكلية',
    'إيصال سداد الرسوم الجامعية (عبر فوري أو البنك)',
    'عدد 2 صورة شخصية حديثة (في حال طلب القيد لأول مرة)',
  ]
  const dashboard = useMemo(() => {
    const incoming = location.state?.dashboardData || {}
    return {
      ...demoDashboard,
      ...incoming,
      collegeLoad: { ...demoDashboard.collegeLoad, ...(incoming.collegeLoad || {}) },
      waitTimes: incoming.waitTimes || demoDashboard.waitTimes,
    }
  }, [location.state?.dashboardData])
  const [selectedService, setSelectedService] = useState(serviceCategories[0])
  const [suggestionType, setSuggestionType] = useState('مقترح تطوير')
  const [suggestionService, setSuggestionService] = useState('شؤون الطلاب')
  const [suggestionText, setSuggestionText] = useState('')
  const [suggestionSent, setSuggestionSent] = useState(false)
  const [sentSuggestionType, setSentSuggestionType] = useState('')
  const [suggestionModalOpen, setSuggestionModalOpen] = useState(false)
  const [arrivalModalOpen, setArrivalModalOpen] = useState(false)
  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [cancelSuccessModalOpen, setCancelSuccessModalOpen] = useState(false)

  const loadPercent = Math.min(100, Math.round((dashboard.waitingStudents / Math.max(1, dashboard.totalWindows * 5)) * 100))

  const submitSuggestion = (event) => {
    event.preventDefault()
    if (!suggestionText.trim()) return
    setSentSuggestionType(suggestionType)
    setSuggestionSent(true)
    setSuggestionModalOpen(true)
    setSuggestionText('')
  }

  const continueQueue = async () => {
    setArrivalModalOpen(false)
    try { await arriveTicket(ticket.id) } catch (e) { window.alert(e.message); return }
    const confirmedTicket = { ...activeTicket, arrivalConfirmed: true }
    window.localStorage.setItem(activeTicketStorageKey, JSON.stringify(confirmedTicket))
    navigate('/student/home', { state: { student: { name: studentName }, activeTicket: confirmedTicket, hasActiveTicket: true } })
  }

  const confirmTicketCancellation = async () => {
    try { await cancelTicket(ticket.id); setServerTicket(null) } catch (e) { window.alert(e.message); return }
    window.localStorage.removeItem(activeTicketStorageKey)
    setCancelModalOpen(false)
    setCancelSuccessModalOpen(true)
  }

  const returnHomeAfterCancellation = () => {
    setCancelSuccessModalOpen(false)
    navigate('/student/home', { state: { student: { name: studentName } } })
  }

  const bookAgainAfterCancellation = () => {
    setCancelSuccessModalOpen(false)
    navigate('/student/services', { state: { student: { name: studentName } } })
  }

  const closeSuggestionModal = () => {
    setSuggestionModalOpen(false)
    setSuggestionSent(false)
  }

  return (
    <div className="student-home" dir="rtl">
      <Navbar variant="student" userName={studentName} />
      <main className="student-home__main">
        <section className="student-welcome">
          <div className="student-welcome__badge"><i className="bi bi-stars" /> بوابة الطالب الذكية <span>•</span> العام الجامعي {dashboard.academicYear}</div>
          <h1>أهلاً بك، <strong>{studentName}</strong> <span className="student-welcome__wave" aria-hidden="true">👋</span></h1>
          <p>{activeTicket ? 'تابع تذكرتك الجامعية، وتعرّف على حالة الشباك والمستندات المطلوبة قبل التوجه للكلية.' : 'هذه منصتك الجامعية لمتابعة خدمات الكلية وحجز دورك بسهولة. اختار الخدمة المناسبة، واحصل على رقمك دون انتظار.'}</p>
        </section>

        {activeTicket ? <div className="student-active-dashboard">
          <div className="student-active-dashboard__main">
            <section className="student-active-ticket">
              <header className="student-active-ticket__header">
                <span className="student-active-ticket__icon"><i className="bi bi-person-vcard-fill" /></span>
                <div className="student-active-ticket__title"><span className="student-active-ticket__status"><i /> حجز نشط ومؤكد</span><h2>{ticketDepartment} - {transactionTitle}</h2></div>
                <div className="student-active-ticket__window"><small>القسم / الشباك</small><strong>{appointmentWindow?.name || ticket.windowLabel || 'شباك ١'}{!appointmentWindow?.name && !ticket.windowLabel ? ` (${ticketDepartment})` : ''}</strong></div>
              </header>
              <div className="student-active-ticket__body">
                <div className="student-active-ticket__ticket-details"><small>رقم تذكرتك في الطابور الذكي</small><div><strong>{ticketNumber}</strong><span><small>/ دورك الحالي</small></span></div><em><i className="bi bi-stopwatch" /> الوقت المتوقع المتبقي: <b>{ticket.estimatedWait || 'حوالي ٦ دقائق'}</b></em></div>
                <div className="student-active-ticket__qr-wrap"><div className="student-active-ticket__qr-card"><TicketQrCode ticketId={ticket.id} image={ticket.qrCodeImage} value={ticket.reference || ticketNumber} className="student-active-ticket__qr" imageClassName="student-active-ticket__qr-image" /><small>رمز QR</small></div><div className="student-active-ticket__meter" style={{ '--ticket-progress': `${Number(ticket.queueProgressPercent ?? 72) * 3.6}deg` }}><strong>{ticket.queuePosition || '٢'}</strong><small>طلاب قبلك</small></div></div>
              </div>
              <div className="student-active-ticket__progress"><div><span><i /> مؤشر الطابور الحي: الشباك يستقبل الآن {ticket.servingNumber || 'A-022'}</span><strong>{ticketProgress}% من مسار الانتظار اكتمل</strong></div><div className="student-active-ticket__progress-line"><i style={{ width: `${ticketProgress}%` }} /></div></div>
              <div className={`student-active-ticket__actions${activeTicket.arrivalConfirmed ? ' is-arrival-confirmed' : ''}`}>{activeTicket.arrivalConfirmed ? <span className="student-arrival-confirmed"><i className="bi bi-check-circle-fill" /> تم تأكيد الوصول للصالة بنجاح <b>• أنت في مسار النداء المباشر</b></span> : <button type="button" onClick={() => setArrivalModalOpen(true)}><i className="bi bi-geo-alt" /> تأكيد الوصول للصالة</button>}<button type="button" onClick={() => setCancelModalOpen(true)}><i className="bi bi-x-circle" /> إلغاء الحجز</button></div>
            </section>
            {activeTicket.arrivalConfirmed && <section className="student-queue-call" aria-labelledby="student-queue-call-title">
              <header className="student-queue-call__header"><span className="student-queue-call__icon"><i className="bi bi-clipboard2-check" /></span><div><h2 id="student-queue-call-title">تسلسل الأدوار والنداء المباشر</h2><p>{appointmentWindow?.name || ticket.windowLabel || 'شباك ١ (شؤون الطلاب)'} • متابعة حية لترتيب الانتظار</p></div><span className="student-queue-call__live"><i /> مباشر وحالي</span></header>
              <div className="student-queue-call__rows">{queueEntries.map((entry, index) => <article className={`student-queue-call__row is-${entry.kind || 'waiting'}`} key={`${entry.number || entry.ticketNumber}-${index}`}><span className="student-queue-call__number">{entry.number || entry.ticketNumber}</span><div className="student-queue-call__copy"><strong>{entry.title || entry.name}</strong><small>{entry.description || entry.statusText || ''}</small></div><span className="student-queue-call__state">{entry.state || entry.status || ''}</span></article>)}</div>
            </section>}
            <section className="student-active-ticket-info"><div className="student-active-ticket-info__copy"><strong><i className="bi bi-map" /> حالة الخدمات الطلابية المتكاملة</strong><b>توجه الطالب داخل الكلية</b><p>{ticket.arrivalNote || `الدور الأرضي — توجّه من البوابة الرئيسية لكلية التربية النوعية إلى ${appointmentWindow?.department || 'منطقة شؤون الطلاب'}، واتبع اللوحات الإرشادية حتى تصل إلى الشباك المخصص.`}</p></div></section>
          </div>
          <aside className="student-active-dashboard__side">
            <section className="student-active-live-panel"><div className="student-active-live-panel__heading"><strong>المؤشر الميداني المباشر</strong><span><i /> حي ومضيء</span></div><div className="student-active-live-panel__station"><span><small>الشباك النشط لحجزك</small><strong>{ticket.windowLabel || appointmentWindow?.name || 'شباك ١ (شؤون الطلاب)'}</strong></span><b>يعمل الآن <strong>{ticket.servingNumber || 'A-022'}</strong></b></div><p><i className="bi bi-info-circle" /> يرجى التواجد بالقرب من قاعة شؤون الطلاب (الدور الأرضي) عند اقتراب دورك. سيتم تنبيهك عند وصول الدور.</p></section>
            <section className="student-active-documents"><h3><i className="bi bi-card-checklist" /> المستندات المطلوب تجهيزها للحجز النشط:</h3>{requiredDocuments.map((document, index) => { const label = typeof document === 'string' ? document : document.name || document.title || document.label; return <div className="student-active-document" key={document.id || label || index}><span>{label}</span><i className="bi bi-check-circle-fill" /></div> })}</section>
          </aside>
          <div className="student-active-dashboard__suggestion"><SuggestionCard suggestionType={suggestionType} setSuggestionType={setSuggestionType} suggestionService={suggestionService} setSuggestionService={setSuggestionService} suggestionText={suggestionText} setSuggestionText={setSuggestionText} suggestionSent={suggestionSent} sentSuggestionType={sentSuggestionType} submitSuggestion={submitSuggestion} /></div>
        </div> : <div className="student-dashboard-grid">
          <div className="student-dashboard-main">
            <section className="student-service-card" aria-labelledby="student-services-title">
              <div className="student-section-heading">
                <span className="student-section-heading__icon"><i className="bi bi-ui-checks-grid" /></span>
                <div><h2 id="student-services-title">اطلع على الخدمات</h2><p>اختار القسم والخدمة اللي محتاجها علشان تبدأ الحجز</p></div>
              </div>
              <div className="student-service-grid">
                {serviceCategories.map((service) => <button type="button" key={service.id} className={`student-service-option${selectedService.id === service.id ? ' is-selected' : ''}`} onClick={() => setSelectedService(service)} aria-pressed={selectedService.id === service.id}>
                  <i className={`bi ${service.icon}`} /><span>{service.label}</span>
                </button>)}
              </div>
              <button className="student-book-button" type="button" onClick={() => navigate('/student/services', { state: { selectedService: selectedService.target, student: { name: studentName }, dashboardData: dashboard } })}>
                <i className="bi bi-ticket-perforated" /><span>اختيار الخدمة وحجز الدور</span><i className="bi bi-arrow-left" />
              </button>
            </section>

            <section className="student-suggestion-card" aria-labelledby="student-suggestion-title">
              <div className="student-section-heading student-section-heading--suggestion">
                <span className="student-section-heading__icon"><i className="bi bi-envelope-paper" /></span>
                <div><h2 id="student-suggestion-title">صندوق الاقتراحات والشكاوى</h2><p>شاركنا رأيك لتحسين خدمات الكلية وتجربتك داخل المنظومة</p></div>
              </div>
              <form onSubmit={submitSuggestion}>
                <fieldset className="student-suggestion-types"><legend>نوع المشاركة</legend>
                  {['مقترح تطوير', 'شكوى بخصوص الخدمة'].map((type) => <label className={suggestionType === type ? 'is-selected' : ''} key={type}>
                    <input type="radio" name="suggestionType" value={type} checked={suggestionType === type} onChange={() => { setSuggestionType(type); setSuggestionSent(false) }} />
                    <i className={`bi ${type === 'مقترح تطوير' ? 'bi-lightbulb' : 'bi-exclamation-triangle'}`} />{type}
                  </label>)}
                </fieldset>
                <div className="student-suggestion-service"><span>القسم أو الخدمة</span><ServiceDropdown value={suggestionService} onChange={setSuggestionService} /></div>
                <label className="student-suggestion-message"><span>{suggestionType === 'مقترح تطوير' ? 'تفاصيل المقترح' : 'تفاصيل الشكوى'}</span><textarea value={suggestionText} onChange={(event) => { setSuggestionText(event.target.value); setSuggestionSent(false) }} placeholder={suggestionType === 'مقترح تطوير' ? 'اكتب مقترحك لمساعدتنا على تطوير الخدمات...' : 'اكتب تفاصيل الشكوى لمساعدتنا على حلها...'} rows="3" /></label>
                <div className="student-suggestion-footer">
                  {suggestionSent ? <span className="student-suggestion-success"><i className="bi bi-check-circle-fill" />تم إرسال {sentSuggestionType === 'مقترح تطوير' ? 'المقترح' : 'الشكوى'} بنجاح، شكرًا لك.</span> : <small>سيتم مراجعة مشاركتك من إدارة الكلية بكل سرية.</small>}
                  <button type="submit" disabled={!suggestionText.trim()}><span>إرسال {suggestionType === 'مقترح تطوير' ? 'المقترح' : 'الشكوى'}</span><i className="bi bi-send" /></button>
                </div>
              </form>
            </section>
          </div>

          <aside className="student-dashboard-side">
            <section className="student-campus-card" aria-label="حالة الكلية الآن">
              <div className="student-side-card__heading"><strong>الحالة الحالية للكلية</strong><span className={`student-load-pill student-load-pill--${dashboard.collegeLoad.tone}`}><i />{dashboard.collegeLoad.level}</span></div>
              <div className="student-campus-count"><span className="student-campus-count__icon"><i className="bi bi-building-check" /></span><div><strong>{dashboard.openWindows} <small>شباكًا</small></strong><span>مفتوح حاليًا</span></div><span className="student-campus-count__caption">من {dashboard.totalWindows} شباك</span></div>
              <div className="student-campus-progress"><span style={{ width: `${Math.max(8, 100 - loadPercent)}%` }} /></div>
              <p className="student-campus-note"><i className="bi bi-info-circle" />{dashboard.collegeLoad.message}</p>
            </section>

            <section className="student-ai-card" aria-label="توقع وقت الانتظار">
              <div className="student-side-card__heading"><strong>متوسط وقت الانتظار العام</strong><span className="student-ai-tag"><i className="bi bi-stars" />توقع ذكي</span></div>
              <div className="student-ai-result"><div className="student-ai-ring" style={{ '--load-percent': `${loadPercent}%` }}><span><i className="bi bi-moon-stars" /><strong>{dashboard.averageWaitMinutes}</strong><small>دقيقة</small></span></div><p>{dashboard.peakMessage}<br /><b>{dashboard.waitingStudents}</b> طالبًا في الانتظار الآن</p></div>
              <div className="student-wait-times"><h3>مؤشر أوقات الطوابير والإدارات</h3><div>{dashboard.waitTimes.map((item) => <article key={item.name}><span>{item.name} <small>{item.period}</small></span><strong>{item.minutes} دقائق <em className={`is-${item.status === 'سريع' ? 'fast' : item.status === 'مزدحم' ? 'busy' : 'normal'}`}>• {item.status}</em></strong></article>)}</div></div>
            </section>

          </aside>
        </div>}
      </main>
      {suggestionModalOpen && <div className="student-success-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closeSuggestionModal() }}>
        <section className="student-success-modal" role="dialog" aria-modal="true" aria-labelledby="student-success-title">
          <button className="student-success-modal__close" type="button" onClick={closeSuggestionModal} aria-label="إغلاق">×</button>
          <span className="student-success-modal__icon"><i className="bi bi-check-lg" /></span>
          <h2 id="student-success-title">{sentSuggestionType === 'مقترح تطوير' ? 'تم إرسال مقترحك بنجاح' : 'تم إرسال شكواك بنجاح'}</h2>
          <p>{sentSuggestionType === 'مقترح تطوير' ? 'شكرًا لمشاركتك، سيقوم فريقنا بمراجعة مقترحك للمساهمة في تحسين الخدمات.' : 'شكرًا لتواصلك معنا، سيقوم فريق الدعم بمراجعة شكواك والرد عليك في أقرب وقت.'}</p>
          <button className="student-success-modal__confirm" type="button" onClick={closeSuggestionModal}>حسنًا</button>
        </section>
      </div>}
      {arrivalModalOpen && <div className="student-success-overlay student-arrival-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setArrivalModalOpen(false) }}>
        <section className="student-arrival-modal" role="dialog" aria-modal="true" aria-labelledby="student-arrival-title">
          <button className="student-success-modal__close" type="button" onClick={() => setArrivalModalOpen(false)} aria-label="إغلاق">×</button>
          <span className="student-success-modal__icon"><i className="bi bi-check-lg" /></span>
          <h2 id="student-arrival-title">تم تأكيد الوصول للصالة بنجاح</h2>
          <p>تم تسجيل حضورك بنجاح. تابع حالة الطابور واستعد للتوجه إلى الشباك عند اقتراب دورك.</p>
          <div className="student-arrival-modal__ticket"><strong>{ticketDepartment}</strong><span>تذكرتك: <b>{ticketNumber}</b></span></div>
          <button className="student-arrival-modal__continue" type="button" onClick={continueQueue}><span>متابعة الطابور الآن</span><i className="bi bi-arrow-left" /></button>
        </section>
      </div>}
      {cancelModalOpen && <div className="student-success-overlay student-cancel-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setCancelModalOpen(false) }}>
        <section className="student-success-modal student-cancel-modal" role="dialog" aria-modal="true" aria-labelledby="student-cancel-title">
          <button className="student-success-modal__close" type="button" onClick={() => setCancelModalOpen(false)} aria-label="إغلاق">×</button>
          <span className="student-cancel-modal__icon"><i className="bi bi-exclamation-triangle-fill" /></span>
          <h2 id="student-cancel-title">تأكيد إلغاء الحجز</h2>
          <p>هل أنت متأكد من رغبتك في إلغاء حجزك؟ بعد الإلغاء لن يتم استرداد الرسوم، ويمكنك حجز موعد جديد لاحقًا.</p>
          <div className="student-arrival-modal__ticket"><strong>{ticketDepartment}</strong><span>تذكرتك: <b>{ticketNumber}</b></span></div>
          <div className="student-cancel-modal__actions"><button className="student-cancel-modal__keep" type="button" onClick={() => setCancelModalOpen(false)}>تراجع، متابعة الدور</button><button className="student-cancel-modal__confirm" type="button" onClick={confirmTicketCancellation}><i className="bi bi-trash3" /> نعم، إلغاء الحجز</button></div>
        </section>
      </div>}
      {cancelSuccessModalOpen && <div className="student-success-overlay student-cancel-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) returnHomeAfterCancellation() }}>
        <section className="student-success-modal student-cancel-modal" role="dialog" aria-modal="true" aria-labelledby="student-cancel-success-title">
          <button className="student-success-modal__close" type="button" onClick={returnHomeAfterCancellation} aria-label="إغلاق">×</button>
          <span className="student-cancel-modal__icon student-cancel-modal__icon--success"><i className="bi bi-check-circle-fill" /></span>
          <h2 id="student-cancel-success-title">تم إلغاء الحجز بنجاح</h2>
          <p>تم إلغاء تذكرتك بنجاح. يمكنك حجز دور جديد أو العودة إلى الصفحة الرئيسية، ويمكنك الحجز مرة أخرى في أي وقت.</p>
          <div className="student-cancel-modal__ticket student-cancel-modal__ticket--cancelled"><strong><i className="bi bi-calendar-x" /> رقم التذكرة: <b>{ticketNumber}</b></strong><span className="student-cancel-modal__cancelled-badge">ملغاة</span></div>
          <div className="student-cancel-modal__actions"><button className="student-cancel-modal__keep" type="button" onClick={bookAgainAfterCancellation}><i className="bi bi-plus-circle" /> احجز دور جديد</button><button className="student-cancel-modal__home" type="button" onClick={returnHomeAfterCancellation}><i className="bi bi-house-fill" /> العودة للرئيسية</button></div>
        </section>
      </div>}
    </div>
  )
}
