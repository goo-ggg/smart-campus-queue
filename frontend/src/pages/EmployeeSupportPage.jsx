import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import EmployeeHomeNavigation from '../components/layout/EmployeeHomeNavigation.jsx'
import { myCounter, openSupportTicket, supportPriority } from '../api.js'
import './EmployeeSupportPage.css'

const defaultFaqs = [
  {
    question: 'كيف أتصرف في حال عدم استجابة الطالب للنداء الصوتي؟',
    icon: 'bi-megaphone',
    answer: <><p>اضغط على <b className="support-inline-tag">إعادة نداء</b> من بطاقة التذكرة، وانتظر استجابة الطالب.</p><p>يمكنك إعادة النداء حتى <b>3 مرات</b>. إذا لم يستجب خلال <b>120 ثانية (دقيقتين)</b>، سجّل الحالة «عدم حضور» مع توضيح السبب إن وجد.</p><p>إذا حضر الطالب بعد تسجيل الحالة، راجع قائمة المتأخرين واستدعِه حسب أولوية العمل.</p></>,
  },
  {
    question: 'خطوات تحويل تذكرة إلى شباك آخر أو إدارة أخرى؟',
    icon: 'bi-arrow-left-right',
    answer: <><p>افتح قائمة الإجراءات بجوار التذكرة، ثم اختر <b className="support-inline-tag">تحويل لشباك</b>.</p><p>حدد الإدارة والشباك المناسبين، واكتب سبب التحويل وملاحظة موجزة للموظف المستلم، ثم أكّد التحويل.</p><p>تنتقل التذكرة إلى قائمة الشباك الجديد مع الاحتفاظ ببيانات الطالب وأولوية الطلب.</p></>,
  },
  {
    question: 'ماذا أفعل إذا توقفت شاشة العرض الرقمية أو نظام النداء؟',
    icon: 'bi-display',
    answer: <><p>تحقق أولًا من اتصال الشبكة والطاقة، ومن أن صوت الجهاز غير مكتوم.</p><p>أبقِ قائمة الطابور مفتوحة، واستخدم النداء اليدوي مؤقتًا مع تحديث حالة التذاكر من لوحة الموظف.</p><p>إذا استمر العطل، أرسل تذكرة دعم فني تتضمن رقم الشاشة أو الشباك ووقت بداية المشكلة.</p></>,
  },
  {
    question: 'كيفية استخراج تقرير الأداء اليومي وحفظه كملف PDF؟',
    icon: 'bi-file-earmark-pdf',
    answer: <><p>من شريط صفحات الموظف افتح <b>إحصائية سريعة للأداء اليومي</b>.</p><p>راجع ملخص الإنجاز والفترات والخدمات، ثم اضغط <b className="support-inline-tag">تصدير ملخص اليوم (PDF)</b>.</p><p>سيُنزّل التقرير على جهازك، ويشمل الإحصائية اليومية ومؤشرات أداء الشباك.</p></>,
  },
  {
    question: 'كيف أتعامل مع طالب وصل بعد بدء دوره؟',
    icon: 'bi-clock-history',
    answer: <><p>تحقق من حالة التذكرة في قائمة الطابور قبل استدعاء الطالب.</p><p>إذا كانت ما زالت في الانتظار، استدعِه كالمعتاد. وإذا سُجل عدم حضوره، استخدم إعادة النداء أو اتبع إجراء إعادة التفعيل المعتمد في إدارتك.</p><p>لا تُنشئ تذكرة جديدة للطالب قبل التأكد من حالة تذكرته الحالية.</p></>,
  },
  {
    question: 'ماذا أفعل في حالة انقطاع الاتصال بشبكة الكلية أو الإنترنت؟',
    icon: 'bi-wifi-off',
    answer: <><p>تحقق من اتصال الجهاز بالشبكة، ثم أبلغ مسؤول الشبكة أو الدعم الفني إذا استمر الانقطاع.</p><p>لا تُكرر اعتماد المعاملة أو التحويل أثناء انقطاع الاتصال. سجّل أرقام التذاكر التي تعمل عليها واتبع الإجراء اليدوي المؤقت المعتمد في الكلية.</p><p>بعد عودة الشبكة، حدّث الصفحة مرة واحدة وتأكد من حالة كل تذكرة قبل متابعة الإجراء.</p></>,
  },
]

