import { useEffect, useMemo, useRef, useState } from 'react'
import Navbar from '../components/layout/Navbar.jsx'
import { absentTicket, callNext as apiCallNext, callTicket, counterQueue, finishTicket, listCounters, myCounter, openCounter, pauseCounter, recallTicket, resumeCounter, serveTicket, todayStats, request } from '../api.js'
import EmployeeHomeNavigation from '../components/layout/EmployeeHomeNavigation.jsx'
import 'bootstrap-icons/font/bootstrap-icons.css'
import './EmployeeHomePage.css'
import './EmployeeQueuePage.css'

const employeeProfileKey = 'scq.employee.profile'

function loadEmployee() {
  try { return JSON.parse(window.localStorage.getItem(employeeProfileKey) || '{}') } catch { return {} }
}

const filters = [['all', 'الكل'], ['priority', 'أولوية عالية'], ['waiting', 'في الانتظار'], ['called', 'تم النداء']]

function rowStatus(item) {
  if (item.status === 'cancelled') return <span className="employee-queue-table__status is-cancelled"><i /> ملغي</span>
  if (item.status === 'called') return <span className="employee-queue-table__status is-called"><i /> تم النداء</span>
  return item.priority ? <span className="employee-queue-table__status is-priority"><i /> أولوية عالية</span> : <span className="employee-queue-table__status is-waiting"><i /> في الانتظار</span>
}

