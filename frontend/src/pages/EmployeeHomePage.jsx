import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import EmployeeHomeNavigation from '../components/layout/EmployeeHomeNavigation.jsx'
import TransferFlow from '../components/layout/TransferFlow.jsx'
import useCounterDesk from '../useCounterDesk.js'
import './EmployeeHomePage.css'

const employeeProfileKey = 'scq.employee.profile'
const ar = (n) => Number(n ?? 0).toLocaleString('ar-EG')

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
  const desk = useCounterDesk()
  const { queue, stats } = desk
  const currentTransaction = desk.current
  const finishedTransaction = desk.finished
  const setFinishedTransaction = desk.setFinished
  const isPaused = desk.paused
  const [transferTicket, setTransferTicket] = useState(null)
  const dashboard = {
    waiting: stats.waiting_now ?? queue.length,
    joined: stats.joined_last_15m ?? 0,
    averageMinutes: stats.avg_wait_minutes != null ? ar(Math.round(stats.avg_wait_minutes * 10) / 10) : '—',
    completed: stats.done_today ?? 0,
    target: stats.daily_target ?? 0,
    percent: stats.target_percent ?? 0,
    waitVs: stats.wait_vs_target_percent,
  }
  const windowName = desk.counter?.name || employee.windowName || 'الشباك'
  const callNext = () => desk.callNext()
  const finishTransaction = () => desk.finish()
  const callNextAndCloseFinishModal = () => { desk.callNext(); setFinishedTransaction(null) }

  return <div className="employee-home" dir="rtl">
    <Navbar variant="employee" userName={employee.name} />
    <main className="employee-home__main" id="employee-home-top">
      {desk.notice && <div role="status" style={{ position: 'fixed', top: 16, insetInline: 0, margin: '0 auto', width: 'fit-content', zIndex: 50, padding: '10px 18px', borderRadius: 10, color: '#fff', background: desk.notice.tone === 'danger' ? '#c0392b' : '#1e8e5a' }}>{desk.notice.message}</div>}
      <EmployeeHomeNavigation />

      <section className="employee-welcome">
        <span className="employee-welcome__icon"><i className="bi bi-display" /><i /></span>
        <div className="employee-welcome__copy"><h1>أهلاً بك، {employee.name}</h1><p><strong>{windowName}</strong><span>•</span>{employee.jobTitle || 'شؤون الطلاب'}<span>•</span>{employee.department || 'كلية التربية النوعية • جامعة المنصورة'}</p></div>
        <span className={`employee-window-status${isPaused ? ' is-paused' : ''}`}><i /> {isPaused ? 'الشباك متوقف مؤقتًا' : 'شباك نشط ومتاح'}</span>
        <button className="employee-window-toggle" type="button" onClick={() => desk.togglePause()}><i className={`bi ${isPaused ? 'bi-play-circle' : 'bi-pause-circle'}`} /> {isPaused ? 'استئناف الشباك' : 'إيقاف مؤقت للشباك'}</button>
      </section>

      <section className="employee-metrics" id="employee-performance" aria-label="إحصائيات الشباك">
        <article className="employee-metric"><span className="employee-metric__icon"><i className="bi bi-people" /></span><div><small>عدد المنتظرين في الطابور</small><strong>{ar(dashboard.waiting)}<em>طالب</em></strong><b><i className="bi bi-graph-up-arrow" /> +{ar(dashboard.joined)} طلاب خلال آخر 15 دقيقة</b></div></article>
        <article className="employee-metric"><span className="employee-metric__icon"><i className="bi bi-clock" /></span><div><small>متوسط وقت الانتظار</small><strong className="employee-metric__time">{dashboard.averageMinutes}<em>دقائق</em></strong><b className={dashboard.waitVs != null && dashboard.waitVs <= 100 ? 'is-good' : ''}><i className="bi bi-lightning-charge-fill" /> {dashboard.waitVs != null ? `${ar(dashboard.waitVs)}% من المستهدف` : 'لا بيانات بعد'}</b></div></article>
        <article className="employee-metric"><span className="employee-metric__icon employee-metric__icon--progress"><i className="bi bi-check2" /></span><div><small>إنجازات اليوم العملية</small><strong>{ar(dashboard.completed)}<em>معاملة منجزة</em></strong><b><i className="bi bi-circle-fill" /> حققت {ar(dashboard.percent)}% من المستهدف اليومي ({ar(dashboard.target)})</b></div><span className="employee-metric__ring" style={{ '--p': `${Math.min(100, Number(dashboard.percent) || 0)}%` }}>{ar(dashboard.percent)}%</span></article>
      </section>

      <div className="employee-dashboard-grid">
        <section className="employee-queue-card" id="employee-queue">
          <header className="employee-section-heading"><div><i className="bi bi-list-ol" /><h2>قائمة الدور المباشر</h2></div><span>{queue.length} بانتظار النداء</span></header>
          <div className="employee-queue-list">{queue.length ? queue.map((item, index) => <article className={`employee-queue-item${index === 0 ? ' is-next' : ''}`} key={item.id}><span className="employee-queue-item__number">{item.number}</span><div><strong>{item.service}</strong><small>{item.name}</small><small>{item.department}</small></div><span className="employee-queue-item__wait"><i className="bi bi-clock" /> {item.wait}</span></article>) : <p className="employee-queue-empty">لا يوجد طلاب في قائمة الانتظار حاليًا.</p>}</div>
          <footer className="employee-queue-footer"><span><i className="bi bi-clock" /> الوقت المتوقع للتذكرة التالية: ~ {queue[0]?.wait || '—'}</span><button type="button" onClick={() => navigate('/employee/queue')}>عرض كل الدور <i className="bi bi-arrow-left" /></button></footer>
        </section>

        <section className="employee-current-card" id="employee-current-transaction">
          <header className="employee-section-heading"><div><i className="bi bi-person-vcard" /><h2>المعاملة الحالية قيد الخدمة</h2></div><span className={`employee-current-status${isPaused ? ' is-paused' : ''}`}><i />{currentTransaction ? (currentTransaction.serving ? 'قيد الخدمة' : 'قيد الاستدعاء') : 'لا توجد معاملة حالية'}</span></header>
          {currentTransaction ? <>
            <div className="employee-current-meta"><span><i className="bi bi-clock" /> {currentTransaction.time}</span><span className="employee-current-meta__tag"><i /> شباك نشط</span></div>
            <div className="employee-current-ticket"><div className="employee-current-ticket__number"><small>رقم التذكرة المستدعاة</small><strong>{currentTransaction.number}</strong><small>{currentTransaction.service}</small></div><div className="employee-current-ticket__student"><span>طالب جامعي</span><strong>{currentTransaction.name}</strong><small>الرقم القومي: {currentTransaction.studentId}</small><small>القسم: {currentTransaction.department}</small></div></div>
          </> : <div className="employee-current-empty"><i className="bi bi-check2-circle" /><strong>تم إنهاء المعاملة</strong><span>استدعِ الطالب التالي لبدء معاملة جديدة.</span></div>}
          <div className="employee-current-actions"><button type="button" className="employee-current-actions__next" onClick={callNext} disabled={isPaused || !queue.length}><i className="bi bi-megaphone" /> نداء الطالب التالي{queue[0] ? ` (${queue[0].number})` : ''}</button><button type="button" className="employee-current-actions__finish" onClick={finishTransaction} disabled={!currentTransaction}><i className="bi bi-check2-circle" /> إنهاء المعاملة</button><button type="button" className="employee-current-actions__transfer" onClick={() => setTransferTicket(currentTransaction)} disabled={!currentTransaction}><i className="bi bi-arrow-left-right" /> تحويل لشباك آخر</button></div>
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
          <div className="employee-finish-modal__row"><strong>{stats.avg_service_minutes != null ? `${ar(Math.round(stats.avg_service_minutes * 10) / 10)} دقائق (متوسط اليوم)` : '—'}</strong><span><i className="bi bi-clock" /> مدة الخدمة:</span></div>
        </div>
        <div className="employee-finish-modal__actions">
          <button type="button" className="employee-finish-modal__return" onClick={() => setFinishedTransaction(null)}>العودة للوحة التحكم</button>
          <button type="button" className="employee-finish-modal__next" onClick={callNextAndCloseFinishModal} disabled={isPaused || !queue.length}><i className="bi bi-megaphone-fill" /> نداء التذكرة التالية{queue[0] ? ` (${queue[0].number})` : ''}</button>
        </div>
      </section>
    </div>}
    <TransferFlow ticket={transferTicket} onClose={() => setTransferTicket(null)} onSubmit={(t, target) => desk.transfer(t, target)} />
  </div>
}
