import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import { loadCatalog, normalizeDigits, registerStaff, registerStudent } from '../api.js'
import './AccountCreationPage.css'

const studentFields = [
  { name: 'الاسم رباعي (كما في البطاقة أو الكارنيه)', placeholder: 'مثال: أحمد محمد علي إبراهيم', icon: 'bi-person', wide: true, required: true },
  { name: 'الكود الجامعي', placeholder: 'مثال: 2024001', icon: 'bi-upc-scan', required: true },
  { name: 'الرقم القومي (14 رقم)', placeholder: 'أدخل الـ 14 رقم', icon: 'bi-card-heading', required: true },
  { name: 'البريد الإلكتروني', placeholder: 'example@gmail.com', icon: 'bi-envelope', type: 'email', required: true },
  { name: 'القسم الأكاديمي', placeholder: 'تكنولوجيا التعليم والحاسب الآلي', icon: 'bi-building', select: ['تكنولوجيا التعليم والحاسب الآلي', 'الإعلام التربوي', 'التربية الفنية', 'الاقتصاد المنزلي'], required: true },
  { name: 'الفرقة الدراسية', placeholder: 'الفرقة الأولى (المستجد)', icon: 'bi-calendar3', select: ['الفرقة الأولى (المستجد)', 'الفرقة الثانية', 'الفرقة الثالثة', 'الفرقة الرابعة'], required: true },
  { name: 'كلمة المرور', placeholder: '••••••••', icon: 'bi-lock', type: 'password', password: true, required: true },
  { name: 'تأكيد كلمة المرور', placeholder: '••••••••', icon: 'bi-shield-check', type: 'password', password: true, required: true },
]

const employeeFields = [
  { name: 'الاسم رباعي (مطابق لمستندات التعيين)', placeholder: 'مثال: أحمد عبد الله محمود إبراهيم', icon: 'bi-person', wide: true, required: true },
  { name: 'الرقم القومي (14 رقم)', placeholder: 'أدخل الـ 14 رقم', icon: 'bi-card-heading', required: true },
  { name: 'الرقم الوظيفي / الكود المؤسسي', placeholder: 'مثال: 58249', icon: 'bi-upc-scan', required: true },
  { name: 'البريد الإلكتروني', placeholder: 'example@gmail.com', icon: 'bi-envelope', type: 'email', required: true },
  { name: 'المسمى الوظيفي', placeholder: 'مثال: أخصائي شؤون طلاب، مراجع إداري', icon: 'bi-briefcase', required: true },
  { name: 'الإدارة / الشباك التابع له', placeholder: 'اختر الشباك أو الإدارة المعنية...', icon: 'bi-building', select: ['شؤون الطلاب', 'الخزينة', 'المكتبة', 'رعاية الشباب'], required: true },
  { name: 'كلمة المرور', placeholder: '••••••••', icon: 'bi-lock', type: 'password', password: true, required: true },
  { name: 'تأكيد كلمة المرور', placeholder: '••••••••', icon: 'bi-shield-check', type: 'password', password: true, required: true },
]

function FormField({ field, value, error, onChange, onBlur }) {
  const [showPassword, setShowPassword] = useState(false)
  const inputType = field.password ? (showPassword ? 'text' : 'password') : (field.type || 'text')
  const errorId = `field-error-${field.name.replaceAll(' ', '-')}`
  return (
    <label className={`registration-field${field.wide ? ' registration-field--wide' : ''}`}>
      <span className="registration-field__label">{field.name}</span>
      <span className={`registration-control${field.select ? ' registration-control--select' : ''}${error ? ' registration-control--invalid' : ''}`}>
        <i className={`bi ${field.icon} registration-control__icon`} aria-hidden="true" />
        {field.select ? (
          <select value={value} onChange={onChange} onBlur={onBlur} aria-label={field.name} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}>
            <option value="" disabled>{field.placeholder}</option>
            {field.select.map((option) => <option key={option}>{option}</option>)}
          </select>
        ) : (
          <input type={inputType} value={value} onChange={onChange} onBlur={onBlur} placeholder={field.placeholder} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} />
        )}
        {field.password && (
          <button className="registration-control__toggle" type="button" onClick={() => setShowPassword((shown) => !shown)} aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>
            <i className={`bi ${showPassword ? 'bi-eye-slash' : 'bi-eye'}`} aria-hidden="true" />
          </button>
        )}
      </span>
      {error && <small className="registration-field__error" id={errorId} role="alert">{error}</small>}
    </label>
  )
}