export default function EmployeeQueuePage() {
  const employee = useMemo(loadEmployee, [])
  const [queue, setQueue] = useState([])
  const [currentTicket, setCurrentTicket] = useState({ number: '—', name: 'لا توجد تذكرة حالية', department: '', service: '' })
  const [counter, setCounter] = useState(null)
  const [stats, setStats] = useState({})
  const [isPaused, setIsPaused] = useState(false)
  const [activeFilter, setActiveFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState('')
  const [noticeTone, setNoticeTone] = useState('success')
  const noticeTimer = useRef(null)
  const toRow = (t) => ({
    id: t.id, number: t.number, name: t.student_name, qrToken: t.qr_token,
    department: `الفرقة ${t.academic_year}${t.division ? ` • ${t.division}` : ''}`, service: t.service_name,
    time: new Intl.DateTimeFormat('ar-EG', { hour: '2-digit', minute: '2-digit' }).format(new Date(t.created_at)),
    status: t.status === 'waiting' ? 'waiting' : 'called', serving: t.status === 'serving', priority: Boolean(t.priority),
  })
  const reload = async (c = counter) => {
    if (!c) return
    const rows = (await counterQueue(c.id, 'all')).map(toRow)
    const cur = rows.find((r) => r.status === 'called')
    setCurrentTicket(cur || { number: '—', name: 'لا توجد تذكرة حالية', department: '', service: '' })
    setQueue(rows.filter((r) => r.status === 'waiting'))
    todayStats(c.id).then(setStats).catch(() => {})
    setIsPaused(Boolean((await myCounter())?.is_paused))
  }
  useEffect(() => {
    let on = true, timer
    ;(async () => {
      try {
        let c = await myCounter()
        if (!c) {   // لا شباك مفتوح: نفتح أول شباك فاضي في قسم الموظف
          const free = (await listCounters()).find((x) => !x.is_open)
          if (!free) { showNotice('كل شبابيك القسم مشغولة بموظفين آخرين', 'danger'); return }
          c = await openCounter(free.id)
        }
        if (!on) return
        setCounter(c); await reload(c)
        timer = setInterval(() => reload(c).catch(() => {}), 5000)
      } catch (e) { showNotice(e.message, 'danger') }
    })()
    return () => { on = false; clearInterval(timer) }
  }, [])
  const act = async (fn, okMsg) => { try { await fn(); if (okMsg) showNotice(okMsg); await reload() } catch (e) { showNotice(e.message, 'danger') } }
  const [openActionMenu, setOpenActionMenu] = useState(null)
  const [transferTicket, setTransferTicket] = useState(null)
  const [transferModalOpen, setTransferModalOpen] = useState(false)
  const [transferredTransaction, setTransferredTransaction] = useState(null)
  const [transferDepartment, setTransferDepartment] = useState('الخزينة والمعاملات المالية')
  const [transferWindow, setTransferWindow] = useState('شباك ٢ (سداد رسوم معتمدة)')
  const [transferReason, setTransferReason] = useState('استكمال سداد رسوم دراسية / استخراج إيصال')
  const [transferNote, setTransferNote] = useState('')
  const [preservePriority, setPreservePriority] = useState(true)
  const [menuOpensUp, setMenuOpensUp] = useState(false)
  const showNotice = (message, tone = 'success') => {
    setNotice(message)
    setNoticeTone(tone)
    window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(''), 5000)
  }

  useEffect(() => () => window.clearTimeout(noticeTimer.current), [])

  const waitingQueue = queue.filter((item) => item.status === 'waiting')
  const filteredQueue = queue.filter((item) => {
    const matchesSearch = `${item.number} ${item.name} ${item.service} ${item.department}`.toLowerCase().includes(search.trim().toLowerCase())
    const matchesFilter = activeFilter === 'all'
      || (activeFilter === 'priority' && item.priority && item.status === 'waiting')
      || item.status === activeFilter
    return matchesSearch && matchesFilter
  })

  useEffect(() => {
    if (!openActionMenu) return undefined
    const dismissMenu = (event) => {
      if (!event.target.closest?.('.employee-queue-table__actions')) setOpenActionMenu(null)
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setOpenActionMenu(null)
    }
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

  const transferWindows = [
    { department: 'الخزينة والمعاملات المالية', window: 'شباك ٢ (سداد رسوم معتمدة)', queue: '٢ طالب في الانتظار، طالب واحد قبلك' },
    { department: 'شؤون الطلاب', window: 'شباك ٣ (شؤون الطلاب)', queue: '٣ طلاب في الانتظار، طالبان قبلك' },
    { department: 'التسجيل والإرشاد', window: 'شباك ١ (التسجيل والإرشاد)', queue: 'طالبان في الانتظار، طالب واحد قبلك' },
  ]

  const openTransferDialog = (ticket) => {
    setTransferTicket(ticket)
    setTransferDepartment(transferWindows[0].department)
    setTransferWindow(transferWindows[0].window)
    setTransferReason('استكمال سداد رسوم دراسية / استخراج إيصال')
    setTransferNote('')
    setPreservePriority(Boolean(ticket.priority))
    setOpenActionMenu(null)
    setTransferModalOpen(true)
  }

  const confirmTransfer = (event) => {
    event.preventDefault()
    if (!transferTicket) return
    const destination = transferWindows.find((item) => item.department === transferDepartment)
    setTransferredTransaction({
      transaction: transferTicket,
      department: transferDepartment,
      window: destination?.window || transferWindow,
      reason: transferReason,
      note: transferNote,
      queue: destination?.queue || transferWindows[0].queue,
      preservePriority,
    })
    setQueue((items) => items.filter((item) => item.number !== transferTicket.number))
    setTransferModalOpen(false)
    setTransferNote('')
  }

  const callNext = (ticket) => {
    if (isPaused || !counter) return
    act(() => (ticket?.id ? callTicket(counter.id, ticket.id) : apiCallNext(counter.id)), 'تم نداء التذكرة التالية')
  }
  const finishCurrent = () => act(async () => {
    if (!currentTicket.id) throw new Error('لا توجد تذكرة حالية')
    if (!currentTicket.serving) await serveTicket(currentTicket.id, currentTicket.qrToken)
    await finishTicket(currentTicket.id)
  }, 'تم إنهاء المعاملة وإخلاء الشباك')
  const togglePause = () => act(() => (isPaused ? resumeCounter(counter.id) : pauseCounter(counter.id)), isPaused ? 'تم استئناف الشباك' : 'تم إيقاف الشباك مؤقتًا')

  const rowActionOptions = (item) => {
    if (item.status === 'called') return [
      { key: 'recall', label: 'إعادة نداء', icon: 'bi-bell-fill' },
    ]
    return [
      { key: 'call', label: 'نداء الآن', icon: 'bi-megaphone-fill' },
      { key: 'skip', label: 'تسجيل غياب', icon: 'bi-skip-forward-fill' },
      ...(!item.priority ? [{ key: 'priority', label: 'تقديم أولوية', icon: 'bi-star-fill' }] : []),
    ]
  }

  const toggleActionMenu = (event, item) => {
    if (openActionMenu === item.number) {
      setOpenActionMenu(null)
      return
    }
    const trigger = event.currentTarget.getBoundingClientRect()
    const estimatedMenuHeight = rowActionOptions(item).length * 35 + 16
    const footerClearance = 54
    const roomBelow = window.innerHeight - trigger.bottom - footerClearance
    setMenuOpensUp(roomBelow < estimatedMenuHeight && trigger.top > estimatedMenuHeight)
    setOpenActionMenu(item.number)
  }

  const runRowAction = (action, item) => {
    setOpenActionMenu(null)
    if (action === 'call') callNext(item)
    else if (action === 'skip') act(() => absentTicket(item.id), `تم تسجيل غياب التذكرة ${item.number}`)
    else if (action === 'priority') act(() => request(`/tickets/${item.id}/priority`, { method: 'POST' }), `تم تقديم أولوية التذكرة ${item.number}`)
    else if (action === 'recall') act(() => recallTicket(item.id), `تمت إعادة نداء التذكرة ${item.number}`)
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
      {notice && <div className={`employee-queue-toast${noticeTone === 'danger' ? ' is-danger' : ''}`} role="status"><i className={`bi ${noticeTone === 'danger' ? 'bi-exclamation-circle-fill' : 'bi-check-circle-fill'}`} />{notice}</div>}
    </main>
    {transferModalOpen && transferTicket && <div className="employee-transfer-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setTransferModalOpen(false) }}>
      <form className="employee-transfer-modal" onSubmit={confirmTransfer}>
        <button className="employee-transfer-modal__close" type="button" onClick={() => setTransferModalOpen(false)} aria-label="إغلاق">×</button>
        <span className="employee-transfer-modal__icon"><i className="bi bi-box-arrow-in-right" /><i className="bi bi-arrow-left-right" /></span>
        <h2>تحويل التذكرة لشباك أو قسم آخر</h2>
        <p>يمكنك إعادة توجيه المعاملة مباشرة مع الاحتفاظ بأولوية الدور للطالب دون إلغاء التذكرة أو حجز جديد.</p>
        <div className="employee-transfer-modal__ticket">
          <div><span>رقم التذكرة:</span><strong>{transferTicket.number}</strong><b>{transferTicket.name}</b></div>
          <div><span>الخدمة الحالية:</span><strong>{transferTicket.service}</strong></div>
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
          <button type="button" className="employee-transfer-modal__cancel" onClick={() => setTransferModalOpen(false)}>إلغاء والعودة للطابور</button>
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
          <button type="button" className="employee-transfer-modal__cancel" onClick={() => setTransferredTransaction(null)}>العودة للطابور</button>
          <button type="button" className="employee-transfer-modal__confirm" onClick={() => { setTransferredTransaction(null); callNext() }} disabled={isPaused || !waitingQueue.length}><i className="bi bi-megaphone-fill" /> نداء التذكرة التالية{waitingQueue[0] ? ` (${waitingQueue[0].number})` : ''}</button>
        </div>
      </section>
    </div>}
  </div>
}
