import { useCallback, useEffect, useMemo, useState } from 'react'
import Navbar from '../components/layout/Navbar.jsx'
import EmployeeHomeNavigation from '../components/layout/EmployeeHomeNavigation.jsx'
import TransferFlow from '../components/layout/TransferFlow.jsx'
import QrScanner from '../components/QrScanner.jsx'
import useCounterDesk from '../useCounterDesk.js'
import 'bootstrap-icons/font/bootstrap-icons.css'
import './EmployeeHomePage.css'
import './EmployeeQueuePage.css'

const employeeProfileKey = 'scq.employee.profile'
function loadEmployee() {
  try { return JSON.parse(window.localStorage.getItem(employeeProfileKey) || '{}') } catch { return {} }
}

const filters = [['all', 'الكل'], ['priority', 'أولوية عالية'], ['waiting', 'في الانتظار'], ['called', 'تم النداء']]

function rowStatus(item) {
  if (item.status === 'called') return <span className="employee-queue-table__status is-called"><i /> تم النداء</span>
  return item.priority ? <span className="employee-queue-table__status is-priority"><i /> أولوية عالية</span> : <span className="employee-queue-table__status is-waiting"><i /> في الانتظار</span>
}

export default function EmployeeQueuePage() {
  const employee = useMemo(loadEmployee, [])
  const desk = useCounterDesk()
  const { counter, queue, stats, paused: isPaused, notice } = desk
  const currentTicket = desk.current || { number: '—', name: 'لا توجد تذكرة حالية', department: '', service: '' }
  const [tick, setTick] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setTick(Date.now()), 1000); return () => clearInterval(t) }, [])
  const clock = (() => {
    const c = desk.current
    if (!c) return ''
    const grace = c.graceDeadline && !c.serving ? new Date(c.graceDeadline).getTime() - tick : null
    const sec = Math.max(0, Math.round((grace ?? (tick - new Date(c.calledAt || tick).getTime())) / 1000))
    return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`
  })()
  const [activeFilter, setActiveFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [openActionMenu, setOpenActionMenu] = useState(null)
  const [scanning, setScanning] = useState(false)
  const closeScanner = useCallback(() => setScanning(false), [])
  const [transferTicket, setTransferTicket] = useState(null)
  const [menuOpensUp, setMenuOpensUp] = useState(false)
  const waitingQueue = queue
  const allRows = desk.current ? [desk.current, ...queue] : queue
  const filteredQueue = allRows.filter((item) => {
    const matchesSearch = `${item.number} ${item.name} ${item.service} ${item.department}`.toLowerCase().includes(search.trim().toLowerCase())
    const matchesFilter = activeFilter === 'all'
      || (activeFilter === 'priority' && (item.priority || item.transferred) && item.status === 'waiting')
      || item.status === activeFilter
    return matchesSearch && matchesFilter
  })
  const callNext = (item) => desk.callNext(item)
  const finishCurrent = () => desk.finish()
  const togglePause = () => desk.togglePause()

  useEffect(() => {
    if (!openActionMenu) return undefined
    const dismissMenu = (event) => { if (!event.target.closest?.('.employee-queue-table__actions')) setOpenActionMenu(null) }
    const handleKeyDown = (event) => { if (event.key === 'Escape') setOpenActionMenu(null) }
    const closeOnScroll = () => setOpenActionMenu(null)
    document.addEventListener('pointerdown', dismissMenu)
    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('scroll', closeOnScroll, true)
    return () => {
      document.removeEventListener('pointerdown', dismissMenu)
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('scroll', closeOnScroll, true)
    }
  }, [openActionMenu])

  const rowActionOptions = (item) => {
    if (item.status === 'called') return [
      { key: 'recall', label: 'إعادة نداء', icon: 'bi-bell-fill' },
      { key: 'transfer', label: 'تحويل للشباك', icon: 'bi-arrow-left-right' },
      { key: 'skip', label: 'تسجيل غياب', icon: 'bi-skip-forward-fill' },
    ]
    return [
      { key: 'call', label: 'نداء الآن', icon: 'bi-megaphone-fill' },
      ...(!item.priority ? [{ key: 'priority', label: 'تقديم أولوية', icon: 'bi-star-fill' }] : []),
    ]
  }

  const toggleActionMenu = (event, item) => {
    if (openActionMenu === item.number) { setOpenActionMenu(null); return }
    const trigger = event.currentTarget.getBoundingClientRect()
    const estimatedMenuHeight = rowActionOptions(item).length * 35 + 16
    const roomBelow = window.innerHeight - trigger.bottom - 54
    setMenuOpensUp(roomBelow < estimatedMenuHeight && trigger.top > estimatedMenuHeight)
    setOpenActionMenu(item.number)
  }

  const runRowAction = (action, item) => {
    setOpenActionMenu(null)
    if (action === 'call') callNext(item)
    else if (action === 'skip') desk.absent(item)
    else if (action === 'priority') desk.priority(item)
    else if (action === 'recall') desk.recall(item)
    else if (action === 'transfer') setTransferTicket(item)
  }

  return <div className="employee-queue-page" dir="rtl">
    <Navbar variant="employee" userName={employee.name || window.sessionStorage.getItem('scq.employee.name') || 'الموظف'} />
    <main className="employee-queue-page__main">
      <EmployeeHomeNavigation active="إدارة الطابور" />

      <section className="employee-queue-page__toolbar">
        <div><span className="employee-queue-page__toolbar-icon"><i className="bi bi-display" /></span><div><h1>إدارة الطابور المباشر — {counter?.name || 'شباكك'}</h1><small>{employee.department || 'شؤون الطلاب'} • متابعة حركة الطلاب لحظيًا</small></div></div>
        <div className="employee-queue-page__toolbar-actions">
          <button className="employee-queue-page__call" type="button" onClick={() => callNext()} disabled={isPaused || !waitingQueue.length}><i className="bi bi-megaphone-fill" /> نداء التذكرة التالية{waitingQueue[0] ? ` (${waitingQueue[0].number})` : ''}</button>
          <button className="employee-queue-page__scan" type="button" onClick={() => setScanning(true)} disabled={!counter}><i className="bi bi-qr-code-scan" /> مسح QR</button>
          <button className="employee-queue-page__pause" type="button" onClick={togglePause} disabled={!counter}><i className={`bi ${isPaused ? 'bi-play-circle' : 'bi-pause-circle'}`} /> {isPaused ? 'استئناف الشباك' : 'إيقاف مؤقت للشباك'}</button>
        </div>
      </section>

      <section className={`employee-queue-current${desk.current ? '' : ' is-empty'}`}>
        <header><strong><i className="bi bi-megaphone-fill" /> {isPaused ? 'الشباك متوقف مؤقتًا' : desk.current ? 'تم استدعاء الطالب الآن على هذا الشباك' : 'مفيش طالب على الشباك دلوقتي'}</strong>{desk.current && <span>{desk.current.graceDeadline && !desk.current.serving ? 'مهلة الحضور: ' : 'على الشباك منذ: '}<b>{clock}</b> <i className="bi bi-clock" /></span>}</header>
        {desk.current ? <>
          <div className="employee-queue-current__body">
            <div className="employee-queue-current__student"><span className="employee-queue-current__student-tag">{currentTicket.enrollment || 'طالب جامعي'}</span><h2>{currentTicket.name}</h2><p>{currentTicket.department}</p><div><span><i className="bi bi-person-vcard" /> الكود: {currentTicket.studentId || '—'}</span><span><i className="bi bi-card-checklist" /> {currentTicket.service}</span><span className={currentTicket.docsComplete ? '' : 'is-warn'}><i className="bi bi-folder-check" /> {currentTicket.docsCount ? (currentTicket.docsComplete ? `مستندات مكتملة (${currentTicket.docsCount})` : `مستندات ناقصة (${currentTicket.docsCount})`) : 'بدون مستندات'}</span>{currentTicket.callCount > 1 && <span><i className="bi bi-bell" /> اتنادى {currentTicket.callCount} مرات</span>}</div></div>
            <div className="employee-queue-current__ticket"><small>رقم التذكرة الحالية</small><strong>{currentTicket.number}</strong><span><i className="bi bi-clock-history" /> {currentTicket.serving ? 'قيد الخدمة الآن' : 'في انتظار حضور الطالب'}</span></div>
          </div>
          <div className="employee-queue-current__actions"><button type="button" className="is-primary" onClick={finishCurrent}><i className="bi bi-check-circle-fill" /> إنهاء المعاملة وإخلاء الشباك</button><button type="button" onClick={() => desk.recall(desk.current)}><i className="bi bi-bell-fill" /> إعادة استدعاء الطالب</button><button type="button" onClick={() => openTransferDialog(currentTicket)}><i className="bi bi-arrow-left-right" /> تحويل لطابور آخر</button><button type="button" className="is-danger" onClick={() => desk.absent(desk.current)}><i className="bi bi-person-x-fill" /> تسجيل عدم حضور / تخطي</button></div>
        </> : <div className="employee-queue-current__empty"><i className="bi bi-cup-hot" /><p>{waitingQueue.length ? `فيه ${waitingQueue.length} في الانتظار — دوس «نداء التذكرة التالية».` : 'الطابور فاضي. أول ما طالب يحجز هيظهر هنا.'}</p></div>}
      </section>

      <section className="employee-queue-tools" aria-label="بحث وتصفية التذاكر">
        <label className="employee-queue-search"><i className="bi bi-search" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث برقم التذكرة أو اسم الطالب أو نوع الخدمة..." /></label>
        <div className="employee-queue-summary"><span>إنجاز اليوم <b>{stats.done_today ?? 0}</b></span><span>المنتظرون <b>{stats.waiting_now ?? waitingQueue.length}</b></span><span>نسبة الإنجاز <b>{stats.daily_target ? Math.round(((stats.done_today || 0) / stats.daily_target) * 100) : 0}٪</b></span></div>
        <div className="employee-queue-filters">{filters.map(([key, label]) => <button key={key} type="button" className={activeFilter === key ? 'is-active' : ''} onClick={() => setActiveFilter(key)}>{key === 'all' && <i className="bi bi-grid-fill" />}{key === 'priority' && <i className="bi bi-star-fill" />}{key === 'waiting' && <i className="bi bi-hourglass-split" />}{key === 'called' && <i className="bi bi-megaphone-fill" />}{key === 'cancelled' && <i className="bi bi-x-circle-fill" />}{label}</button>)}</div>
      </section>

      <section className="employee-queue-table" aria-label="قائمة التذاكر">
        <div className="employee-queue-table__head"><span>التذكرة</span><span>بيانات الطالب</span><span>نوع المعاملة</span><span>الوقت والحالة</span><span aria-hidden="true" /></div>
        {filteredQueue.length ? filteredQueue.map((item) => (
          <article className={`employee-queue-table__row${item.status === 'cancelled' ? ' is-cancelled' : ''}${item.priority && item.status === 'waiting' ? ' is-priority' : ''}`} key={item.number}>
            <strong className="employee-queue-table__number">{item.number}</strong>
            <div className="employee-queue-table__student"><span className="employee-queue-table__avatar" aria-hidden="true">{item.name.trim().charAt(0)}</span><div className="employee-queue-table__student-copy"><strong>{item.name}</strong><small>{item.department}</small></div></div>
            <div className="employee-queue-table__service"><i className="bi bi-file-earmark-text" /><strong>{item.service}</strong><small>{item.priority ? 'خدمة ذات أولوية' : 'طلب خدمة جامعية'}</small></div>
            <div className="employee-queue-table__timing"><span className="employee-queue-table__time"><i className="bi bi-clock" /> {item.time}</span>{rowStatus(item)}</div>
            <div className={`employee-queue-table__actions${openActionMenu === item.number ? ' is-open' : ''}`}>
              <button type="button" className="employee-queue-table__menu-trigger" aria-label={`إجراءات التذكرة ${item.number}`} aria-haspopup="menu" aria-expanded={openActionMenu === item.number} onClick={(event) => toggleActionMenu(event, item)}><i className="bi bi-chevron-down" /></button>
              {openActionMenu === item.number && <div className={`employee-queue-table__menu${menuOpensUp ? ' opens-above' : ''}`} role="menu" aria-label={`إجراءات ${item.number}`}>
                {rowActionOptions(item).map((action) => <button type="button" role="menuitem" key={action.key} className={action.danger ? 'is-danger' : ''} onClick={() => runRowAction(action.key, item)}><i className={`bi ${action.icon}`} />{action.label}</button>)}
              </div>}
            </div>
          </article>
        )) : <p className="employee-queue-table__empty">لا توجد تذاكر مطابقة للبحث أو التصفية.</p>}
      </section>

      <section className="employee-queue-metrics">
        <article className="is-average"><span><i className="bi bi-speedometer2" /></span><small>متوسط مدة خدمة الطالب</small><strong>{stats.avg_service_minutes != null ? Number(stats.avg_service_minutes).toFixed(1) : '—'}<em>دقيقة / معاملة</em></strong><b><i className="bi bi-lightning-charge-fill" /> محسوبة من معاملات النهارده</b></article>
        <article className="is-completed"><span><i className="bi bi-check-circle" /></span><small>المعاملات المنجزة اليوم بـ{counter?.name || 'الشباك'}</small><strong>{stats.done_today ?? 0}<em>معاملة</em></strong><b>الهدف اليومي {stats.daily_target ?? counter?.daily_target ?? 40}</b><div className="employee-queue-metric-progress"><span style={{ width: `${Math.min(100, stats.target_percent ?? 0)}%` }} /></div></article>
        <article className="is-rate"><span><i className="bi bi-pie-chart" /></span><small>نسبة الحضور عند النداء</small><strong>{stats.attendance_percent != null ? `${stats.attendance_percent}٪` : '—'}</strong><b><i className="bi bi-person-x" /> حالات عدم حضور: {stats.no_shows ?? 0}</b></article>
      </section>
      {notice && <div className={`employee-queue-toast${notice.tone === 'danger' ? ' is-danger' : ''}`} role="status"><i className={`bi ${notice.tone === 'danger' ? 'bi-exclamation-circle-fill' : 'bi-check-circle-fill'}`} />{notice.message}</div>}
    </main>
    {scanning && <QrScanner desk={desk} onClose={closeScanner} />}
    <TransferFlow ticket={transferTicket} onClose={() => setTransferTicket(null)} onSubmit={(t, target) => desk.transfer(t, target)} />
  </div>
}
