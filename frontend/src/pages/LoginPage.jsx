import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import { login, currentTicket, ApiError } from '../api.js'
import './LoginPage.css'

function LoginSidePanel({ employee }) {
  return (
    <aside className={`login-side${employee ? ' login-side--employee' : ''}`}>
      <span className="login-side__badge"><i className={`bi ${employee ? 'bi-building-fill-gear' : 'bi-mortarboard-fill'}`} />{employee ? 'بوابة الموظفين والإدارة' : 'نظام الانتظار الأكاديمي الرقمي'}</span>
      <div className="login-side__intro">
        <h2>{employee ? <>تنظيم شباكك،<br /><span>أسرع وأدق.</span></> : <>دورك في الكلية،<br /><span>بقى أذكى وأسهل.</span></>}</h2>
        <p>{employee ? 'سجّل دخولك لمتابعة طوابير شباك الخدمة، ومناوبة الأدوار، وإدارة حركة المراجعين والطلبات بكل سلاسة.' : 'سجّل دخولك لمتابعة تذكرتك الرقمية في شؤون الطلاب، الخزينة أو الأقسام العلمية، وتابع وقت الانتظار المتبقي دون الوقوف في طوابير.'}</p>
      </div>
      <div className="login-side__ticket">
        <div className="login-side__ticket-head"><span><i className={`bi ${employee ? 'bi-check-circle-fill' : 'bi-bell-fill'}`} /></span><div><small>{employee ? 'لوحة الشباك المباشرة' : 'تذكرتك الرقمية المباشرة'}</small><strong>{employee ? 'شؤون الطلاب • شباك رقم ٢' : 'شؤون الطلاب • تجديد القيد'}</strong></div></div>
        <div className="login-side__ticket-number"><small>{employee ? 'الدور التالي جاهز للنداء' : 'رقم دورك الآن'}</small><strong>{employee ? 'A — 025' : 'A — 024'}</strong><span>{employee ? 'متاح لاستقبال الطلبات' : 'ترتيبك في الدور: رقم ٤'}</span></div>
        <div className="login-side__ticket-time">{employee ? 'بوابة الخدمة متصلة الآن' : 'وقت الانتظار المتوقع: ١٢–١٨ دقيقة'}</div>
      </div>
      <div className="login-side__status"><span>{employee ? 'متصل بالمنظومة المركزية • جامعة المنصورة' : 'خدمة متصلة طوال ساعات العمل'}</span><i /></div>
    </aside>
  )
}

