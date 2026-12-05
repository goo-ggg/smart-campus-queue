import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import EmployeeHomeNavigation from '../components/layout/EmployeeHomeNavigation.jsx'
import './EmployeeHomePage.css'

const employeeProfileKey = 'scq.employee.profile'
const demoQueue = [
  { number: 'A-025', name: 'أحمد علي السيد', service: 'استخراج كارنيه للطالب', department: 'الفرقة الأولى • قسم تكنولوجيا التعليم', wait: '٤ دقائق' },
  { number: 'A-026', name: 'نور إبراهيم', service: 'اعتماد استمارة تدريب ميداني', department: 'الفرقة الرابعة • اعتماد مبدئي', wait: '٦ دقائق' },
  { number: 'A-027', name: 'محمد إبراهيم علي', service: 'طلب التحاق قسم موسيقى', department: 'طالب مستجد • عينة موسيقية', wait: '٨ دقائق' },
]
const transferWindows = [
  { department: 'الخزينة والمعاملات المالية', window: 'شباك ٢ (سداد رسوم معتمدة)', queue: '٢ طالب في الانتظار، طالب واحد قبلك' },
  { department: 'شؤون الطلاب', window: 'شباك ٣ (شؤون الطلاب)', queue: '٣ طلاب في الانتظار، طالبان قبلك' },
  { department: 'التسجيل والإرشاد', window: 'شباك ١ (التسجيل والإرشاد)', queue: 'طالبان في الانتظار، طالب واحد قبلك' },
]

function loadEmployee() {
  try { return JSON.parse(window.localStorage.getItem(employeeProfileKey) || '{}') } catch { return {} }
}

