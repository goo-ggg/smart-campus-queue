import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import { createRelay, relayFile, relayList, relayQrUrl, resolveService } from '../api.js'
import BookingSteps from '../components/booking/BookingSteps.jsx'
import './StudentDocumentsPage.css'

const commonId = { id: 'national-id', title: 'صورة بطاقة الرقم القومي', note: 'ارفع صورة واضحة للوجهين الأمامي والخلفي.', status: 'إلزامي', required: true, sides: ['الوجه الأمامي', 'الوجه الخلفي'] }

// متطلبات المستندات مبنية على ملف المستندات المرفق، بينما الحقول التي يملؤها الطلب أو يصدرها النظام لا تُطلب كملفات.
const serviceRequirements = {
  'graduation-statement': { upload: [['خطاب أو مستند إضافي من الجهة الطالبة', 'يرفع فقط إذا طلبت الجهة مستندًا داعمًا.', 'مشروط']], form: ['تحديد نوع الشهادة ولغتها والجهة الموجهة إليها'] },
  'enrollment-certificate': { upload: [['خطاب الجهة المستفيدة', 'يرفع إذا كانت الشهادة موجهة لجهة بعينها.', 'مشروط']], form: ['تحديد الغرض والجهة الموجهة إليها'] },
  'university-card': { upload: [['صورة شخصية حديثة', 'مطلوبة عند إصدار بطاقة جديدة.', 'مشروط'], ['صورة الكارنيه السابق', 'مطلوبة عند التجديد.', 'مشروط'], ['إقرار فقد', 'يستكمل إلكترونيًا عند طلب بدل فاقد.', 'مشروط']] },
  'military-deferment': { upload: [['بطاقة ٦ جند', 'صورة واضحة للمراجعة.', 'إلزامي'], ['شهادة أداء الخدمة أو الإعفاء', 'ترفع حسب موقف الطالب، ويحضر الأصل عند طلبه.', 'مشروط']] },
  clearance: { upload: [['مخالصة المكتبة أو الخزينة', 'يتحقق النظام منها أولًا؛ ارفعها فقط إذا تعذر الربط.', 'مشروط']], form: ['طلب إخلاء الطرف وتأكيد البيانات إلكترونيًا'] },
  'record-update': { upload: [['بيان حالة بالمواد والدرجات', 'يرفع عند النقل من كلية أخرى.', 'مشروط'], ['إثبات الإقامة بالنطاق الجغرافي', 'يرفع إذا تطلبت معاملة النقل ذلك، مثل إيصال مرافق.', 'مشروط']], form: ['سبب تعديل البيانات أو نقل القيد'] },
  'annual-fees': { system: ['بيان الرسوم وإيصال الدفع يصدرهما النظام؛ لا حاجة لرفع إيصال.'], form: ['رقم الطالب والعام الدراسي'] },
  'certificate-fees': { system: ['الفاتورة وإيصال السداد يصدرهما النظام.'], form: ['تحديد الشهادة أو بيان التقديرات المطلوب'] },
  'transfer-fees': { upload: [['قرار القبول أو التحويل', 'يرفع إذا لم يكن مسجلًا في النظام.', 'مشروط']], system: ['الفاتورة وإيصال السداد يصدرهما النظام.'], form: ['نوع المعادلة أو التحويل'] },
  'training-fees': { upload: [['إثبات التسجيل في التدريب', 'يُجلب من النظام، ويرفع إذا كان التسجيل خارجيًا.', 'مشروط']], system: ['الفاتورة وإيصال السداد يصدرهما النظام.'] },
  'postgraduate-fees': { upload: [['خطاب القبول', 'يرفع إذا كان ملف القبول غير مرتبط بالنظام.', 'مشروط']], system: ['الفاتورة وإيصال السداد يصدرهما النظام.'] },
  'card-fees': { upload: [['صورة شخصية حديثة', 'مطلوبة عند إصدار بطاقة جديدة.', 'مشروط'], ['إقرار الفقد', 'يستكمل إلكترونيًا عند طلب بدل فاقد.', 'مشروط']], system: ['الفاتورة وإيصال السداد يصدرهما النظام.'], form: ['تحديد نوع إصدار البطاقة'] },
  'course-registration': { form: ['اختيار المقررات المطلوب تسجيلها أو حذفها أو إضافتها', 'موافقة المرشد الأكاديمي تتم إلكترونيًا، ولا ترفع صورة توقيع.'] },
  'schedule-conflict': { upload: [['لقطة للجدول أو رسالة الخطأ', 'ترفع إذا لم يستطع النظام اكتشاف التعارض.', 'مشروط']], form: ['تحديد المقررات المتعارضة'] },
  'grades-statement': { form: ['اختيار نوع الإفادة والفصل الدراسي؛ المستند يصدره النظام.'] },
  overload: { upload: [['مستند داعم للظرف الاستثنائي', 'يرفع عند الاستناد إلى ظرف خاص.', 'مشروط']], form: ['اختيار المقرر وسبب طلب التجاوز', 'موافقة المرشد والقسم تتم إلكترونيًا.'] },
  advisor: { form: ['تحديد موضوع الاستشارة والوقت المناسب'] },
  'program-transfer': { upload: [['بيان الدرجات', 'يرفع إذا كان صادرًا من كلية أخرى؛ وإلا يجلبه النظام.', 'مشروط']], form: ['تحديد المسار المطلوب وسبب التحويل', 'موافقة المرشد والقسم تتم إلكترونيًا.'] },
  'social-support': { upload: [['بحث اجتماعي أو استمارة التكافل', 'ترفع بعد استيفائها.', 'إلزامي'], ['إثبات دخل ولي الأمر', 'مفردات مرتب أو معاش أو ما يعادله.', 'إلزامي'], ['مستندات الحالة أو المصروفات', 'مثل علاج أو رسوم أو وفاة أو مرض مزمن، حسب سبب الطلب.', 'مشروط'], ['بطاقة ولي الأمر', 'ترفع إذا طلبتها لجنة التكافل.', 'مشروط']] },
  trips: { form: ['اختيار الرحلة أو النشاط المطلوب'], upload: [['موافقة ولي الأمر', 'ترفع أو تعتمد إلكترونيًا إذا طلبها النشاط.', 'مشروط']] },
  sports: { form: ['اختيار نوع اللعبة أو البطولة'], upload: [['شهادة لياقة طبية', 'ترفع إذا اشترطتها البطولة.', 'مشروط']] },
  arts: { form: ['تحديد المسابقة أو مجال المشاركة'], upload: [['عينة العمل أو ملف المشاركة', 'يرفع إذا طلبته المسابقة.', 'مشروط']] },
  initiatives: { upload: [['مقترح المبادرة وأهدافها', 'يرفع كملف أو يستكمل في نموذج تفصيلي.', 'إلزامي']], form: ['أسماء أعضاء الفريق والمشرف', 'اسم الفعالية وتاريخها'] },
  'sports-certificate': { upload: [['شهادة مشاركة أو جائزة', 'نسخة من الشهادة أو خطاب الجهة المنظمة.', 'إلزامي']], form: ['اسم الفعالية وتاريخها'] },
  'research-plan': { upload: [['الخطة البحثية أو طلب تغيير العنوان', 'ترفع بصيغة PDF.', 'إلزامي'], ['موافقة المشرف', 'اعتماد إلكتروني أو نموذج موقع.', 'إلزامي'], ['موافقة القسم', 'ترفع إذا لم تكن مسجلة إلكترونيًا.', 'مشروط']] },
  'postgrad-enrollment': { form: ['اختيار نوع الإفادة والبرنامج؛ المستند يصدره النظام.'] },
  'thesis-committee': { upload: [['الرسالة بصيغتها النهائية', 'ترفع بصيغة PDF.', 'إلزامي'], ['تقرير المشرف وطلب تشكيل اللجنة', 'ارفع النموذج المعتمد.', 'إلزامي'], ['تقرير التشابه أو إثبات النشر', 'يرفع إذا اشترطته اللائحة أو القسم.', 'مشروط']] },
  turnitin: { system: ['الفاتورة وإيصال الدفع يصدرهما النظام؛ لا يرفع الطالب الإيصال.'], form: ['تحديد نوع الرسوم وبيانات ملف الدراسات العليا'], upload: [['تقرير التشابه', 'يرفع عند طلب فحص الرسالة، وليس لمجرد سداد الرسوم.', 'مشروط']] },
  scholarships: { upload: [['نموذج التقديم', 'يرفع أو يستكمل نموذج المنحة.', 'إلزامي'], ['السيرة الذاتية', 'ترفع ضمن ملف التقديم.', 'إلزامي'], ['السجل الأكاديمي', 'يرفع ضمن ملف التقديم.', 'إلزامي'], ['الخطة البحثية', 'ترفع إذا طلبها إعلان المنحة.', 'مشروط'], ['خطاب التوصية أو الترشيح', 'حسب شروط الإعلان.', 'مشروط']] },
  'research-data': { upload: [['طلب التعديل والمستند المثبت للتغيير', 'إلزامي عند تعديل معلومة موثقة.', 'مشروط'], ['موافقة المشرف', 'ترفع إذا كان التعديل متعلقًا بالرسالة.', 'مشروط']] },
  'medical-exam': { form: ['تحديد نوع الكشف أو طلب العلاج'], upload: [['البطاقة العلاجية', 'ترفع إذا لم تكن مرتبطة بالحساب، وأحضرها للزيارة.', 'مشروط'], ['وصفة أو تقرير طبي سابق', 'مطلوب عند متابعة علاج أو صرف دواء.', 'مشروط']] },
  'health-card': { upload: [['صورة شخصية حديثة', 'ترفع عند الإصدار أو إذا لم تكن محفوظة.', 'مشروط']], form: ['طلب إصدار أو تجديد'] },
  'medical-excuse': { form: ['استكمال طلب الاعتذار الإلكتروني'], upload: [['تقرير طبي رسمي', 'تقرير معتمد ومؤيد للحالة.', 'إلزامي'], ['مستندات العذر الاجتماعي', 'ترفع إذا كان الاعتذار اجتماعيًا.', 'مشروط']] },
  dental: { form: ['تحديد طلب أو موعد الكشف'], upload: [['أشعة أو تقرير سابق', 'اختياري إن توفر، ولا يمنع الحجز.', 'اختياري']] },
  'eye-clinic': { form: ['طلب موعد الكشف'], upload: [['قياس نظر أو تقرير طبي', 'مطلوب عند طلب نظارة أو متابعة علاج.', 'مشروط']] },
  'specialist-clinic': { form: ['تحديد سبب إعادة الكشف أو التخصص المطلوب'], upload: [['إحالة أو تقرير الكشف السابق', 'يرفع إذا كانت الحالة محولة من عيادة أخرى.', 'مشروط']] },
}

