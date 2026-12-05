import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import BookingSteps from '../components/booking/BookingSteps.jsx'
import { bookTicket, buildBookingData } from '../api.js'
import './StudentBookingPage.css'

export default function StudentBookingPage() {
  const { serviceId, transactionId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const timeSlotsRef = useRef(null)
  const student = location.state?.student || { name: window.sessionStorage.getItem('scq.student.name') || 'الطالب' }
  const service = location.state?.service
  const transaction = location.state?.transaction
  const initialAppointment = location.state?.appointment

  // The API response can be passed here later using the same view model shape.
  const [bookingData, setBookingData] = useState(location.state?.bookingData || null)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (bookingData) return
    buildBookingData(serviceId, transactionId).then(setBookingData).catch((e) => setLoadError(e.message))
  }, [])
  const dates = bookingData?.dates || []
  const baseWindows = bookingData?.windows || []
  const [selectedDate, setSelectedDate] = useState(initialAppointment?.date?.id || dates[0]?.id || '')
  const [selectedTime, setSelectedTime] = useState(initialAppointment?.slot?.id || '')
  const [smartEnabled, setSmartEnabled] = useState(Boolean(bookingData?.smartRouting?.enabled))
  const [selectedWindowId, setSelectedWindowId] = useState(initialAppointment?.window?.id || bookingData?.smartRouting?.recommendedWindowId || baseWindows[0]?.id || '')
  const [error, setError] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [nearestApplied, setNearestApplied] = useState(false)

  useEffect(() => {
    setSelectedDate(initialAppointment?.date?.id || dates[0]?.id || '')
    setSelectedTime(initialAppointment?.slot?.id || '')
    setSmartEnabled(Boolean(bookingData?.smartRouting?.enabled))
    setSelectedWindowId(initialAppointment?.window?.id || bookingData?.smartRouting?.recommendedWindowId || baseWindows[0]?.id || '')
    setNearestApplied(false)
  }, [bookingData])

  const selectedDay = dates.find((day) => day.id === selectedDate) || dates[0]
  const slots = selectedDay?.slots || []
  const availableSlots = slots.filter((slot) => slot.available)
  const selectedSlot = slots.find((slot) => slot.id === selectedTime)
  const crowdData = selectedSlot?.crowd || selectedDay?.crowd || bookingData?.crowd || {}
  const smartRouting = selectedSlot?.smartRouting || selectedDay?.smartRouting || bookingData?.smartRouting || {}
  const windows = selectedSlot?.windows || selectedDay?.windows || bookingData?.windows || []
  const selectedWindow = windows.find((item) => item.id === selectedWindowId)
  const crowdPercent = Math.max(0, Math.min(100, Number(crowdData.percentage) || 0))
  const firstAvailable = dates.flatMap((day) => (day.slots || []).filter((slot) => slot.available).map((slot) => ({ dateId: day.id, slotId: slot.id })))[0]
  const nearestAppointment = bookingData?.earliestAppointment || firstAvailable
  const noAvailability = Boolean(selectedDay) && availableSlots.length === 0
  const serviceInfo = bookingData?.serviceInfo || {}

  const bookInstant = async () => {
    if (saving) return
    setError(''); setSaving(true)
    const appointmentChoice = { instant: true, date: null, slot: null, window: selectedWindow?.backendId ? selectedWindow : windows.find((item) => item.id === 'auto') || baseWindows[0] }
    try {
      const record = await bookTicket({ bookingData, appointment: appointmentChoice, files: location.state?.uploadedFiles, fields: location.state?.requestFields, transactionId, deptSlug: serviceId })
      navigate(`/student/ticket/${serviceId}/${transactionId}`, {
        state: { student, service, transaction, uploadedFiles: location.state?.uploadedFiles, requestFields: location.state?.requestFields, bookingData: { ...bookingData, ticket: record.ticket }, appointment: appointmentChoice, ticket: record.ticket },
      })
    } catch (e) { setError(e.message || 'تعذّر تأكيد الحجز') } finally { setSaving(false) }
  }

  const continueToTicket = async () => {
    if (saving) return
    if (!selectedDay || !selectedTime || !selectedWindow) {
      setError('اختر اليوم والوقت والشباك المناسبين لإكمال الحجز.')
      setConfirmed(false)
      return
    }
    setError('')
    setSaving(true)
    const appointmentChoice = { date: selectedDay, slot: selectedSlot, window: selectedWindow }
    try {
      const record = await bookTicket({ bookingData, appointment: appointmentChoice, files: location.state?.uploadedFiles, fields: location.state?.requestFields, transactionId, deptSlug: serviceId })
      navigate(`/student/ticket/${serviceId}/${transactionId}`, {
        state: { student, service, transaction, uploadedFiles: location.state?.uploadedFiles, requestFields: location.state?.requestFields, bookingData: { ...bookingData, ticket: record.ticket }, appointment: appointmentChoice, ticket: record.ticket },
      })
    } catch (e) { setError(e.message || 'تعذّر تأكيد الحجز') } finally { setSaving(false) }
  }

  const chooseNearestAppointment = () => {
    if (!nearestAppointment) {
      setError(bookingData?.noAvailabilityMessage || 'لا توجد مواعيد متاحة حاليًا لهذه الخدمة.')
      return
    }
    const dayId = nearestAppointment.dateId || nearestAppointment.dayId || nearestAppointment.date?.id
    const slotId = nearestAppointment.slotId || nearestAppointment.timeSlotId || nearestAppointment.slot?.id
    const day = dates.find((item) => item.id === dayId)
    const slot = day?.slots?.find((item) => item.id === slotId)
    const routing = slot?.smartRouting || day?.smartRouting || bookingData?.smartRouting || {}
    const destinationWindows = slot?.windows || day?.windows || bookingData?.windows || []
    const suggestedWindow = nearestAppointment.windowId || routing.recommendedWindowId || destinationWindows.find((item) => item.available)?.id
    if (!day || !slot?.available) {
      setError(bookingData?.noAvailabilityMessage || 'لا توجد مواعيد متاحة حاليًا لهذه الخدمة.')
      return
    }
    setSelectedDate(day.id)
    setSelectedTime(slot.id)
    setSelectedWindowId(suggestedWindow || '')
    setSmartEnabled(Boolean(routing.enabled))
    setNearestApplied(true)
    setConfirmed(false)
    setError('')
  }

  const scrollToDates = () => timeSlotsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })

  if (!bookingData) return <div className="student-booking-page" dir="rtl"><Navbar variant="student" userName={student.name} /><main className="student-booking-main"><BookingSteps currentStep={2} /><p style={{ textAlign: 'center', padding: '4rem 1rem' }}>{loadError || 'جاري تحميل المواعيد والشبابيك...'}</p></main></div>

  return <div className="student-booking-page" dir="rtl">
    <Navbar variant="student" userName={student.name} />
    <main className="student-booking-main">
      <BookingSteps currentStep={2} />

      <header className="booking-service-banner">
        <div className="booking-service-banner__copy">
          <span><i /> خدمة مفعلة للمعاملة الحالية</span>
          <h1>{transaction?.title || 'حجز الشباك'}</h1>
          <p>{transaction?.description || 'حدد الشباك واليوم والوقت المناسب لإنهاء معاملتك.'}</p>
          <div className="booking-service-banner__tags">
            <span><i className="bi bi-clock" /> المدة المتوقعة للإنجاز: <b>{serviceInfo.expectedDuration || 'تحدد عند الربط'}</b></span>
            <span><i className="bi bi-geo-alt" /> {serviceInfo.location || service?.department || 'موقع الشباك يحدد حسب المعاملة'}</span>
            <span><i className="bi bi-cash-coin" /> الرسوم المستحقة: <b>{serviceInfo.fee || 'تحدد عند الربط'}</b> ({serviceInfo.paymentMethod || 'طريقة الدفع تحدد عند الربط'})</span>
          </div>
        </div>
        <span className="booking-service-banner__icon"><i className="bi bi-calendar2-check" /></span>
      </header>

      <div className="booking-layout">
        <section className="booking-main-column">
          <section className="booking-panel booking-prebook-panel">
            <div className="booking-panel__title"><div><h2><i className="bi bi-calendar2-week" /> الحضور وحجز الدور</h2><p>الخطوة الأولى للحجز</p></div><span className="booking-step-chip">١</span></div>
            {nearestApplied ? <div className="booking-availability-alert booking-availability-alert--success"><span className="booking-availability-alert__icon"><i className="bi bi-check-lg" /></span><div><strong>تم اختيار أقرب موعد متاح: {selectedDay?.weekday} {selectedDay?.day} {selectedDay?.month} - الساعة {selectedSlot?.label}</strong><p>تم ترشيح هذا الموعد بناءً على أقرب فترة متاحة لهذه المعاملة.</p><small><i className="bi bi-stars" /> {selectedWindow?.name || 'الشباك المتاح'} • {selectedWindow?.department || 'الخدمة المحددة'}</small></div><button type="button" onClick={scrollToDates}>اختيار موعد آخر</button></div>
              : noAvailability ? <div className="booking-availability-alert booking-availability-alert--empty"><span className="booking-availability-alert__icon"><i className="bi bi-calendar-x" /></span><div><strong>{selectedDay?.availabilityMessage || 'عذرًا، لا يوجد موعد متاح حاليًا لهذه الخدمة'}</strong><p>{selectedDay?.availabilityDescription || 'اختر أقرب موعد متاح أو حدد يومًا آخر من الأيام القادمة.'}</p><small>{selectedDay?.statusLabel || 'لا توجد فترات متاحة في اليوم المحدد'}</small></div><button type="button" onClick={chooseNearestAppointment} disabled={!nearestAppointment}><i className="bi bi-calendar-check" /> اختيار أقرب موعد متاح</button></div>
                : <div className="booking-prebook-content"><span className="booking-prebook-icon"><i className="bi bi-calendar3" /></span><div><strong>حجز موعد مسبق</strong><p>حدد يومًا مناسبًا خلال الأيام المقبلة لتفادي زيادة فترة الانتظار.</p><small>{selectedDay ? `موعدك المحدد: ${selectedDay.weekday} ${selectedDay.day} ${selectedDay.month}` : 'لا توجد مواعيد متاحة حاليًا'}</small></div><button type="button" onClick={scrollToDates} disabled={!dates.length}><i className="bi bi-calendar-event" /> اختيار التاريخ</button></div>}
          </section>

          <section className="booking-panel booking-date-panel">
            <div className="booking-panel__title"><div><h2><i className="bi bi-calendar3" /> اختيار اليوم والفترة الزمنية</h2><p>اختر من المواعيد المتاحة لهذه المعاملة</p></div>{selectedDay && <span className="booking-month">{selectedDay.month}</span>}</div>
            {dates.length ? <div className="booking-date-grid">
              {dates.map((day) => {
                const selected = day.id === selectedDate
                const dayAvailable = (day.slots || []).some((slot) => slot.available)
                return <button type="button" className={`booking-date${selected ? ' is-selected' : ''}${!dayAvailable ? ' is-unavailable' : ''}`} key={day.id} onClick={() => { setSelectedDate(day.id); setSelectedTime(''); setError(''); setConfirmed(false); setNearestApplied(false) }} aria-pressed={selected}>
                  <span>{day.weekday}</span><strong>{day.day}</strong><small>{day.shortMonth || day.month}</small><em>{day.availabilityLabel || (dayAvailable ? 'متاح للحجز' : 'مكتمل')}</em>
                </button>
              })}
            </div> : <p className="booking-empty-state">لا توجد أيام متاحة للحجز حاليًا.</p>}
            <div className="booking-times-heading" ref={timeSlotsRef}><strong><i className="bi bi-clock-history" /> الفترات الزمنية المتاحة — {selectedDay ? `${selectedDay.weekday} ${selectedDay.day} ${selectedDay.month}` : 'اختر يومًا'}</strong><span>{availableSlots.length} مواعيد متاحة</span></div>
            {availableSlots.length ? <div className="booking-time-grid">
              {slots.map((slot) => <button type="button" className={`booking-time${selectedTime === slot.id ? ' is-selected' : ''}`} key={slot.id} disabled={!slot.available} onClick={() => { setSelectedTime(slot.id); setError(''); setConfirmed(false) }} aria-pressed={selectedTime === slot.id}><i className={`bi ${slot.available ? selectedTime === slot.id ? 'bi-check-circle' : 'bi-clock' : 'bi-lock-fill'}`} /><span>{slot.label}</span><small>{slot.available ? selectedTime === slot.id ? 'تم الاختيار' : 'متاح' : 'مكتمل'}</small></button>)}
            </div> : <p className="booking-empty-state">لا توجد فترات متاحة في هذا اليوم.</p>}
            <p className="booking-availability-note"><i className="bi bi-info-circle" /> لتسهيل الحضور قبل الموعد بـ ١٠ دقائق لتأكيد الدخول عبر البوابة الذكية.</p>
          </section>

          <section className="booking-counter-panel">
            <div className="booking-counter-heading"><div><h2><i className="bi bi-list-check" /> الشبابيك المتاحة لهذه المعاملة</h2><p>اختر الشباك أو اترك التوجيه الذكي يرشح الأنسب</p></div><span className="booking-active-status"><i /> {windows.filter((item) => item.available).length ? 'متاح الآن' : 'لا توجد شبابيك'}</span></div>
            <div className="booking-smart-routing"><div><span className="booking-smart-routing__icon"><i className="bi bi-stars" /></span><div><strong>توجيه ذكي تلقائي لأسرع شباك متاح</strong><small>{smartRouting.recommendation || 'يعتمد الترشيح على بيانات الازدحام الحالية.'}</small></div></div><button type="button" className={`booking-switch${smartEnabled ? ' is-on' : ''}`} role="switch" aria-checked={smartEnabled} aria-label="تفعيل التوجيه الذكي" onClick={() => { const next = !smartEnabled; setSmartEnabled(next); if (next && smartRouting.recommendedWindowId) setSelectedWindowId(smartRouting.recommendedWindowId) }}><span /></button></div>
            {windows.length ? <div className="booking-counter-grid">
              {windows.map((item, index) => {
                const selected = selectedWindowId === item.id
                const recommended = item.id === smartRouting.recommendedWindowId
                return <button type="button" className={`booking-counter${selected ? ' is-selected' : ''}${item.load === 'منخفض جدًا' ? ' is-fast' : ''}`} key={item.id} disabled={!item.available} onClick={() => { setSelectedWindowId(item.id); setSmartEnabled(false); setError(''); setConfirmed(false) }} aria-pressed={selected}>
                  <span className="booking-counter__number">{item.name || `شباك ${index + 1}`}</span>
                  {recommended && <span className="booking-counter__recommend">{selected && <i className="bi bi-check-lg booking-counter__recommend-check" />}<i className="bi bi-stars" /> {item.recommendationLabel || 'الأسرع حاليًا'}</span>}
                  <span className="booking-counter__dept">{item.department}</span>
                  <span className="booking-counter__metrics"><span><small>في الانتظار</small><strong>{item.waitingLabel || `${Number(item.waiting || 0).toLocaleString('ar-EG')} طلاب`}</strong></span><span><small>متوسط الانتظار</small><strong>{item.averageLabel || `${Number(item.averageMinutes || 0).toLocaleString('ar-EG')} دقائق`}</strong></span></span>
                  <span className={`booking-counter__load booking-counter__load--${item.loadTone || (item.load === 'مرتفع' ? 'high' : item.load === 'متوسط' ? 'medium' : 'low')}`}><i className="bi bi-circle-fill" /> {item.load || 'الحالة غير متاحة'}</span>
                  {selected && !recommended && <span className="booking-counter__check"><i className="bi bi-check-lg" /></span>}
                </button>
              })}
            </div> : <p className="booking-empty-state">لا توجد شبابيك متاحة لهذه الخدمة حاليًا.</p>}
          </section>
        </section>

        <aside className="booking-sidebar">
          <section className="booking-panel booking-crowd-panel">
            <div className="booking-panel__title"><div><h2>مؤشر الازدحام الحالي</h2><p>بيانات مباشرة للشباك</p></div><span className={`booking-crowd-label booking-crowd-label--${crowdData.tone || 'low'}`}>{crowdData.label || 'غير متاح'}</span></div>
            <div className="booking-crowd-ring" style={{ '--crowd-progress': `${crowdPercent * 3.6}deg` }}><div><strong>{crowdPercent.toLocaleString('ar-EG')}٪</strong><small>نسبة الإشغال الحالية</small></div></div>
            <p className="booking-crowd-description">{crowdData.summary || 'سيظهر مؤشر الازدحام عند توفر بيانات النظام.'}</p>
            <div className="booking-crowd-stats"><span><small>إجمالي عدد المنتظرين في الكلية</small><strong>{crowdData.waitingStudents == null ? '—' : `${Number(crowdData.waitingStudents).toLocaleString('ar-EG')} طالب`}</strong></span><span><small>متوسط وقت الخدمة الشخصي</small><strong>{crowdData.averageMinutes == null ? '—' : `${Number(crowdData.averageMinutes).toLocaleString('ar-EG')} دقيقة`}</strong></span><span><small>الشبابيك الفعالة حاليًا</small><strong>{crowdData.activeWindows == null ? '—' : `${Number(crowdData.activeWindows).toLocaleString('ar-EG')} شباك`}</strong></span></div>
          </section>

          <section className="booking-panel booking-smart-help"><h2><i className="bi bi-lightbulb" /> إرشادات الوصول الذكي</h2><p>{smartRouting.helpText || 'فعّل التوجيه الذكي ليقترح النظام الشباك الأسرع بناءً على حالة الازدحام.'}</p><small><i className="bi bi-stars" /> توصية الشباك تتغير حسب بيانات الانتظار المتاحة</small></section>
        </aside>
      </div>

      {error && <p className="booking-feedback booking-feedback--error" role="alert"><i className="bi bi-exclamation-circle" /> {error}</p>}
      {confirmed && <p className="booking-feedback booking-feedback--success" role="status"><i className="bi bi-check-circle-fill" /> تم اختيار {selectedWindow?.name} يوم {selectedDay?.weekday} {selectedDay?.day} الساعة {slots.find((slot) => slot.id === selectedTime)?.label}. هنكمل تأكيد التذكرة في الخطوة التالية.</p>}

      <div className="booking-selection-bar">
        <div className="booking-selection-bar__summary"><span><i className="bi bi-calendar-check" /></span><div><small>الشباك المحدد والموعد المختار</small><strong>{selectedWindow ? `${selectedWindow.name} (${selectedWindow.department})` : 'اختر شباكًا للمعاملة'}{selectedTime && selectedDay ? ` • ${selectedDay.day} ${selectedDay.month}، ${slots.find((slot) => slot.id === selectedTime)?.label}` : ''}</strong></div></div>
        {bookingData.isOpenNow && <button type="button" className="booking-instant" onClick={bookInstant} disabled={saving} style={{ margin: '0 0 0 12px', padding: '10px 18px', borderRadius: 12, border: '2px solid #6d3df0', background: '#fff', color: '#4b05d5', font: 'inherit', fontWeight: 700, cursor: 'pointer' }}><i className="bi bi-lightning-charge-fill" /> احجز الآن (فوري — القسم مفتوح حاليًا)</button>}
        <div className="booking-selection-bar__actions"><button type="button" className="booking-back" onClick={() => navigate(`/student/services/${serviceId}/subservices/${transactionId}/documents`, { state: { student, service, transaction, requestFields: location.state?.requestFields, uploadedFiles: location.state?.uploadedFiles } })}><i className="bi bi-arrow-right" /> السابق: المستندات</button><button type="button" className="booking-continue" onClick={continueToTicket}>متابعة: تأكيد التذكرة ورمز QR <i className="bi bi-arrow-left" /></button></div>
      </div>
    </main>
  </div>
}