export default function EmployeeHomePage() {
  const location = useLocation()
  const navigate = useNavigate()
  const employee = useMemo(() => {
    const stored = loadEmployee()
    const passed = location.state?.employee || {}
    return { ...stored, ...passed, name: passed.name || stored.name || window.sessionStorage.getItem('scq.employee.name') || 'الموظف' }
  }, [location.state?.employee])
  const transferTicket = location.state?.openTransferModal ? location.state.transferTicket : null
  const [queue, setQueue] = useState(() => location.state?.employeeDashboardData?.queue || demoQueue)
  const [currentTransaction, setCurrentTransaction] = useState(() => transferTicket ? { studentId: '30104151201948', status: 'قيد الاستدعاء', time: '06:28 ص', ...transferTicket } : location.state?.employeeDashboardData?.currentTransaction || { number: 'A-024', name: 'سارة محمود الشربيني', service: 'طلب استخراج شهادة نجاح', studentId: '30104151201948', department: employee.department || 'قسم تكنولوجيا التعليم', status: 'قيد الاستدعاء', time: '06:28 ص' })
  const [finishedTransaction, setFinishedTransaction] = useState(null)
  const [transferModalOpen, setTransferModalOpen] = useState(Boolean(transferTicket))
  const [transferredTransaction, setTransferredTransaction] = useState(null)
  const [transferDepartment, setTransferDepartment] = useState(transferWindows[0].department)
  const [transferWindow, setTransferWindow] = useState(transferWindows[0].window)
  const [transferReason, setTransferReason] = useState('استكمال سداد رسوم دراسية / استخراج إيصال')
  const [transferNote, setTransferNote] = useState('')
  const [preservePriority, setPreservePriority] = useState(true)
  const [isPaused, setIsPaused] = useState(false)
  const [completedCount, setCompletedCount] = useState(28)
  const dashboard = { waiting: 12, averageMinutes: 4.5, completed: completedCount, ...location.state?.employeeDashboardData?.metrics }
  const windowName = employee.windowName || employee.department || 'شباك رقم ١'

  const callNext = () => {
    if (isPaused || !queue.length) return
    setCurrentTransaction({ ...queue[0], status: 'قيد الاستدعاء', time: new Intl.DateTimeFormat('ar-EG', { hour: '2-digit', minute: '2-digit' }).format(new Date()) })
    setQueue((items) => items.slice(1))
  }

  const finishTransaction = () => {
    if (!currentTransaction) return
    setCompletedCount((count) => count + 1)
    setFinishedTransaction(currentTransaction)
    setCurrentTransaction(null)
  }

  const callNextAndCloseFinishModal = () => {
    callNext()
    setFinishedTransaction(null)
  }

  const confirmTransfer = (event) => {
    event.preventDefault()
    if (!currentTransaction) return
    const destination = transferWindows.find((item) => item.department === transferDepartment)
    setTransferredTransaction({
      transaction: currentTransaction,
      department: transferDepartment,
      window: destination?.window || transferWindow,
      reason: transferReason,
      note: transferNote,
      queue: destination?.queue || transferWindows[0].queue,
      preservePriority,
    })
    setTransferModalOpen(false)
    setCurrentTransaction(null)
    setTransferNote('')
  }

  const callNextAndCloseTransferModal = () => {
    callNext()
    setTransferredTransaction(null)
  }

  return <div className="employee-home" dir="rtl">
    <Navbar variant="employee" userName={employee.name} />
    <main className="employee-home__main" id="employee-home-top">
      <EmployeeHomeNavigation />

      <section className="employee-welcome">
        <span className="employee-welcome__icon"><i className="bi bi-display" /><i /></span>
        <div className="employee-welcome__copy"><h1>أهلاً بك، {employee.name}</h1><p><strong>{windowName}</strong><span>•</span>{employee.jobTitle || 'شؤون الطلاب'}<span>•</span>{employee.department || 'كلية التربية النوعية • جامعة المنصورة'}</p></div>
        <span className={`employee-window-status${isPaused ? ' is-paused' : ''}`}><i /> {isPaused ? 'الشباك متوقف مؤقتًا' : 'شباك نشط ومتاح'}</span>
        <button className="employee-window-toggle" type="button" onClick={() => setIsPaused((paused) => !paused)}><i className={`bi ${isPaused ? 'bi-play-circle' : 'bi-pause-circle'}`} /> {isPaused ? 'استئناف الشباك' : 'إيقاف مؤقت للشباك'}</button>
      </section>

      <section className="employee-metrics" id="employee-performance" aria-label="إحصائيات الشباك">
        <article className="employee-metric"><span className="employee-metric__icon"><i className="bi bi-people" /></span><div><small>عدد المنتظرين في الطابور</small><strong>{dashboard.waiting}<em>طالب</em></strong><b><i className="bi bi-graph-up-arrow" /> +3 طلاب خلال آخر 15 دقيقة</b></div></article>
        <article className="employee-metric"><span className="employee-metric__icon"><i className="bi bi-clock" /></span><div><small>متوسط وقت الانتظار</small><strong className="employee-metric__time">{dashboard.averageMinutes}<em>دقائق</em></strong><b className="is-good"><i className="bi bi-lightning-charge-fill" /> أسرع بـ 12% من المعدل القياسي</b></div></article>
        <article className="employee-metric"><span className="employee-metric__icon employee-metric__icon--progress"><i className="bi bi-check2" /></span><div><small>إنجازات اليوم العملية</small><strong>{dashboard.completed}<em>معاملة منجزة</em></strong><b><i className="bi bi-circle-fill" /> حققت 78% من المستهدف اليومي (35)</b></div><span className="employee-metric__ring">78%</span></article>
      </section>

      <div className="employee-dashboard-grid">
        <section className="employee-queue-card" id="employee-queue">
          <header className="employee-section-heading"><div><i className="bi bi-list-ol" /><h2>قائمة الدور المباشر</h2></div><span>{queue.length} بانتظار النداء</span></header>
          <div className="employee-queue-list">{queue.length ? queue.map((item, index) => <article className={`employee-queue-item${index === 0 ? ' is-next' : ''}`} key={item.number}><span className="employee-queue-item__number">{item.number}</span><div><strong>{item.service}</strong><small>{item.name}</small><small>{item.department}</small></div><span className="employee-queue-item__wait"><i className="bi bi-clock" /> {item.wait}</span></article>) : <p className="employee-queue-empty">لا يوجد طلاب في قائمة الانتظار حاليًا.</p>}</div>
          <footer className="employee-queue-footer"><span><i className="bi bi-clock" /> الوقت المتوقع للتذكرة التالية: ~ 2 دقيقة</span><button type="button" onClick={() => navigate('/employee/queue')}>عرض كل الدور <i className="bi bi-arrow-left" /></button></footer>
        </section>

        <section className="employee-current-card" id="employee-current-transaction">
          <header className="employee-section-heading"><div><i className="bi bi-person-vcard" /><h2>المعاملة الحالية قيد الخدمة</h2></div><span className={`employee-current-status${isPaused ? ' is-paused' : ''}`}><i />{currentTransaction ? currentTransaction.status : 'لا توجد معاملة حالية'}</span></header>
          {currentTransaction ? <>
            <div className="employee-current-meta"><span><i className="bi bi-clock" /> {currentTransaction.time}</span><span className="employee-current-meta__tag"><i /> شباك نشط</span></div>
            <div className="employee-current-ticket"><div className="employee-current-ticket__number"><small>رقم التذكرة المستدعاة</small><strong>{currentTransaction.number}</strong><small>{currentTransaction.service}</small></div><div className="employee-current-ticket__student"><span>طالب جامعي</span><strong>{currentTransaction.name}</strong><small>الرقم القومي: {currentTransaction.studentId}</small><small>القسم: {currentTransaction.department}</small></div></div>
          </> : <div className="employee-current-empty"><i className="bi bi-check2-circle" /><strong>تم إنهاء المعاملة</strong><span>استدعِ الطالب التالي لبدء معاملة جديدة.</span></div>}
          <div className="employee-current-actions"><button type="button" className="employee-current-actions__next" onClick={callNext} disabled={isPaused || !queue.length}><i className="bi bi-megaphone" /> نداء الطالب التالي{queue[0] ? ` (${queue[0].number})` : ''}</button><button type="button" className="employee-current-actions__finish" onClick={finishTransaction} disabled={!currentTransaction}><i className="bi bi-check2-circle" /> إنهاء المعاملة</button><button type="button" className="employee-current-actions__transfer" onClick={() => setTransferModalOpen(true)} disabled={!currentTransaction}><i className="bi bi-arrow-left-right" /> تحويل لشباك آخر</button></div>
        </section>
      </div>
    </main>
    {finishedTransaction && <div className="employee-finish-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setFinishedTransaction(null) }}>
      <section className="employee-finish-modal" role="dialog" aria-modal="true" aria-labelledby="employee-finish-title">
        <button className="employee-finish-modal__close" type="button" onClick={() => setFinishedTransaction(null)} aria-label="إغلاق">×</button>
        <span className="employee-finish-modal__icon"><i className="bi bi-check-lg" /><i className="bi bi-gear-fill" /></span>
        <h2 id="employee-finish-title">تم إنهاء المعاملة بنجاح</h2>
        <p>تم تسجيل الإجراء واستكمال المعاملة بنجاح، وتم إخلاء الشباك لاستدعاء الطالب التالي.</p>
        <div className="employee-finish-modal__details">
          <div className="employee-finish-modal__row"><strong>{finishedTransaction.number}</strong><span>رقم التذكرة:</span><b>منجزة بالكامل <i /></b></div>
          <div className="employee-finish-modal__row"><strong>{finishedTransaction.name}</strong><span>اسم الطالب:</span></div>
          <div className="employee-finish-modal__row employee-finish-modal__row--service"><strong>{finishedTransaction.service}</strong><span>الخدمة المقدمة:</span></div>
          <div className="employee-finish-modal__row"><strong>٤ دقائق و١٥ ثانية</strong><span><i className="bi bi-clock" /> مدة المعاملة السابقة:</span></div>
        </div>
        <div className="employee-finish-modal__actions">
          <button type="button" className="employee-finish-modal__return" onClick={() => setFinishedTransaction(null)}>العودة للوحة التحكم</button>
          <button type="button" className="employee-finish-modal__next" onClick={callNextAndCloseFinishModal} disabled={isPaused || !queue.length}><i className="bi bi-megaphone-fill" /> نداء التذكرة التالية{queue[0] ? ` (${queue[0].number})` : ''}</button>
        </div>
      </section>
    </div>}
    {transferModalOpen && currentTransaction && <div className="employee-transfer-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setTransferModalOpen(false) }}>
      <form className="employee-transfer-modal" onSubmit={confirmTransfer}>
        <button className="employee-transfer-modal__close" type="button" onClick={() => setTransferModalOpen(false)} aria-label="إغلاق">×</button>
        <span className="employee-transfer-modal__icon"><i className="bi bi-box-arrow-in-right" /><i className="bi bi-arrow-left-right" /></span>
        <h2>تحويل التذكرة لشباك أو قسم آخر</h2>
        <p>يمكنك إعادة توجيه المعاملة مباشرة مع الاحتفاظ بأولوية الدور للطالب دون إلغاء التذكرة أو حجز جديد.</p>
        <div className="employee-transfer-modal__ticket">
          <div><span>رقم التذكرة:</span><strong>{currentTransaction.number}</strong><b>{currentTransaction.name}</b></div>
          <div><span>الخدمة الحالية:</span><strong>{currentTransaction.service}</strong></div>
        </div>
        <label className="employee-transfer-field"><span><i className="bi bi-building" /> القسم أو الإدارة المحول إليها</span>
          <select value={transferDepartment} onChange={(event) => { setTransferDepartment(event.target.value); const next = transferWindows.find((item) => item.department === event.target.value); if (next) setTransferWindow(next.window) }}>
            {transferWindows.map((item) => <option key={item.department} value={item.department}>{item.department}</option>)}
          </select>
        </label>
        <label className="employee-transfer-field"><span><i className="bi bi-display" /> اختيار الشباك المحدد</span>
          <select value={transferWindow} onChange={(event) => setTransferWindow(event.target.value)}>
            {transferWindows.filter((item) => item.department === transferDepartment).map((item) => <option key={item.window} value={item.window}>{item.window} • {item.queue}</option>)}
          </select>
          <small><i className="bi bi-check-circle-fill" /> متاح الآن • {transferWindows.find((item) => item.window === transferWindow)?.queue}</small>
        </label>
        <label className="employee-transfer-field"><span><i className="bi bi-question-circle" /> سبب التحويل</span>
          <select value={transferReason} onChange={(event) => setTransferReason(event.target.value)}>
            <option>استكمال سداد رسوم دراسية / استخراج إيصال</option>
            <option>المعاملة تتطلب مراجعة قسم آخر</option>
            <option>تحويل الطلب للإدارة المختصة</option>
          </select>
        </label>
        <label className="employee-transfer-field"><span><i className="bi bi-card-text" /> ملاحظة للموظف المستلم (اختياري)</span>
          <input value={transferNote} onChange={(event) => setTransferNote(event.target.value)} placeholder="اكتب ملاحظة أو توجيه للموظف المستلم..." />
        </label>
        <label className="employee-transfer-priority">
          <input type="checkbox" checked={preservePriority} onChange={(event) => setPreservePriority(event.target.checked)} />
          <i className="bi bi-star" />
          <span><strong>الحفاظ على أولوية الطالب المتقدمة</strong><small>إدراج التذكرة في موقعها المناسب داخل قائمة الشباك الجديدة</small></span>
        </label>
        <div className="employee-transfer-modal__actions">
          <button type="button" className="employee-transfer-modal__cancel" onClick={() => setTransferModalOpen(false)}>إلغاء والعودة للوحة التحكم</button>
          <button type="submit" className="employee-transfer-modal__confirm"><i className="bi bi-arrow-left-right" /> تأكيد تحويل التذكرة</button>
        </div>
      </form>
    </div>}
    {transferredTransaction && <div className="employee-transfer-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setTransferredTransaction(null) }}>
      <section className="employee-transfer-success" role="dialog" aria-modal="true" aria-labelledby="employee-transfer-success-title">
        <button className="employee-transfer-modal__close" type="button" onClick={() => setTransferredTransaction(null)} aria-label="إغلاق">×</button>
        <span className="employee-transfer-success__icon"><i className="bi bi-check-lg" /><i className="bi bi-bell-fill" /></span>
        <h2 id="employee-transfer-success-title">تم تحويل التذكرة بنجاح</h2>
        <p>تم إعادة توجيه التذكرة إلى الشباك الجديد مع الحفاظ على أولوية الطالب في قائمة الدور.</p>
        <div className="employee-transfer-success__details">
          <div><span>رقم التذكرة:</span><strong>{transferredTransaction.transaction.number}</strong><b>محولة بأولوية</b></div>
          <div><span>اسم الطالب:</span><strong>{transferredTransaction.transaction.name}</strong></div>
          <div><span>تم التحويل إلى:</span><strong>{transferredTransaction.department} — {transferredTransaction.window}</strong></div>
          <div className="employee-transfer-success__queue"><i className="bi bi-hourglass-split" /><span>{transferredTransaction.queue}</span></div>
        </div>
        <div className="employee-transfer-modal__actions">
          <button type="button" className="employee-transfer-modal__cancel" onClick={() => navigate('/employee/queue')}>العودة للطابور</button>
          <button type="button" className="employee-transfer-modal__confirm" onClick={callNextAndCloseTransferModal} disabled={isPaused || !queue.length}><i className="bi bi-megaphone-fill" /> نداء التذكرة التالية{queue[0] ? ` (${queue[0].number})` : ''}</button>
        </div>
      </section>
    </div>}
  </div>
}