const badgeClass = (status) => status === 'إلزامي' ? 'required' : status === 'اختياري' ? 'optional' : 'conditional'

export default function StudentDocumentsPage() {
  const { serviceId, transactionId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const student = location.state?.student || { name: window.sessionStorage.getItem('scq.student.name') || 'الطالب' }
  const transaction = location.state?.transaction
  const requirements = serviceRequirements[transactionId] || {}
  const documents = useMemo(() => [commonId, ...(requirements.upload || []).map(([title, note, status], index) => ({ id: `${transactionId}-doc-${index}`, title, note, status, required: status === 'إلزامي' && title !== 'صورة شخصية حديثة' }))], [requirements, transactionId])
  const cameraTargets = useMemo(() => documents.flatMap((doc) => doc.sides ? doc.sides.map((side, index) => ({ key: `${doc.id}-${index}`, label: `${doc.title} - ${side}` })) : [{ key: doc.id, label: doc.title }]), [documents])
  const [files, setFiles] = useState(() => location.state?.uploadedFiles || {})
  const [cameraTarget, setCameraTarget] = useState(cameraTargets[0]?.key || 'national-id-0')
  const [error, setError] = useState('')
  const [dataDocs, setDataDocs] = useState([])
  const [fields, setFields] = useState(() => location.state?.requestFields || {})
  useEffect(() => {
    let on = true
    resolveService(serviceId, transactionId).then(({ svc }) => on && setDataDocs(svc.required_documents.filter((d) => d.method === 'data'))).catch(() => {})
    return () => { on = false }
  }, [serviceId, transactionId])
  const [success, setSuccess] = useState(false)
  // رفع من الموبايل: QR بيفتح صفحة على الموبايل، والصور بتوصل هنا لوحدها
  const [relay, setRelay] = useState(null)
  const startRelay = async () => {
    setError('')
    try {
      const { token } = await createRelay(cameraTargets)
      setRelay({ token, qr: await relayQrUrl(token), seen: [] })
    } catch (e) { setError(e.message) }
  }
  useEffect(() => {
    if (!relay) return undefined
    const t = setInterval(async () => {
      try {
        const list = await relayList(relay.token)
        const fresh = list.filter((f) => !relay.seen.includes(f.id))
        if (!fresh.length) return
        setRelay((r) => r && { ...r, seen: [...r.seen, ...fresh.map((f) => f.id)] })
        for (const f of fresh) { const file = await relayFile(relay.token, f); setFiles((cur) => ({ ...cur, [f.key]: file })) }
      } catch (e) { if (e.status === 410) { setRelay(null); setError('رابط الموبايل انتهى، اعمل QR جديد.') } }
    }, 3000)
    return () => clearInterval(t)
  }, [relay])

  const addFile = (key, file) => {
    if (!file) return
    if (file.size > 10 * 1024 * 1024) {
      setError('حجم الملف يجب ألا يتجاوز 10 ميجابايت.')
      return
    }
    setError('')
    setSuccess(false)
    setFiles((current) => ({ ...current, [key]: file }))
  }
  const removeFile = (key) => {
    const input = document.getElementById(`upload-${key}`)
    if (input) input.value = ''
    setError('')
    setSuccess(false)
    setFiles((current) => { const next = { ...current }; delete next[key]; return next })
  }
  const requiredFilesComplete = documents.filter((doc) => doc.required).every((doc) => doc.sides ? doc.sides.every((_, side) => files[`${doc.id}-${side}`]) : files[doc.id])
  const uploadCount = Object.keys(files).length

  const handleContinue = () => {
    if (!requiredFilesComplete) {
      setError('ارفع المستندات الإلزامية أولًا، بما فيها وجها بطاقة الرقم القومي.')
      setSuccess(false)
      return
    }
    const missingField = dataDocs.find((d) => d.requirement === 'mandatory' && !String(fields[d.name] || '').trim())
    if (missingField) {
      setError(`اكتب: ${missingField.name}`)
      return
    }
    setError('')
    navigate(`/student/booking/${serviceId}/${transactionId}`, { state: { student, service: location.state?.service, transaction, uploadedFiles: files, requestFields: fields } })
  }

  return <div className="student-documents-page" dir="rtl">
    <Navbar variant="student" userName={student.name} />
    <main className="student-documents-main">
      <BookingSteps currentStep={1} />

      <header className="documents-heading">
        <div className="documents-heading__copy">
          <span><i className="bi bi-folder2-open" /> مستندات المعاملة</span>
          <h1>{transaction?.title || 'رفع المستندات المطلوبة'}</h1>
          <p>ارفع الملفات المطلوبة وتأكد من وضوح المستندات قبل المتابعة.</p>
        </div>
        <div className="documents-heading__meta"><span>الخطوة ٢ من ٤</span><i className="bi bi-folder-check" /></div>
      </header>

      <div className="documents-layout">
        <section className="documents-list" aria-label="قائمة المستندات">
          <div className="documents-list__title"><div><h2>المستندات المطلوبة</h2><p>ارفع الملفات بصيغة PDF أو صورة واضحة</p></div><span className="documents-count">{documents.length} مستند{documents.length === 1 ? '' : 'ات'}</span></div>
          {documents.map((doc) => <article className={`document-card${doc.id === 'national-id' ? ' document-card--identity' : ''}`} key={doc.id}>
            <div className="document-card__header">
              <span className="document-card__icon"><i className={`bi ${doc.id === 'national-id' ? 'bi-person-vcard' : 'bi-file-earmark-arrow-up'}`} /></span>
              <div className="document-card__heading"><h3>{doc.title}</h3><p>{doc.note}</p></div>
              <span className={`document-status document-status--${badgeClass(doc.status)}`}>{doc.status}</span>
            </div>
            <div className={`document-card__uploads${doc.sides ? ' document-card__uploads--sides' : ''}`}>
              {(doc.sides || ['']).map((side, sideIndex) => {
                const key = doc.sides ? `${doc.id}-${sideIndex}` : doc.id
                const file = files[key]
                return <div className={`document-upload${file ? ' has-file' : ''}`} key={key}>
                  <input id={`upload-${key}`} type="file" accept="image/*,.pdf,application/pdf" onChange={(event) => addFile(key, event.target.files?.[0])} />
                  {file ? <div className="document-upload__file"><i className="bi bi-file-earmark-check" /><span><strong>{side || file.name}</strong><small>{file.name} • {(file.size / 1024 / 1024).toFixed(2)} MB</small></span><button type="button" onClick={() => removeFile(key)} aria-label="إزالة الملف"><i className="bi bi-trash3" /></button></div> : <label htmlFor={`upload-${key}`} className="document-upload__prompt"><i className="bi bi-cloud-arrow-up" /><span><strong>{side || 'اضغط لاختيار الملف'}</strong><small>{side ? 'اضغط لاختيار صورة أو PDF' : 'PDF أو JPG أو PNG، حتى 10 ميجابايت'}</small></span><span className="document-upload__browse">اختيار ملف</span></label>}
                </div>
              })}
            </div>
          </article>)}

          {dataDocs.length > 0 && <section className="documents-request-info" aria-label="بيانات الطلب">
            <h2><i className="bi bi-pencil-square" /> بيانات داخل الطلب (تُكتب هنا ولا تحتاج رفع ملف)</h2>
            {dataDocs.map((d) => <label key={d.id} style={{ display: 'grid', gap: 4, marginBlock: 10 }}>
              <span><strong>{d.name}</strong> <small>{d.requirement === 'mandatory' ? '(إلزامي)' : d.requirement === 'conditional' ? '(مشروط)' : '(اختياري)'}</small></span>
              {d.note && <small>{d.note}</small>}
              <input type="text" value={fields[d.name] || ''} onChange={(event) => { setError(''); setFields((current) => ({ ...current, [d.name]: event.target.value })) }} aria-label={d.name} style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid #d9d3f0', font: 'inherit' }} />
            </label>)}
          </section>}

          <section className="documents-request-info">
            <h2><i className="bi bi-info-circle" /> بيانات ومستندات لا تحتاج إلى رفع</h2>
            {[...(requirements.form || []).map((text) => ({ text, kind: 'form', label: 'بيانات بالطلب' })), ...(requirements.system || []).map((text) => ({ text, kind: 'system', label: 'من النظام' }))].length ? <ul>{[...(requirements.form || []).map((text) => ({ text, kind: 'form', label: 'بيانات بالطلب' })), ...(requirements.system || []).map((text) => ({ text, kind: 'system', label: 'من النظام' }))].map((item, index) => <li key={`${item.kind}-${index}`}><span className={`request-info__tag request-info__tag--${item.kind}`}>{item.label}</span>{item.text}</li>)}</ul> : <p>لا توجد بيانات إضافية محددة لهذه المعاملة.</p>}
          </section>
        </section>

        <aside className="documents-sidebar">
          <section className="documents-sidebar__card">
            <h2><i className="bi bi-clipboard2-check" /> متطلبات رفع المستندات</h2>
            <ul className="documents-checklist">
              {documents.map((doc) => {
                const complete = doc.sides ? doc.sides.every((_, side) => files[`${doc.id}-${side}`]) : Boolean(files[doc.id])
                return <li key={doc.id} className={complete ? 'is-complete' : ''}><i className={`bi ${complete ? 'bi-check-circle-fill' : 'bi-circle'}`} /><span><strong>{doc.title}</strong><small>{doc.note}</small></span><b className={`document-status--${badgeClass(doc.status)}`}>{complete ? 'مكتمل' : doc.status}</b></li>
              })}
            </ul>
          </section>
          <section className="documents-sidebar__card documents-scan-card">
            <span className="documents-scan-card__icon"><i className="bi bi-camera-fill" /></span>
            <h2>تصوير المستندات بالموبايل</h2>
            <p>اختاري المستند والوجه المطلوب، ثم افتحي الكاميرا لالتقاط صورة واضحة مباشرة.</p>
            <label className="documents-camera-target" htmlFor="camera-target">المستند المراد تصويره</label>
            <select id="camera-target" className="documents-camera-select" value={cameraTarget} onChange={(event) => setCameraTarget(event.target.value)}>
              {cameraTargets.map((target) => <option value={target.key} key={target.key}>{target.label}</option>)}
            </select>
            <input id="documents-camera-input" className="documents-camera-input" type="file" accept="image/*" capture="environment" onChange={(event) => { addFile(cameraTarget, event.target.files?.[0]); event.target.value = '' }} />
            <label className="documents-camera-button" htmlFor="documents-camera-input"><i className="bi bi-camera" /> افتح الكاميرا</label>
            <small><i className="bi bi-shield-check" /> الصورة هتترفق بالمستند المختار</small>
            <div className="documents-relay">
              {relay ? <>
                <img src={relay.qr} alt="امسح الرمز بموبايلك" />
                <small><i className="bi bi-phone" /> امسح الرمز بكاميرا الموبايل وصوّر المستندات، وهتظهر هنا لوحدها ({relay.seen.length} وصل)</small>
              </> : <button type="button" className="documents-relay__btn" onClick={startRelay}><i className="bi bi-qr-code-scan" /> صوّر من موبايلك بـ QR</button>}
            </div>
          </section>
          <section className="documents-sidebar__card documents-sidebar__card--tips">
            <h2><i className="bi bi-lightbulb" /> نصائح قبل الرفع</h2>
            <ul><li>تأكد أن جميع أطراف المستند ظاهرة بوضوح.</li><li>ارفع ملفًا واحدًا لكل مستند مطلوب.</li><li>المستندات المشروطة ترفع عند انطباق الحالة الموضحة.</li><li>الفواتير والإيصالات التي يصدرها النظام لا تحتاج إلى رفع.</li></ul>
          </section>
          <div className="documents-upload-summary"><span><i className="bi bi-cloud-check" /></span><div><strong>الملفات المضافة</strong><small>{uploadCount} ملف{uploadCount === 1 ? '' : 'ات'}</small></div></div>
        </aside>
      </div>

      {error && <p className="documents-feedback documents-feedback--error" role="alert"><i className="bi bi-exclamation-circle" /> {error}</p>}
      {success && <p className="documents-feedback documents-feedback--success" role="status"><i className="bi bi-check-circle-fill" /> تم استكمال المستندات بنجاح.</p>}

      <div className="documents-selection-bar">
        <div className="documents-selection-bar__summary"><span><i className="bi bi-check-lg" /></span><div><small>الخدمة المحددة الآن</small><strong>{transaction?.title || 'رفع مستندات المعاملة'}</strong></div></div>
        <div className="documents-selection-bar__actions">
          <button type="button" className="documents-back" onClick={() => navigate(`/student/services/${serviceId}/subservices`, { state: { student, service: location.state?.service, transaction } })}><i className="bi bi-arrow-right" /> تعديل الاختيار</button>
          <button type="button" className="documents-continue" onClick={handleContinue}>متابعة للخطوة التالية: تحديد الموعد والوقت <i className="bi bi-arrow-left" /></button>
        </div>
      </div>
    </main>
  </div>
}
