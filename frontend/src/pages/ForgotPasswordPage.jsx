import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import './ForgotPasswordPage.css'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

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
  const initialEmail = emailPattern.test(location.state?.email || '') ? location.state.email : ''
  const [step, setStep] = useState(changePassword ? 3 : initialEmail ? 2 : 1)
  const [email, setEmail] = useState(initialEmail)
  const [code, setCode] = useState(Array(6).fill(''))
  const [seconds, setSeconds] = useState(53)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState('')
  const [verifiedToast, setVerifiedToast] = useState(false)
  const [errorToast, setErrorToast] = useState(false)
  const [passwordSaved, setPasswordSaved] = useState(false)
  const [rememberNewPassword, setRememberNewPassword] = useState(true)
  const codeRefs = useRef([])

  useEffect(() => {
    if (step !== 2 || seconds <= 0) return undefined
    const timer = window.setTimeout(() => setSeconds((current) => current - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [step, seconds])

  useEffect(() => {
    if (!verifiedToast) return undefined
    const timer = window.setTimeout(() => {
      setVerifiedToast(false)
      setStep(3)
    }, 3000)
    return () => window.clearTimeout(timer)
  }, [verifiedToast])

  useEffect(() => {
    if (!errorToast) return undefined
    const timer = window.setTimeout(() => setErrorToast(false), 3000)
    return () => window.clearTimeout(timer)
  }, [errorToast])

  const selectMode = (nextMode) => {
    navigate(nextMode === 'employee' ? '/employee/forgot-password' : '/student/forgot-password', { state: { email } })
  }

  const sendCode = (event) => {
    event.preventDefault()
    if (!emailPattern.test(email.trim())) {
      setErrors({ email: 'اكتب بريدًا إلكترونيًا صحيحًا لاستلام رمز التحقق.' })
      return
    }
    setErrors({})
    setStep(2)
    setSeconds(53)
    setNotice('تم إرسال رمز التحقق (OTP) إلى بريدك بنجاح.')
  }

  const resendCode = (force = false) => {
    if (seconds > 0 && !force) return
    if (!emailPattern.test(email.trim())) {
      setErrors({ email: 'اكتب بريدًا إلكترونيًا صحيحًا.' })
      setNotice('')
      return
    }
    setSeconds(53)
    setNotice('تم إعادة إرسال رمز التحقق (OTP) إلى بريدك بنجاح.')
    setErrors({})
    setCode(Array(6).fill(''))
    codeRefs.current[0]?.focus()
  }

  const updateCode = (index, rawValue) => {
    const digits = rawValue.replace(/\D/g, '').slice(-1)
    const nextCode = [...code]
    nextCode[index] = digits
    setCode(nextCode)
    setErrorToast(false)
    setErrors((current) => ({ ...current, code: '' }))
    if (digits && index < 5) codeRefs.current[index + 1]?.focus()
  }

  const handleCodeKeyDown = (index, event) => {
    if (event.key === 'Backspace' && !code[index] && index > 0) codeRefs.current[index - 1]?.focus()
    if (event.key === 'ArrowRight' && index > 0) codeRefs.current[index - 1]?.focus()
    if (event.key === 'ArrowLeft' && index < 5) codeRefs.current[index + 1]?.focus()
  }

  const pasteCode = (event) => {
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    if (!pasted) return
    event.preventDefault()
    setCode(Array.from({ length: 6 }, (_, index) => pasted[index] || ''))
    setErrorToast(false)
    codeRefs.current[Math.min(pasted.length, 5)]?.focus()
    setErrors((current) => ({ ...current, code: '' }))
  }

  const verifyCode = (event) => {
    event.preventDefault()
    if (code.join('').length !== 6) {
      setErrors({ code: 'أدخل رمز التحقق المكوّن من ٦ أرقام كاملًا.' })
      setErrorToast(true)
      return
    }
    if (code.join('') !== '123456') {
      setErrors({ code: 'رمز التحقق غير صحيح. راجع الرمز وحاول مرة أخرى.' })
      setErrorToast(true)
      return
    }
    setErrors({})
    setErrorToast(false)
    setVerifiedToast(true)
    setNotice('')
  }

  const resetPassword = (event) => {
    event.preventDefault()
    const nextErrors = {}
    if (password.length < 8) nextErrors.password = 'كلمة المرور لازم تكون ٨ أحرف أو أرقام على الأقل.'
    if (confirmation !== password) nextErrors.confirmation = 'تأكيد كلمة المرور غير مطابق.'
    setErrors(nextErrors)
    if (!Object.keys(nextErrors).length) {
      setNotice('تم تعيين كلمة مرور جديدة. يمكنك تسجيل الدخول الآن.')
      setPasswordSaved(true)
    }
  }

  const resendLabel = seconds > 0 ? `إعادة إرسال الرمز بعد ${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')} ثانية` : 'إعادة إرسال الرمز الآن'

  return (
    <div className={`forgot-page${changePassword ? ' forgot-page--change-password' : ''}`} dir="rtl">
      <Navbar variant="account" backLabel="العودة للرئيسية" backTo={returnToProfile ? '/student/profile' : returnToEmployeeAccount ? '/employee/account' : '/'} />
      <main className={`forgot-main${step === 3 ? ' forgot-main--reset' : ''}${changePassword ? ' forgot-main--change-password' : ''}`}>
        {!changePassword && <div className="forgot-live-badge"><span />بوابة تأمين الحساب واستعادة الوصول لمنظومة الحرم الذكي</div>}
          {verifiedToast && <div className="forgot-toast" role="status"><i className="bi bi-check-lg" /><span><strong>تم التحقق بنجاح</strong><small>رمز التحقق صحيح، يمكنك تعيين كلمة المرور الجديدة.</small></span><button type="button" onClick={() => setVerifiedToast(false)} aria-label="إغلاق">×</button></div>}
        {errorToast && <div className="forgot-toast forgot-toast--error" role="alert"><i className="bi bi-x-lg" /><span><strong>رمز التحقق غير صحيح</strong><small>تأكد من كتابة الرمز بشكل سليم وأعد المحاولة.</small></span><button type="button" onClick={() => setErrorToast(false)} aria-label="إغلاق">×</button></div>}
        <section className={`forgot-card${step === 3 ? ' forgot-card--reset' : ''}${changePassword ? ' forgot-card--change-password' : ''}`} aria-labelledby="forgot-title">
          {step < 3 && <nav className="forgot-switch" aria-label="نوع الحساب">
            <button type="button" className={`forgot-switch__tab${employee ? ' is-active' : ''}`} onClick={() => selectMode('employee')}><i className="bi bi-person-workspace" />موظف</button>
            <button type="button" className={`forgot-switch__tab${!employee ? ' is-active' : ''}`} onClick={() => selectMode('student')}><i className="bi bi-mortarboard" />طالب جامعي</button>
          </nav>}
          {step < 3 && <ol className="forgot-steps" aria-label="خطوات استعادة كلمة المرور" dir="ltr">
            {[{ number: 3, label: 'كلمة المرور' }, { number: 2, label: 'رمز التحقق' }, { number: 1, label: 'البريد الجامعي' }].map(({ number, label }) => (
              <li className={step === number ? 'is-current' : step > number ? 'is-complete' : ''} key={number}>
                <span className="forgot-steps__circle">{step > number ? <i className="bi bi-check-lg" /> : number}</span><span>{label}</span>
              </li>
            ))}
          </ol>}

          {step === 1 && <>
            <header className="forgot-heading"><h1 id="forgot-title">استعادة كلمة المرور والتحقق</h1><p>أدخل بريدك الجامعي المسجل، وسنرسل لك رمز تحقق لمتابعة إعادة تعيين كلمة المرور.</p></header>
            <form className="forgot-form" onSubmit={sendCode} noValidate>
              <label className="forgot-field"><span>البريد الإلكتروني الجامعي أو المؤسسي</span><span className={`forgot-control${errors.email ? ' is-invalid' : ''}`}><i className="bi bi-envelope" /><input type="email" value={email} onChange={(event) => { setEmail(event.target.value); setErrors({}) }} placeholder={employee ? 'staff@mans.edu.eg' : 'student@mans.edu.eg'} autoComplete="email" /></span>{errors.email && <small className="forgot-error" role="alert">{errors.email}</small>}</label>
              <button className="forgot-submit" type="submit"><span>إرسال رمز التحقق</span><i className="bi bi-arrow-left" /></button>
            </form>
          </>}

          {step === 2 && <>
            <header className="forgot-heading"><h1 id="forgot-title">استعادة كلمة المرور والتحقق</h1><p>أدخل بريدك الجامعي المسجل، ثم اكتب رمز التحقق (OTP) المكون من ٦ أرقام المرسل إلى بريدك لمتابعة تعيين كلمة المرور الجديدة.</p></header>
            <div className={`forgot-email-row${errors.email ? ' is-invalid' : ''}`}><i className="bi bi-envelope" /><input type="email" dir="ltr" aria-label="البريد الإلكتروني لإرسال رمز التحقق" value={email} onChange={(event) => { setEmail(event.target.value); setErrors((current) => ({ ...current, email: '' })); setNotice('') }} onBlur={() => {
              if (!emailPattern.test(email.trim())) setErrors((current) => ({ ...current, email: 'اكتب بريدًا إلكترونيًا صحيحًا.' }))
            }} /><button type="button" onClick={() => resendCode(true)}>إعادة إرسال</button></div>
            {errors.email && <small className="forgot-error forgot-email-error" role="alert">{errors.email}</small>}
            <p className="forgot-success"><i className="bi bi-check-circle-fill" />{notice || 'تم إرسال رمز التحقق (OTP) إلى بريدك بنجاح.'}</p>
            <form className="forgot-form" onSubmit={verifyCode} noValidate>
              <label className="forgot-field"><span className="forgot-otp-label">رمز التحقق المكون من ٦ أرقام (OTP)</span>
                <div className="forgot-otp" dir="ltr">{code.map((digit, index) => <input key={index} ref={(element) => { codeRefs.current[index] = element }} value={digit} inputMode="numeric" autoComplete={index === 0 ? 'one-time-code' : 'off'} aria-label={`رقم ${index + 1} من رمز التحقق`} aria-invalid={Boolean(errors.code)} onChange={(event) => updateCode(index, event.target.value)} onKeyDown={(event) => handleCodeKeyDown(index, event)} onPaste={pasteCode} />)}</div>
                {errors.code && <small className="forgot-error" role="alert">{errors.code}</small>}
              </label>
              <button className="forgot-resend" type="button" disabled={seconds > 0} onClick={resendCode}>{resendLabel}</button>
              <button className="forgot-submit" type="submit"><span>تحقق من الرمز</span><i className="bi bi-arrow-left" /></button>
            </form>
          </>}

          {step === 3 && <>
            {!changePassword && <div className="forgot-verified-badge"><i className="bi bi-check-circle-fill" /> تم التحقق من البريد بنجاح</div>}
            <div className="forgot-reset-icon"><i className="bi bi-arrow-counterclockwise" /><span><i className="bi bi-check-lg" /></span></div>
            <header className="forgot-heading forgot-heading--reset"><h1 id="forgot-title">تعيين كلمة المرور الجديدة</h1><p>{changePassword ? 'أدخل كلمة مرور قوية لتأمين حسابك في منظومة الانتظار الذكي بجامعة المنصورة.' : 'أدخل كلمة مرور قوية وجديدة لحسابك في منظومة الانتظار الرقمية بجامعة المنصورة.'}</p></header>
            {!changePassword && <ol className="forgot-steps forgot-steps--reset" aria-label="خطوات استعادة كلمة المرور" dir="ltr">
              {[{ number: 3, label: 'كلمة المرور' }, { number: 2, label: 'رمز التحقق' }, { number: 1, label: 'البريد الجامعي' }].map(({ number, label }) => (
                <li className={step === number ? 'is-current' : step > number ? 'is-complete' : ''} key={number}>
                  <span className="forgot-steps__circle">{step > number ? <i className="bi bi-check-lg" /> : number}</span><span>{label}</span>
                </li>
              ))}
            </ol>}
            <form className="forgot-form forgot-form--reset" onSubmit={resetPassword} noValidate>
              <label className="forgot-field"><span className="forgot-field__label-row"><span>كلمة المرور الجديدة</span><small>إرشادية</small></span><span className={`forgot-control${errors.password ? ' is-invalid' : ''}`}><i className="bi bi-key" /><input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => { setPassword(event.target.value); setErrors({}) }} autoComplete="new-password" placeholder="••••••••••" /><button type="button" className="forgot-password-toggle" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}><i className={`bi ${showPassword ? 'bi-eye-slash' : 'bi-eye'}`} /></button></span>{errors.password && <small className="forgot-error" role="alert">{errors.password}</small>}</label>
              <PasswordStrength password={password} />
              <label className="forgot-field"><span>تأكيد كلمة المرور</span><span className={`forgot-control${errors.confirmation ? ' is-invalid' : ''}`}><i className="bi bi-shield-lock" /><input type={showPassword ? 'text' : 'password'} value={confirmation} onChange={(event) => { setConfirmation(event.target.value); setErrors({}) }} autoComplete="new-password" placeholder="أعد كتابة كلمة المرور" /></span>{errors.confirmation && <small className="forgot-error" role="alert">{errors.confirmation}</small>}</label>
              <label className="forgot-remember"><input type="checkbox" checked={rememberNewPassword} onChange={(event) => setRememberNewPassword(event.target.checked)} /><span>{changePassword ? 'تسجيل الخروج من جميع الأجهزة النشطة الأخرى (موصى به لحماية الحساب)' : 'تسجيل الخروج من جميع الجلسات الأخرى (موصى به لحماية الحساب)'}</span></label>
              <button className="forgot-submit" type="submit"><span>{changePassword ? 'حفظ كلمة المرور' : 'حفظ كلمة المرور والدخول للمنظومة'}</span><i className="bi bi-arrow-left" /></button>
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
