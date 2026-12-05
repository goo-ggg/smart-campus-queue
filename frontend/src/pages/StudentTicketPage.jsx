import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import BookingSteps from '../components/booking/BookingSteps.jsx'
import TicketQrCode from '../components/booking/TicketQrCode.jsx'
import './StudentTicketPage.css'

export default function StudentTicketPage() {
  const { serviceId, transactionId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [reminderSet, setReminderSet] = useState(false)
  const student = location.state?.student || { name: window.sessionStorage.getItem('scq.student.name') || 'الطالب' }
  const service = location.state?.service
  const transaction = location.state?.transaction
  const bookingData = useMemo(() => location.state?.bookingData || { dates: [], windows: [] }, [location.state?.bookingData])
  const appointment = location.state?.appointment || {}
  const instant = Boolean(appointment.instant)
  const date = instant ? null : appointment.date || bookingData.dates?.find((day) => day.slots?.some((slot) => slot.available)) || bookingData.dates?.[0]
  const slot = instant ? null : appointment.slot || date?.slots?.find((item) => item.available)
  const selectedWindow = appointment.window || bookingData.windows?.find((item) => item.id === bookingData.smartRouting?.recommendedWindowId) || bookingData.windows?.[0]
  const ticket = bookingData.ticket || location.state?.ticket || {}
  const ticketNumber = ticket.number || ticket.queueNumber || '—'
  const transactionName = transaction?.title || 'استخراج شهادة قيد / سداد الرسوم الجامعية'
  const ticketDate = instant ? 'اليوم — حجز فوري' : date ? `${date.weekday} ${date.day} ${date.month}` : 'يحدد عند تأكيد الحجز'
  const activeTicketRecord = useMemo(() => ({
    serviceId,
    transactionId,
    student,
    service,
    transaction,
    bookingData,
    appointment: { date, slot, window: selectedWindow, instant },
    ticket: { ...ticket, number: ticketNumber, reference: ticket.reference },
  }), [serviceId, transactionId, student, service, transaction, bookingData, date, slot, selectedWindow, ticket, ticketNumber])
  useEffect(() => {
    window.localStorage.setItem('scq.student.active-ticket', JSON.stringify(activeTicketRecord))
  }, [activeTicketRecord])
  const backToBooking = () => navigate(`/student/booking/${serviceId}/${transactionId}`, {
    state: { student, service, transaction, uploadedFiles: location.state?.uploadedFiles, bookingData, appointment },
  })

  return <div className="student-ticket-page" dir="rtl">
    <Navbar variant="account" backLabel="العودة للرئيسية" backTo="/student/home" />
    <main className="student-ticket-main">
      <BookingSteps currentStep={4} />
      <div className="ticket-layout">
        <aside className="ticket-sidebar">
          <section className="ticket-side-card ticket-queue-card">
            <div className="ticket-side-title"><h2>متابعة الدور الحالي</h2><span className="ticket-live-dot" title={ticket.statusLabel || 'نشط الآن'} /><small className="ticket-refresh-label">تحديث فوري</small></div>
            <div className="ticket-queue-now"><span className="ticket-queue-now__speaker"><i className="bi bi-megaphone-fill" /></span><div><small>يتم خدمة الآن</small><strong>{ticket.servingNumber || '—'}</strong></div><b>{ticket.waitingCountLabel || (ticket.servingNumber ? 'قيد الخدمة' : 'لا أحد الآن')}</b></div>
            <div className="ticket-queue-row"><span>التالي: <strong>{ticket.nextNumber || '—'}</strong></span><small>{ticket.nextStatus || ''}</small><i className="bi bi-arrow-left" /></div>
            <div className="ticket-queue-row"><span>الدور السابق لك: <strong>{ticket.previousNumber || '—'}</strong></span><small>{ticket.previousStatus || 'في الانتظار'}</small><i className="bi bi-arrow-left" /></div>
            <div className="ticket-queue-row ticket-queue-row--mine"><span><i className="bi bi-star" /> دورك أنت: <strong>{ticketNumber}</strong></span><b>أنت هنا</b></div>
            <div className="ticket-callout"><i className="bi bi-envelope" /><span>سيصلك إشعار تلقائي عبر بريدك الإلكتروني المسجل عندما يصبح أمامك طالب واحد فقط للاستعداد والاقتراب من الشباك.</span></div>
          </section>
          <section className="ticket-side-card ticket-guidance">
            <h2><i className="bi bi-geo-alt" /> إرشادات الوصول للكلية</h2>
            <ol>
              <li>ادخل من البوابة الرئيسية لكلية التربية النوعية (شارع الجمهورية).</li>
              <li>توجه إلى المبنى الإداري الرئيسي - الطابق الأرضي.</li>
              <li>توجه إلى {selectedWindow?.department || 'شؤون الطلاب'} ({ticket.windowLabel || 'شباك الخدمة'}).</li>
            </ol>
            <div className="ticket-ai-note"><i className="bi bi-map" /><span><strong>قاعدة الخدمات الذكية AI</strong><small>يُظهر مسار الخريطة داخل الكلية.</small></span><button type="button">عرض الخريطة</button></div>
          </section>
        </aside>

        <section className="ticket-card">
          <header className="ticket-card__header">
            <div className="ticket-card__title"><div><h2>تذكرة انتظار رقمية ذكية</h2><small>جامعة المنصورة • كلية التربية النوعية</small></div><span className="ticket-card__header-icon"><i className="bi bi-ticket-perforated-fill" /></span></div>
            <div className="ticket-card__status"><span><i className="bi bi-circle-fill" /> {ticket.statusLabel || 'مؤكد ونشط'}</span><small>{ticket.statusNote || 'معاملة فورية'}</small></div>
          </header>
          <div className="ticket-card__body">
            <div className="ticket-number-panel"><div><small>رقم التذكرة الحالي</small><strong>{ticketNumber}</strong></div><div className="ticket-wait"><span><i className="bi bi-hourglass-split" /></span><small>الوقت المتوقع للدور</small><strong>{ticket.estimatedWait || '٥ – ٧ دقائق'}</strong></div></div>
            <div className="ticket-dash" />
            <div className="ticket-details">
              <div><small>نوع المعاملة</small><strong>{transactionName}</strong></div>
              <div><small>الجهة الإدارية</small><strong>{selectedWindow?.department || service?.name || 'شؤون الطلاب والامتحانات'}</strong></div>
              <div><small>الشباك المخصص</small><strong>{ticket.windowLabel || `${selectedWindow?.name || 'شباك ١'}${ticket.staffName ? ` (${ticket.staffName})` : ''}`}</strong></div>
              <div><small>تاريخ الحجز والوقت</small><strong>{ticketDate}{instant ? '' : `، ${slot?.label || 'يحدد عند تأكيد الحجز'}`}</strong></div>
              <div><small>ترتيبك في الدور</small><strong className="ticket-details__queue">{ticket.peopleAhead ?? 3} طلاب قبلك فقط</strong></div>
              <div><small>الرقم القومي / الجامعي</small><strong>{ticket.studentId || student.code || student.studentId || '—'}</strong></div>
            </div>
            <div className="ticket-qr-panel">
              <TicketQrCode ticketId={ticket.id} image={ticket.qrCodeImage} value={ticket.reference || ticketNumber} className="ticket-qr" alt="رمز الاستجابة السريعة للتذكرة" />
              <div><h3><i className="bi bi-qr-code-scan" /> امسح الرمز عند الحضور</h3><p>استخدم رمز التذكرة عند بوابة الدخول أو اعرضه على الموظف لتأكيد الحضور ومتابعة دورك.</p><strong><i className="bi bi-shield-check" /> رقم مرجعي: {ticket.reference || 'SCQ-2026-9941'}</strong></div>
            </div>
          </div>
          <footer className="ticket-card__footer"><i className="bi bi-check-circle-fill" /> {ticket.arrivalNote || 'يرجى الحضور قبل الموعد بعشر دقائق لإتمام تسجيل الوصول.'}</footer>
        </section>
      </div>

      <div className="ticket-actions">
        <button type="button" className="ticket-action ticket-action--primary" onClick={() => { window.localStorage.setItem('scq.student.active-ticket', JSON.stringify(activeTicketRecord)); navigate('/student/home', { state: { student, activeTicket: activeTicketRecord, hasActiveTicket: true } }) }}><i className="bi bi-house" /> الانتهاء والعودة للرئيسية</button>
        <button type="button" className={`ticket-action ticket-action--soft${reminderSet ? ' is-done' : ''}`} onClick={() => setReminderSet((value) => !value)}><i className={`bi ${reminderSet ? 'bi-bell-fill' : 'bi-bell'}`} /> {reminderSet ? 'تم تفعيل التنبيه' : 'تنبيه تذكرتك القادمة'}</button>
        <button type="button" className="ticket-action ticket-action--back" onClick={backToBooking}><i className="bi bi-arrow-right" /> الرجوع لتعديل الموعد</button>
      </div>
    </main>
  </div>
}
