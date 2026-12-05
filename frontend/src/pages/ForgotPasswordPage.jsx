import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import { changePassword as changePasswordApi, forgotPassword, resetPassword as resetPasswordApi } from '../api.js'
import './ForgotPasswordPage.css'

const toLatin = (v) => String(v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '')

function PasswordStrength({ password }) {
  const checks = [
    ['ثمانية أحرف على الأقل', password.length >= 8],
    ['تحتوي على حرف كبير', /[A-Z]/.test(password)],
    ['تحتوي على حرف صغير', /[a-z]/.test(password)],
    ['تحتوي على رقم أو رمز', /[0-9٠-٩!@#$%^&*(),.?":{}|<>]/.test(password)],
  ]
  const score = checks.filter(([, valid]) => valid).length
  const strength = score >= 4 ? 'قوية' : score >= 2 ? 'متوسطة' : password ? 'ضعيفة' : 'لم يتم الإدخال'
  return (
    <div className={`forgot-strength${password ? ` forgot-strength--${score >= 4 ? 'strong' : score >= 2 ? 'medium' : 'weak'}` : ''}`}>
      <div className="forgot-strength__top"><span>مقياس قوة كلمة المرور</span><strong>{strength}</strong></div>
      <div className="forgot-strength__meter" aria-label={`قوة كلمة المرور: ${strength}`}>{checks.map(([label, valid], index) => <i className={index < score ? 'is-active' : ''} key={label} />)}</div>
      <ul>{checks.map(([label, valid]) => <li className={valid ? 'is-valid' : ''} key={label}><i className={`bi ${valid ? 'bi-check-circle-fill' : 'bi-circle'}`} />{label}</li>)}</ul>
    </div>
  )
}

export default function ForgotPasswordPage({ mode = 'student' }) {
  const employee = mode === 'employee'
  const location = useLocation()
  const navigate = useNavigate()
  const returnToProfile = location.state?.returnTo === '/student/profile'
  const returnToEmployeeAccount = location.state?.returnTo === '/employee/account'
  const returnToAccount = returnToProfile || returnToEmployeeAccount
  const changePassword = location.state?.changePassword === true
  const token = new URLSearchParams(location.search).get('token') || ''
  const [step, setStep] = useState(changePassword || token ? 3 : 1)
  const [nationalId, setNationalId] = useState('')
  const [oldPassword, setOldPassword] = useState('')
  const [seconds, setSeconds] = useState(60)
  const [busy, setBusy] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState('')
  const [passwordSaved, setPasswordSaved] = useState(false)
  const [rememberNewPassword, setRememberNewPassword] = useState(true)

  useEffect(() => {
    if (step !== 2 || seconds <= 0) return undefined
    const timer = window.setTimeout(() => setSeconds((current) => current - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [step, seconds])

  const selectMode = (nextMode) => {
    navigate(nextMode === 'employee' ? '/employee/forgot-password' : '/student/forgot-password', )
  }

  const requestLink = async () => {
    const id = toLatin(nationalId)
    if (id.length !== 14) { setErrors({ nid: 'اكتب الرقم القومي كاملًا (١٤ رقمًا).' }); return false }
    setErrors({}); setBusy(true)
    try { await forgotPassword(id); setSeconds(60); setNotice('لو الرقم القومي مسجّل، هيوصل رابط إعادة التعيين على بريدك المسجل.'); return true }
    catch (e) { setErrors({ nid: e.message }); return false }
    finally { setBusy(false) }
  }
  const sendCode = async (event) => { event.preventDefault(); if (await requestLink()) setStep(2) }
  const resendCode = () => { if (seconds <= 0 && !busy) requestLink() }

  const resetPassword = async (event) => {
    event.preventDefault()
    const nextErrors = {}
    if (changePassword && !oldPassword) nextErrors.old = 'اكتب كلمة المرور الحالية.'
    if (password.length < 8) nextErrors.password = 'كلمة المرور لازم تكون ٨ أحرف أو أرقام على الأقل.'
    if (confirmation !== password) nextErrors.confirmation = 'تأكيد كلمة المرور غير مطابق.'
    if (!changePassword && !token) nextErrors.confirmation = 'رابط الاستعادة ناقص. افتح الرابط من الإيميل مرة تانية.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return
    setBusy(true)
    try {
      if (changePassword) await changePasswordApi(oldPassword, password)
      else await resetPasswordApi(token, password)
      setNotice('تم تعيين كلمة مرور جديدة. يمكنك تسجيل الدخول الآن.')
      setPasswordSaved(true)
    } catch (e) { setErrors({ confirmation: e.message }) } finally { setBusy(false) }
  }

  const resendLabel = seconds > 0 ? `إعادة إرسال الرابط بعد ${seconds} ثانية` : 'إعادة إرسال الرابط الآن'

  return (
    <div className={`forgot-page${changePassword ? ' forgot-page--change-password' : ''}`} dir="rtl">
      <Navbar variant="account" backLabel="العودة للرئيسية" backTo={returnToProfile ? '/student/profile' : returnToEmployeeAccount ? '/employee/account' : '/'} />
      <main className={`forgot-main${step === 3 ? ' forgot-main--reset' : ''}${changePassword ? ' forgot-main--change-password' : ''}`}>
        {!changePassword && <div className="forgot-live-badge"><span />بوابة تأمين الحساب واستعادة الوصول لمنظومة الحرم الذكي</div>}
        <section className={`forgot-card${step === 3 ? ' forgot-card--reset' : ''}${changePassword ? ' forgot-card--change-password' : ''}`} aria-labelledby="forgot-title">
          {step < 3 && <nav className="forgot-switch" aria-label="نوع الحساب">
            <button type="button" className={`forgot-switch__tab${employee ? ' is-active' : ''}`} onClick={() => selectMode('employee')}><i className="bi bi-person-workspace" />موظف</button>
            <button type="button" className={`forgot-switch__tab${!employee ? ' is-active' : ''}`} onClick={() => selectMode('student')}><i className="bi bi-mortarboard" />طالب جامعي</button>
          </nav>}
          {step < 3 && <ol className="forgot-steps" aria-label="خطوات استعادة كلمة المرور" dir="ltr">
            {[{ number: 3, label: 'كلمة المرور' }, { number: 2, label: 'رابط الإيميل' }, { number: 1, label: 'الرقم القومي' }].map(({ number, label }) => (
              <li className={step === number ? 'is-current' : step > number ? 'is-complete' : ''} key={number}>
                <span className="forgot-steps__circle">{step > number ? <i className="bi bi-check-lg" /> : number}</span><span>{label}</span>
              </li>
            ))}
          </ol>}

          {step === 1 && <>
            <header className="forgot-heading"><h1 id="forgot-title">استعادة كلمة المرور</h1><p>اكتب رقمك القومي، وهنبعت رابط إعادة التعيين على البريد الإلكتروني المسجّل في حسابك.</p></header>
            <form className="forgot-form" onSubmit={sendCode} noValidate>
              <label className="forgot-field"><span>الرقم القومي</span><span className={`forgot-control${errors.nid ? ' is-invalid' : ''}`}><i className="bi bi-person-vcard" /><input inputMode="numeric" dir="ltr" maxLength={14} value={nationalId} onChange={(event) => { setNationalId(toLatin(event.target.value)); setErrors({}) }} placeholder="14 رقم" autoComplete="off" /></span>{errors.nid && <small className="forgot-error" role="alert">{errors.nid}</small>}</label>
              <button className="forgot-submit" type="submit" disabled={busy}><span>إرسال رابط الاستعادة</span><i className="bi bi-arrow-left" /></button>
            </form>
          </>}

          {step === 2 && <>
            <header className="forgot-heading"><h1 id="forgot-title">راجع بريدك الإلكتروني</h1><p>{notice || 'لو الرقم القومي مسجّل، هيوصل رابط إعادة التعيين على بريدك المسجل.'} الرابط صالح لمدة محدودة، افتحه وهتكتب كلمة المرور الجديدة.</p></header>
            <p className="forgot-success"><i className="bi bi-envelope-check-fill" />تم إرسال الطلب. لو ما وصلش الإيميل راجع مجلد الرسائل غير المرغوبة.</p>
            <div className="forgot-form">
              {errors.nid && <small className="forgot-error" role="alert">{errors.nid}</small>}
              <button className="forgot-resend" type="button" disabled={seconds > 0 || busy} onClick={resendCode}>{resendLabel}</button>
            </div>
          </>}

          {step === 3 && <>
            {!changePassword && <div className="forgot-verified-badge"><i className="bi bi-check-circle-fill" /> تم فتح رابط الاستعادة</div>}
            <div className="forgot-reset-icon"><i className="bi bi-arrow-counterclockwise" /><span><i className="bi bi-check-lg" /></span></div>
            <header className="forgot-heading forgot-heading--reset"><h1 id="forgot-title">تعيين كلمة المرور الجديدة</h1><p>{changePassword ? 'أدخل كلمة مرور قوية لتأمين حسابك في منظومة الانتظار الذكي بجامعة المنصورة.' : 'أدخل كلمة مرور قوية وجديدة لحسابك في منظومة الانتظار الرقمية بجامعة المنصورة.'}</p></header>
            {!changePassword && <ol className="forgot-steps forgot-steps--reset" aria-label="خطوات استعادة كلمة المرور" dir="ltr">
              {[{ number: 3, label: 'كلمة المرور' }, { number: 2, label: 'رابط الإيميل' }, { number: 1, label: 'الرقم القومي' }].map(({ number, label }) => (
                <li className={step === number ? 'is-current' : step > number ? 'is-complete' : ''} key={number}>
                  <span className="forgot-steps__circle">{step > number ? <i className="bi bi-check-lg" /> : number}</span><span>{label}</span>
                </li>
              ))}
            </ol>}
            <form className="forgot-form forgot-form--reset" onSubmit={resetPassword} noValidate>
              {changePassword && <label className="forgot-field"><span>كلمة المرور الحالية</span><span className={`forgot-control${errors.old ? ' is-invalid' : ''}`}><i className="bi bi-lock" /><input type={showPassword ? 'text' : 'password'} value={oldPassword} onChange={(event) => { setOldPassword(event.target.value); setErrors({}) }} autoComplete="current-password" placeholder="كلمة المرور الحالية" /></span>{errors.old && <small className="forgot-error" role="alert">{errors.old}</small>}</label>}
              <label className="forgot-field"><span className="forgot-field__label-row"><span>كلمة المرور الجديدة</span><small>إرشادية</small></span><span className={`forgot-control${errors.password ? ' is-invalid' : ''}`}><i className="bi bi-key" /><input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => { setPassword(event.target.value); setErrors({}) }} autoComplete="new-password" placeholder="••••••••••" /><button type="button" className="forgot-password-toggle" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}><i className={`bi ${showPassword ? 'bi-eye-slash' : 'bi-eye'}`} /></button></span>{errors.password && <small className="forgot-error" role="alert">{errors.password}</small>}</label>
              <PasswordStrength password={password} />
              <label className="forgot-field"><span>تأكيد كلمة المرور</span><span className={`forgot-control${errors.confirmation ? ' is-invalid' : ''}`}><i className="bi bi-shield-lock" /><input type={showPassword ? 'text' : 'password'} value={confirmation} onChange={(event) => { setConfirmation(event.target.value); setErrors({}) }} autoComplete="new-password" placeholder="أعد كتابة كلمة المرور" /></span>{errors.confirmation && <small className="forgot-error" role="alert">{errors.confirmation}</small>}</label>
              <label className="forgot-remember"><input type="checkbox" checked={rememberNewPassword} onChange={(event) => setRememberNewPassword(event.target.checked)} /><span>{changePassword ? 'تسجيل الخروج من جميع الأجهزة النشطة الأخرى (موصى به لحماية الحساب)' : 'تسجيل الخروج من جميع الجلسات الأخرى (موصى به لحماية الحساب)'}</span></label>
              <button className="forgot-submit" type="submit" disabled={busy}><span>{changePassword ? 'حفظ كلمة المرور' : 'حفظ كلمة المرور والدخول للمنظومة'}</span><i className="bi bi-arrow-left" /></button>
            </form>
          </>}

          {!changePassword && <><div className="forgot-divider" />
          <p className="forgot-login-link">{step === 3 ? <Link to={returnToProfile ? '/student/profile' : returnToEmployeeAccount ? '/employee/account' : employee ? '/employee/login' : '/student/login'}>{returnToProfile ? 'العودة لحساب الطالب' : returnToEmployeeAccount ? 'العودة لملف الموظف' : 'العودة لتسجيل الدخول'} <i className="bi bi-arrow-left" /></Link> : <>تتذكر كلمة المرور؟ <Link to={employee ? '/employee/login' : '/student/login'}>تسجيل الدخول</Link></>}</p></>}
        </section>
        {passwordSaved && <div className="forgot-success-overlay">
          <section className="forgot-success-modal" role="dialog" aria-modal="true" aria-labelledby="password-success-title">
            <span className="forgot-success-modal__icon"><i className="bi bi-check-lg" /></span>
            <h2 id="password-success-title">تم تعيين كلمة المرور بنجاح</h2>
            <p>يمكنك الآن تسجيل الدخول إلى حسابك باستخدام كلمة المرور الجديدة بأمان.</p>
            <Link className="forgot-success-modal__primary" to={returnToProfile ? '/student/profile' : returnToEmployeeAccount ? '/employee/account' : employee ? '/employee/login' : '/student/login'}>{returnToProfile ? 'العودة لحساب الطالب' : returnToEmployeeAccount ? 'العودة لملف الموظف' : 'العودة لتسجيل الدخول'}</Link>
            {!returnToAccount && <Link className="forgot-success-modal__secondary" to="/">العودة للرئيسية</Link>}
          </section>
        </div>}
      </main>
    </div>
  )
}