function StudentSidePanel() {
  return (
    <aside className="registration-side registration-side--student">
      <div className="registration-side__top">
        <span className="registration-side__eyebrow">نظام الانتظار الأكاديمي الرقمي</span>
        <span className="registration-side__badge"><i className="bi bi-mortarboard-fill" /> بوابة الطالب</span>
      </div>
      <div className="registration-side__copy">
        <h2>حسابك الجامعي،<br /><span>طابورك بقى في جيبك.</span></h2>
        <p>أنشئ حسابك مرة واحدة للاستفادة من حجز تذاكر شؤون الطلاب والخزينة والأقسام العلمية، مع تتبع حي لأوقات الانتظار الفعلي.</p>
      </div>
      <div className="registration-side__feature-card">
        <h3><span>مميزات حساب الطالب</span><i /></h3>
        <ul>
          <li><span>حجز تذكرة رقمية برقم QR دون التواجد داخل الكلية مبكراً</span><i className="bi bi-check-circle-fill" /></li>
          <li><span>تنبيهات فورية قبل ما ييجي دورك، في أي وقت وأي مكان</span><i className="bi bi-check-circle-fill" /></li>
          <li><span>ربط ومتابعة بياناتك ببوابة جامعة المنصورة</span><i className="bi bi-check-circle-fill" /></li>
        </ul>
      </div>
      <div className="registration-side__status"><span>بوابة الطالب</span><span><i /> متصلة بالمنظومة الجامعية</span></div>
    </aside>
  )
}

function EmployeeSidePanel() {
  return (
    <aside className="registration-side registration-side--employee">
      <div className="registration-side__top">
        <span className="registration-side__eyebrow registration-side__eyebrow--code">SCQ-STAFF-V2</span>
        <span className="registration-side__badge"><i className="bi bi-arrow-repeat" /> بوابة الموظفين والإدارة</span>
      </div>
      <div className="registration-side__copy">
        <small>// كفاءة تشغيلية بلا تأخير</small>
        <h2>تنظيم شباكك،<br /><span>أسرع وأدق.</span></h2>
        <p>استقبل تذاكر المراجعين لحظياً، أدر حركة تدفق الطلاب بضغطة زر واحدة، وراقب مؤشرات سرعة الخدمة بدقة عبر منصة متكاملة مخصصة للجهاز الإداري.</p>
      </div>
      <div className="registration-side__feature-card">
        <h3><span>لوحة الشباك المباشرة</span><i /></h3>
        <ul>
          <li><span>إشعارات حية ومسبقة بأعداد المنتظرين</span><i className="bi bi-bell" /></li>
          <li><span>تقليص زمن إنجاز المعاملات بنسبة تتجاوز ٦٠٪</span><i className="bi bi-speedometer2" /></li>
        </ul>
        <div className="registration-ticket"><small>رقم الشباك الحالي</small><strong>A-025</strong><span>نشط الآن</span></div>
      </div>
      <div className="registration-side__status"><span>كلية التربية النوعية</span><span><i /> النظام يعمل</span></div>
    </aside>
  )
}

