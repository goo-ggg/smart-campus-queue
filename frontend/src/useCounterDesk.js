// منطق «شباك الموظف» المشترك بين الرئيسية وإدارة الطابور: كله من الخادم.
import { useCallback, useEffect, useRef, useState } from 'react'
import { absentTicket, callNext as apiCallNext, callTicket, counterQueue, finishTicket, listCounters, myCounter, openCounter, pauseCounter, recallTicket, request, resumeCounter, serveTicket, todayStats } from './api.js'

const ar = (n) => Number(n).toLocaleString('ar-EG')
const fmtTime = (iso) => new Intl.DateTimeFormat('ar-EG', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
export const toRow = (t) => ({
  id: t.id, number: t.number, name: t.student_name, studentId: t.student_code, qrToken: t.qr_token,
  department: `الفرقة ${ar(t.academic_year)}${t.division ? ` • ${t.division}` : ''}`, service: t.service_name,
  wait: `${ar(Math.max(1, Math.round(t.estimated_minutes ?? 0)))} دقائق`, time: fmtTime(t.created_at),
  status: t.status === 'waiting' ? 'waiting' : 'called', serving: t.status === 'serving', priority: Boolean(t.priority), transferred: Boolean(t.transferred),
  enrollment: t.enrollment_status || '', docsCount: t.docs_count ?? 0, docsComplete: t.docs_complete !== false, callCount: t.call_count ?? 0,
  calledAt: t.called_at, graceDeadline: t.grace_deadline,
})

export default function useCounterDesk() {
  const [counter, setCounter] = useState(null)
  const [queue, setQueue] = useState([])
  const [current, setCurrent] = useState(null)
  const [stats, setStats] = useState({})
  const [paused, setPaused] = useState(false)
  const [notice, setNoticeState] = useState(null)
  const [finished, setFinished] = useState(null)
  const timer = useRef(null)
  const counterRef = useRef(null)

  const showNotice = useCallback((message, tone = 'success') => {
    setNoticeState({ message, tone })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setNoticeState(null), 5000)
  }, [])

  const reload = useCallback(async (c = counterRef.current) => {
    if (!c) return
    const [rows, mine, st] = await Promise.all([counterQueue(c.id, 'all'), myCounter(), todayStats(c.id).catch(() => ({}))])
    const mapped = rows.map(toRow)
    setCurrent(mapped.find((r) => r.status === 'called') || null)
    setQueue(mapped.filter((r) => r.status === 'waiting'))
    setStats(st)
    setPaused(Boolean(mine?.is_paused))
  }, [])

  useEffect(() => {
    let on = true, poll
    ;(async () => {
      try {
        let c = await myCounter()
        if (!c) {   // لا شباك مفتوح: نفتح أول شباك فاضي في قسم الموظف
          const free = (await listCounters()).find((x) => !x.is_open)
          if (!free) { showNotice('كل شبابيك القسم مشغولة بموظفين آخرين', 'danger'); return }
          c = await openCounter(free.id)
        }
        if (!on) return
        counterRef.current = c; setCounter(c); await reload(c)
        poll = setInterval(() => reload(c).catch(() => {}), 5000)
      } catch (e) { showNotice(e.message, 'danger') }
    })()
    return () => { on = false; clearInterval(poll); window.clearTimeout(timer.current) }
  }, [reload, showNotice])

  const act = useCallback(async (fn, okMsg) => {
    try { const r = await fn(); if (okMsg) showNotice(okMsg); await reload(); return r } catch (e) { showNotice(e.message, 'danger'); return undefined }
  }, [reload, showNotice])

  return {
    counter, queue, current, stats, paused, notice, finished, setFinished, showNotice, reload, act,
    callNext: (item) => (paused || !counter ? undefined : act(() => (item?.id ? callTicket(counter.id, item.id) : apiCallNext(counter.id)), 'تم نداء التذكرة')),
    finish: () => act(async () => {
      if (!current) throw new Error('لا توجد تذكرة حالية')
      if (!current.serving) await serveTicket(current.id, current.qrToken)
      await finishTicket(current.id)
      setFinished(current)
    }, 'تم إنهاء المعاملة وإخلاء الشباك'),
    serve: (id, token, number) => act(() => serveTicket(id, token), `تم تأكيد حضور التذكرة ${number}`),
    togglePause: () => act(() => (paused ? resumeCounter(counter.id) : pauseCounter(counter.id)), paused ? 'تم استئناف الشباك' : 'تم إيقاف الشباك مؤقتًا'),
    absent: (item) => act(() => absentTicket(item.id), `تم تسجيل غياب التذكرة ${item.number}`),
    recall: (item) => act(() => recallTicket(item.id), `تمت إعادة نداء التذكرة ${item.number}`),
    priority: (item) => act(() => request(`/tickets/${item.id}/priority`, { method: 'POST' }), `تم تقديم أولوية التذكرة ${item.number}`),
    transfer: (item, { serviceId, counterId }) => act(() => request(`/tickets/${item.id}/transfer`, { method: 'POST', body: { service_id: serviceId, counter_id: counterId || undefined } })),
  }
}