function readJson(storage, key) {
  try { return JSON.parse(storage.getItem(key) || '{}') } catch { return {} }
}

export default function EmployeeSupportPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const employee = useMemo(() => readJson(window.localStorage, 'scq.employee.profile'), [])
  const supportData = useMemo(() => ({ ...employee.supportData, ...readJson(window.sessionStorage, 'scq.employee.support'), ...location.state?.employeeSupportData }), [employee.supportData, location.state?.employeeSupportData])
  const faqs = Array.isArray(supportData.faqs) ? supportData.faqs : defaultFaqs
  const [openFaq, setOpenFaq] = useState(0)
  const [priority, setPriority] = useState('عادية')
  const [requestType, setRequestType] = useState('')
  const [details, setDetails] = useState('')
  const [submittedTicket, setSubmittedTicket] = useState(null)
  const employeeName = employee.name || window.sessionStorage.getItem('scq.employee.name') || 'الموظف'
  const windowName = employee.windowName || employee.department || 'الشباك'

  const [counterName, setCounterName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { myCounter().then((c) => setCounterName(c?.name || '')).catch(() => {}) }, [])
  const shownWindow = counterName || windowName

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!details.trim() || busy) return
    setBusy(true); setError('')
    try {
      const r = await openSupportTicket({ category: requestType, priority: supportPriority[priority] || 'normal', description: details.trim() })
      setSubmittedTicket({ id: r.id, status: 'مفتوح — بانتظار الدعم الفني', requestType, priority, windowName: shownWindow })
      setDetails('')
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return <div className="employee-support-page" dir="rtl">
    <Navbar variant="employee" userName={employeeName} />
    <main className="employee-support-main">
      <EmployeeHomeNavigation active="المساعدة والدعم" />

      <header className="employee-support-hero">
        <div>
          <span className="employee-support-hero__eyebrow"><i className="bi bi-headset" /> مركز الموظف • المساعدة والدعم الفني</span>
          <h1>المساعدة والدعم الفني للشباك</h1>
          <p>دليل الإجراءات السريعة، وإجابات الأسئلة الشائعة، وقنوات التواصل المباشر مع الدعم الفني لتقديم المعلومات بالكامل.</p>
        </div>
        <span className="employee-support-status"><i /> الدعم الفني متاح • متوسط زمن الاستجابة: {supportData.responseTime || 'خلال ساعات العمل'}</span>
      </header>

      <div className="employee-support-grid">
        <section className="employee-support-faq" aria-labelledby="employee-support-faq-title">
          <header className="employee-support-section-heading">
            <span className="employee-support-section-heading__icon"><i className="bi bi-list-check" /></span>
            <div><h2 id="employee-support-faq-title">دليل الإجراءات السريعة والأسئلة الشائعة</h2><p>افتح السؤال لعرض خطوات الحل والإرشادات</p></div>
            <b>{faqs.length} إجابات مساعدة</b>
          </header>
          <div className="employee-support-faq-list">
            {faqs.map((faq, index) => <article className={`employee-support-faq-item${openFaq === index ? ' is-open' : ''}`} key={`${faq.question}-${index}`}>
              <button className="employee-support-faq-question" type="button" aria-expanded={openFaq === index} onClick={() => setOpenFaq(openFaq === index ? -1 : index)}>
                <span className="employee-support-faq-question__icon"><i className={`bi ${faq.icon || 'bi-question-circle'}`} /></span>
                <strong>{faq.question}</strong>
                <i className={`bi ${openFaq === index ? 'bi-chevron-up' : 'bi-chevron-down'} employee-support-faq-chevron`} />
              </button>
              {openFaq === index && <div className="employee-support-faq-answer">{typeof faq.answer === 'string' ? <p>{faq.answer}</p> : faq.answer}</div>}
            </article>)}
          </div>
        </section>

        <section className="employee-support-ticket" aria-labelledby="employee-support-ticket-title">
          <header className="employee-support-ticket__header">
            <span className="employee-support-ticket__icon"><i className="bi bi-ticket-perforated" /></span>
            <h2 id="employee-support-ticket-title">إرسال تذكرة دعم فني جديدة</h2>
          </header>

          <form className="employee-support-ticket__form" onSubmit={handleSubmit}>
            <label className="employee-support-label" htmlFor="support-window"><span><i className="bi bi-building" /> رقم ووصف الشباك</span></label>
            <div className="employee-support-field employee-support-window"><select id="support-window" value={shownWindow} disabled aria-label="الشباك"><option>{shownWindow}</option></select><i className="bi bi-lock-fill" /></div>
            <small className="employee-support-field-hint">يتم اختيار الشباك تلقائيًا بناءً على حساب الموظف</small>

            <label className="employee-support-label" htmlFor="support-type"><span><i className="bi bi-tools" /> تصنيف الخلل الفني</span></label>
            <div className="employee-support-field"><select id="support-type" value={requestType} onChange={(event) => setRequestType(event.target.value)} required>
              <option value="" disabled>برجاء اختيار طبيعة المشكلة...</option>
              {(supportData.requestTypes || ['مشكلة تقنية', 'جهاز النداء أو الشاشة', 'الشبكة والاتصال', 'استفسار عن النظام', 'اقتراح تحسين', 'أخرى']).map((item) => <option key={item} value={item}>{item}</option>)}
            </select><i className="bi bi-chevron-down" /></div>

            <fieldset className="employee-support-priority">
              <legend>نوع الأولوية</legend>
              <div>{['عادية', 'متوسطة', 'عاجلة'].map((item) => <button key={item} type="button" className={`employee-support-priority__option${priority === item ? ' is-selected' : ''} priority-${item === 'عاجلة' ? 'urgent' : item === 'متوسطة' ? 'medium' : 'normal'}`} onClick={() => setPriority(item)}>{item}</button>)}</div>
            </fieldset>

            <label className="employee-support-label employee-support-label--details" htmlFor="support-details"><span><i className="bi bi-file-earmark-text" /> وصف المشكلة والملاحظات</span><small>اختياري للتفاصيل</small></label>
            <textarea id="support-details" value={details} onChange={(event) => setDetails(event.target.value)} placeholder="صف باختصار ما حدث، مثل: تأخر شاشة النداء أو رقم تذكرة الطالب التي توقف عندها النظام..." required rows={4} />

            <div className="employee-support-guidance"><i className="bi bi-check-circle" /><span>سيتم إرفاق لقطة شاشة تلقائية للنظام لتسريع الحل</span><i className="bi bi-pc-display" /></div>
            {error && <p role="alert" style={{ color: '#c0392b', margin: 0 }}>{error}</p>}
            <button className="employee-support-submit" type="submit" disabled={busy}><i className="bi bi-arrow-left" /> إرسال إلى الدعم الفني</button>
          </form>
        </section>
      </div>
    </main>
      {submittedTicket && <div className="employee-support-modal-backdrop" onClick={() => setSubmittedTicket(null)}>
        <section className="employee-support-success-modal" role="dialog" aria-modal="true" aria-labelledby="support-success-title" onClick={(event) => event.stopPropagation()}>
          <button className="employee-support-success-close" type="button" aria-label="إغلاق" onClick={() => setSubmittedTicket(null)}><i className="bi bi-x-lg" /></button>
          <span className="employee-support-success-icon"><i className="bi bi-envelope-check" /></span>
          <h2 id="support-success-title">تم إرسال البلاغ بنجاح</h2>
          <p>تم إرسال طلبك لفريق الدعم الفني بالكلية بنجاح، وسيتم التواصل معك مباشرة لحل المشكلة في أقرب وقت.</p>
          <div className="employee-support-success-details">
            <div><span>رقم البلاغ المرجعي:</span><strong className="employee-support-ticket-id">#{submittedTicket.id}</strong></div>
            <div><span>الشباك:</span><strong>{submittedTicket.windowName}</strong></div>
            <div><span>حالة المعالجة:</span><strong className="employee-support-ticket-status"><i /> {submittedTicket.status}</strong></div>
          </div>
          <button className="employee-support-success-primary" type="button" onClick={() => navigate('/employee/queue')}><i className="bi bi-check2" /> متابعة العمل على الشباك</button>
          <button className="employee-support-success-secondary" type="button" onClick={() => setSubmittedTicket(null)}>العودة لقائمة الدعم</button>
        </section>
      </div>}
  </div>
}