export default function LoginPage({ mode = 'student' }) {
  const navigate = useNavigate()
  const employee = mode === 'employee'
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(false)
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const submitLogin = (event) => {
    event.preventDefault()
    const nextErrors = {}
    if (!identifier.trim()) nextErrors.identifier = employee ? 'اكتب الرقم القومي أو البريد الإلكتروني.' : 'اكتب الرقم القومي أو البريد الإلكتروني.'
    else if (identifier.includes('@') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier.trim())) nextErrors.identifier = 'اكتب بريدًا إلكترونيًا صحيحًا.'
    if (!password) nextErrors.password = 'اكتب كلمة المرور.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return setNotice('')
    setBusy(true); setNotice('')
    login(identifier.trim(), password, remember).then(async (profile) => {
      if (employee ? profile.role === 'student' : profile.role !== 'student') {
        setErrors({ identifier: employee ? 'هذا حساب طالب. استخدم تبويب «طالب جامعي».' : 'هذا حساب موظف. استخدم تبويب «موظف».' })
        return
      }
      if (!employee) {
        let activeTicket = null
        try { activeTicket = await currentTicket() } catch { activeTicket = null }
        navigate('/student/home', { state: { student: profile, activeTicket, hasActiveTicket: Boolean(activeTicket) } })
      } else navigate(profile.role === 'admin' ? '/admin/import' : '/employee/home', { state: { employee: profile } })
    }).catch((e) => { setErrors({ password: ' ' }); setNotice(e instanceof ApiError ? e.message : 'تعذّر تسجيل الدخول') }).finally(() => setBusy(false))
  }

  return (
    <div className="login-page" dir="rtl">
      <Navbar variant="account" />
      <main className="login-main">
        <div className="login-live-badge"><span />{employee ? 'بوابة موظفي الحرم الذكي لإدارة ومتابعة شبابيك الخدمة' : 'بوابة الطلاب الذكية لحجز ومتابعة الطوابير'}</div>
        <section className="login-card" aria-label={employee ? 'تسجيل دخول الموظفين' : 'تسجيل دخول الطلاب'}>
          <div className="login-form-panel">
            <nav className="login-switch" aria-label="نوع الحساب">
              <Link className={`login-switch__tab${employee ? ' is-active' : ''}`} to="/employee/login"><i className="bi bi-person-workspace" />موظف</Link>
              <Link className={`login-switch__tab${!employee ? ' is-active' : ''}`} to="/student/login"><i className="bi bi-mortarboard" />طالب جامعي</Link>
            </nav>
            <header className="login-heading">
              <h1>تسجيل الدخول</h1>
              <p>{employee ? 'مرحباً بك، سجّل دخولك لإدارة شباك الخدمة ومتابعة حركة المراجعين.' : 'أهلاً بك مجدداً! أدخل بيانات حسابك للوصول إلى لوحة المواعيد والانتظار.'}</p>
            </header>
            <form className="login-form" onSubmit={submitLogin} noValidate>
              <label className="login-field">
                <span>{employee ? 'الرقم القومي أو البريد الإلكتروني' : 'الرقم القومي أو البريد الإلكتروني'}</span>
                <span className={`login-control${errors.identifier ? ' is-invalid' : ''}`}>
                  <i className="bi bi-person" aria-hidden="true" />
                  <input value={identifier} onChange={(event) => { setIdentifier(event.target.value); setErrors((current) => ({ ...current, identifier: '' })); setNotice('') }} placeholder={employee ? 'أدخل الرقم القومي (١٤ رقم) أو البريد' : 'أدخل الرقم القومي (١٤ رقم) أو البريد'} autoComplete="username" aria-invalid={Boolean(errors.identifier)} />
                </span>
                {errors.identifier && <small className="login-error" role="alert">{errors.identifier}</small>}
              </label>
              <label className="login-field">
                <span className="login-field__row"><span>كلمة المرور</span><Link className="login-forgot" to={employee ? '/employee/forgot-password' : '/student/forgot-password'} state={{ email: identifier }}>نسيت كلمة المرور؟</Link></span>
                <span className={`login-control${errors.password ? ' is-invalid' : ''}`}>
                  <i className="bi bi-lock" aria-hidden="true" />
                  <input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => { setPassword(event.target.value); setErrors((current) => ({ ...current, password: '' })); setNotice('') }} placeholder="••••••••" autoComplete="current-password" aria-invalid={Boolean(errors.password)} />
                  <button type="button" className="login-password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}><i className={`bi ${showPassword ? 'bi-eye-slash' : 'bi-eye'}`} /></button>
                </span>
                {errors.password && <small className="login-error" role="alert">{errors.password}</small>}
              </label>
              <label className="login-remember"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /><span>تذكر تسجيل دخولي على هذا المتصفح</span></label>
              {notice && <p className={`login-notice${Object.keys(errors).length ? ' login-notice--error' : ''}`} role="status">{notice}</p>}
              <button className="login-submit" type="submit" disabled={busy}><span>{employee ? 'تسجيل الدخول كموظف' : 'تسجيل الدخول'}</span><i className="bi bi-arrow-left" aria-hidden="true" /></button>
            </form>
            <p className="login-register">{employee ? 'موظف جديد في المنظومة؟' : 'مستجد أو غير مسجل في المنظومة؟'} <Link to={employee ? '/employee/register' : '/student/account'}>{employee ? 'إنشاء حساب موظف جديد' : 'إنشاء حساب طالب جديد'}</Link></p>
          </div>
          <LoginSidePanel employee={employee} />
        </section>
      </main>
    </div>
  )
}

