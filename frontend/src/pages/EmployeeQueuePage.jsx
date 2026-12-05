import { useEffect, useMemo, useState } from 'react'
import Navbar from '../components/layout/Navbar.jsx'
import EmployeeHomeNavigation from '../components/layout/EmployeeHomeNavigation.jsx'
import TransferFlow from '../components/layout/TransferFlow.jsx'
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
  const [activeFilter, setActiveFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [openActionMenu, setOpenActionMenu] = useState(null)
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
          <button className="employee-queue-page__pause" type="button" onClick={togglePause} disabled={!counter}><i className={`bi ${isPaused ? 'bi-play-circle' : 'bi-pause-circle'}`} /> {isPaused ? 'استئناف الشباك' : 'إيقاف مؤقت للشباك'}</button>
        </div>
      </section>

      <section className="employee-queue-current">
        <header><strong><i className="bi bi-megaphone-fill" /> {isPaused ? 'الشباك متوقف مؤقتًا' : 'تم استدعاء الطالب الآن على هذا الشباك'}</strong><span>وقت الانتظار المتبقي: <b>04:16</b> <i className="bi bi-clock" /></span></header>
        <div className="employee-queue-current__body">
          <div className="employee-queue-current__student"><span className="employee-queue-current__student-tag">طالبة جامعية</span><h2>{currentTicket.name}</h2><p>{currentTicket.department} — برنامج إعداد معلم الحاسب</p><div><span><i className="bi bi-person-vcard" /> الرقم القومي: 30104151201948</span><span><i className="bi bi-card-checklist" /> استخراج شهادة قيد معتمدة</span><span><i className="bi bi-folder-check" /> مستندات مكتملة (٤ من ٤)</span></div></div>
          <div className="employee-queue-current__ticket"><small>رقم التذكرة الحالية</small><strong>{currentTicket.number}</strong><span><i className="bi bi-clock-history" /> قيد الخدمة الآن</span></div>
        </div>
        <div className="employee-queue-current__actions"><button type="button" className="is-primary" onClick={finishCurrent}><i className="bi bi-check-circle-fill" /> إنهاء المعاملة وإخلاء الشباك</button><button type="button" onClick={() => showNotice(`تمت إعادة استدعاء الطالب ${currentTicket.number}`)}><i className="bi bi-bell-fill" /> إعادة استدعاء الطالب</button><button type="button" onClick={() => openTransferDialog(currentTicket)}><i className="bi bi-arrow-left-right" /> تحويل لطابور آخر</button><button type="button" className="is-danger" onClick={() => showNotice('تم تسجيل عدم الحضور وتخطي التذكرة', 'danger')}><i className="bi bi-person-x-fill" /> تسجيل عدم حضور / تخطي</button></div>
      </section>

      <section className="employee-queue-tools" aria-label="بحث وتصفية التذاكر">
        <label className="employee-queue-search"><i className="bi bi-search" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث برقم التذكرة أو اسم الطالب أو نوع الخدمة..." /></label>
        <div className="employee-queue-summary"><span>إنجاز اليوم <b>{stats.done_today ?? 0}</b></span><span>المنتظرون <b>{stats.waiting_now ?? waitingQueue.length}</b></span><span>نسبة الإنجاز <b>{stats.daily_target ? Math.round(((stats.done_today || 0) / stats.daily_target) * 100) : 0}٪</b></span></div>
        <div className="employee-queue-filters">{filters.map(([key, label]) => <button key={key} type="button" className={activeFilter === key ? 'is-active' : ''} onClick={() => setActiveFilter(key)}>{key === 'all' && <i className="bi bi-grid-fill" />}{key === 'priority' && <i className="bi bi-star-fill" />}{key === 'waiting' && <i className="bi bi-hourglass-split" />}{key === 'called' && <i className="bi bi-megaphone-fill" />}{key === 'cancelled' && <i className="bi bi-x-circle-fill" />}{label}</button>)}</div>
      </section>

      <section className="employee-queue-table" aria-label="قائمة التذاكر">
        <div className="employee-queue-table__head"><span>التذكرة</span><span>بيانات الطالب</span><span>نوع المعاملة</span><span>وقت التسجيل</span><span>حالة الدور</span><span>الإجراء السريع</span></div>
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
        <article className="is-average"><span><i className="bi bi-speedometer2" /></span><small>متوسط مدة خدمة الطالب</small><strong>4.5<em>دقيقة / معاملة</em></strong><b><i className="bi bi-lightning-charge-fill" /> أسرع من المعدل المعتاد بـ 12٪</b></article>
        <article className="is-completed"><span><i className="bi bi-check-circle" /></span><small>المعاملات المنجزة اليوم بشباك 1</small><strong>28<em>معاملة</em></strong><b>من إجمالي 40 مستفيد</b><div className="employee-queue-metric-progress"><span /></div></article>
        <article className="is-rate"><span><i className="bi bi-pie-chart" /></span><small>نسبة الحضور عند النداء</small><strong>92٪</strong><b><i className="bi bi-graph-down-arrow" /> معدل تخطي منخفض (ممتاز)</b></article>
      </section>
      {notice && <div className={`employee-queue-toast${notice.tone === 'danger' ? ' is-danger' : ''}`} role="status"><i className={`bi ${notice.tone === 'danger' ? 'bi-exclamation-circle-fill' : 'bi-check-circle-fill'}`} />{notice.message}</div>}
    </main>
    <TransferFlow ticket={transferTicket} onClose={() => setTransferTicket(null)} onSubmit={(t, target) => desk.transfer(t, target)} />
  </div>
}