export default function AccountCreationPage({ mode = 'student' }) {
  const navigate = useNavigate()
  const isEmployee = mode === 'employee'
  const [departments, setDepartments] = useState([])
  const [serverError, setServerError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (isEmployee) loadCatalog().then(setDepartments).catch(() => {}) }, [isEmployee])
  const fields = isEmployee
    ? employeeFields.map((f) => (f.name.startsWith('الإدارة') && departments.length ? { ...f, select: departments.map((d) => d.name) } : f))
    : studentFields
  const pageTitle = isEmployee ? 'إنشاء حساب موظف' : 'إنشاء حساب طالب'
  const submitText = isEmployee ? 'إنشاء الحساب واعتماد الشباك' : 'إنشاء الحساب وتفعيل التذكرة'
  // مسودة الفورم (من غير الباسورد) علشان لما الطالب يفتح سياسة الاستخدام ويرجع يلاقي بياناته
  const draftKey = `scq.register-draft.${isEmployee ? 'employee' : 'student'}`
  const [values, setValues] = useState(() => { try { return JSON.parse(sessionStorage.getItem(draftKey) || '{}') } catch { return {} } })
  useEffect(() => {
    try { sessionStorage.setItem(draftKey, JSON.stringify(Object.fromEntries(Object.entries(values).filter(([k]) => !k.includes('كلمة المرور'))))) } catch { /* ignore */ }
  }, [values, draftKey])
  const [errors, setErrors] = useState({})
  const [touched, setTouched] = useState({})
  const [submitted, setSubmitted] = useState(false)
  const [acceptedPolicy, setAcceptedPolicy] = useState(false)

  const validateField = (field, value, allValues = values) => {
    const text = String(value ?? '').trim()
    if (!text) return 'هذا الحقل مطلوب.'
    if (field.name.includes('الرقم القومي')) {
      const digits = text.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
      if (!/^\d+$/.test(digits)) return 'اكتب الرقم القومي بالأرقام فقط.'
      if (digits.length !== 14) return 'الرقم القومي لازم يتكوّن من ١٤ رقم.'
    }
    if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return 'اكتب بريدًا إلكترونيًا صحيحًا.'
    if (field.name.includes('الاسم رباعي') && text.split(/\s+/).length < 4) return 'اكتب الاسم رباعي كما هو في البطاقة أو الكارنيه.'
    if (field.name.includes('الرقم الوظيفي') && text.length < 3) return 'اكتب رقمًا وظيفيًا صحيحًا (٣ أحرف أو أرقام على الأقل).'
    if (field.name === 'كلمة المرور' && text.length < 8) return 'كلمة المرور لازم تكون ٨ أحرف أو أرقام على الأقل.'
    if (field.name === 'تأكيد كلمة المرور' && text !== allValues['كلمة المرور']) return 'تأكيد كلمة المرور غير مطابق.'
    return ''
  }

  const updateField = (field, value) => {
    const nextValues = { ...values, [field.name]: value }
    setValues(nextValues)
    if (touched[field.name] || submitted) {
      setErrors((current) => ({ ...current, [field.name]: validateField(field, value, nextValues) }))
      if (field.name === 'كلمة المرور' && (touched['تأكيد كلمة المرور'] || submitted)) {
        const confirmation = fields.find((item) => item.name === 'تأكيد كلمة المرور')
        setErrors((current) => ({ ...current, [field.name]: validateField(field, value, nextValues), 'تأكيد كلمة المرور': validateField(confirmation, nextValues['تأكيد كلمة المرور'], nextValues) }))
      }
    }
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    setSubmitted(true)
    setTouched(Object.fromEntries(fields.map((field) => [field.name, true])))
    const nextErrors = Object.fromEntries(fields.map((field) => [field.name, validateField(field, values[field.name])]).filter(([, message]) => message))
    if (!acceptedPolicy) nextErrors.policy = 'يجب الموافقة على سياسة الاستخدام لإكمال التسجيل.'
    setErrors(nextErrors)
    if (!acceptedPolicy || Object.keys(nextErrors).length) return
    setBusy(true); setServerError('')
    const v = values
    const run = isEmployee
      ? registerStaff({
          name: v['الاسم رباعي (مطابق لمستندات التعيين)'].trim(), nationalId: v['الرقم القومي (14 رقم)'], jobCode: v['الرقم الوظيفي / الكود المؤسسي'].trim(),
          email: v['البريد الإلكتروني'].trim(), password: v['كلمة المرور'], confirm: v['تأكيد كلمة المرور'], jobTitle: v['المسمى الوظيفي'].trim(),
          departmentId: departments.find((d) => d.name === v['الإدارة / الشباك التابع له'])?.id,
        }).then((r) => { try { sessionStorage.removeItem(draftKey) } catch { /* ignore */ } return r }).then((r) => (r.pending ? navigate('/employee/login', { state: { notice: r.detail } }) : navigate('/employee/home', { state: { employee: r } })))
      : registerStudent({
          code: v['الكود الجامعي'], nationalId: v['الرقم القومي (14 رقم)'], email: v['البريد الإلكتروني'].trim(), password: v['كلمة المرور'], confirm: v['تأكيد كلمة المرور'],
          division: v['القسم الأكاديمي'], academicYear: studentFields.find((f) => f.name === 'الفرقة الدراسية').select.indexOf(v['الفرقة الدراسية']) + 1,
        }).then((profile) => { try { sessionStorage.removeItem(draftKey) } catch { /* ignore */ } return profile }).then((profile) => navigate('/student/home', { state: { student: profile, hasActiveTicket: false } }))
    run.catch((e) => setServerError(e.message || 'تعذّر إنشاء الحساب')).finally(() => setBusy(false))
  }

  return (
    <div className={`registration-page registration-page--${mode}`} dir="rtl">
      <Navbar variant="account" />
      <main className="registration-main">
        <div className={`registration-live-badge${isEmployee ? ' registration-live-badge--staff' : ''}`}>
          {isEmployee && <span className="registration-live-badge__live">مباشر</span>}
          <span className="registration-live-badge__dot" />
          <strong>{isEmployee ? 'بوابة موظفي الحرم الذكي لإدارة ومتابعة شبابيك الخدمة' : 'بوابة الطلاب الذكية لحجز ومتابعة الطوابير'}</strong>
        </div>
        <section className="registration-card" aria-label={pageTitle}>
          {isEmployee ? <EmployeeSidePanel /> : <StudentSidePanel />}
          <div className="registration-form-panel">
            <nav className="registration-switch" aria-label="نوع الحساب">
              <Link className={`registration-switch__tab${isEmployee ? ' is-active' : ''}`} to="/employee/register"><i className="bi bi-person-workspace" /> موظف</Link>
              <Link className={`registration-switch__tab${!isEmployee ? ' is-active' : ''}`} to="/student/account"><i className="bi bi-mortarboard" /> طالب جامعي</Link>
            </nav>
            <div className="registration-form-heading">
              <h1>{pageTitle}</h1>
              <p>{isEmployee ? 'سجّل بياناتك الوظيفية لإدارة وتشغيل شباك الخدمة واستقبال طلبات المراجعين بكلية التربية النوعية.' : 'سجّل بياناتك الأكاديمية لحجز تذكرتك الذكية، ومتابعة شباك الخدمة دون الوقوف في طابور.'}</p>
            </div>
            <form className="registration-form" onSubmit={handleSubmit} noValidate>
              <div className="registration-fields">
                {fields.map((field) => <FormField field={field} key={field.name} value={values[field.name] ?? ''} error={errors[field.name]} onChange={(event) => updateField(field, event.target.value)} onBlur={() => {
                  setTouched((current) => ({ ...current, [field.name]: true }))
                  setErrors((current) => ({ ...current, [field.name]: validateField(field, values[field.name]) }))
                }} />)}
              </div>
              <div className="registration-policy">
                <input type="checkbox" checked={acceptedPolicy} onChange={(event) => {
                  setAcceptedPolicy(event.target.checked)
                  if (event.target.checked) setErrors((current) => ({ ...current, policy: '' }))
                  else if (submitted) setErrors((current) => ({ ...current, policy: 'يجب الموافقة على سياسة الاستخدام لإكمال التسجيل.' }))
                }} aria-label="أقر بصحة البيانات وأوافق على السياسة" aria-invalid={Boolean(errors.policy)} />
                <span>أقر بصحة البيانات المسجلة وأوافق على <Link to="/policies" state={{ from: isEmployee ? '/employee/register' : '/student/account' }}>سياسة الاستخدام واللوائح الإدارية</Link> لمنظومة الحرم الذكي بجامعة المنصورة.</span>
              </div>
              {errors.policy && <small className="registration-policy__error" role="alert">{errors.policy}</small>}
              {serverError && <small className="registration-policy__error" role="alert">{serverError}</small>}
              <button className="registration-submit" type="submit" disabled={busy}>
                <span>{submitText}</span>
                <i className="bi bi-arrow-left" aria-hidden="true" />
              </button>
            </form>
          </div>
        </section>
      </main>
    </div>
  )
}


