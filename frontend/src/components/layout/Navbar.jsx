import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import logo from '../../assets/smart-campus-queue-logo.png'
import backArrow from '../../assets/auth-back-arrow.svg'
import 'bootstrap-icons/font/bootstrap-icons.css'
import './Navbar.css'

function Brand({ variant, menuOpen = false, onClick }) {
  const content = (
    <>
      <span className="navbar__brand-copy">
        <strong>Smart Campus Queue</strong>
        <small>جامعة المنصورة • كلية التربية النوعية</small>
      </span>
      <img className="navbar__logo" src={logo} alt="" />
    </>
  )

  if (variant === 'landing' && onClick) {
    return <button className="navbar__brand navbar__brand--trigger" type="button" onClick={onClick} aria-expanded={menuOpen} aria-controls="main-navigation" aria-label={menuOpen ? 'إخفاء روابط التنقل' : 'عرض روابط التنقل'}>{content}</button>
  }

  return <Link className="navbar__brand" to="/" aria-label="Smart Campus Queue - الرئيسية">{content}</Link>
}

export default function Navbar({ variant = 'landing', backLabel = 'العودة للرئيسية', backTo = '/', userName = 'الطالب' }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [isHidden, setIsHidden] = useState(false)

  useEffect(() => {
    let lastY = window.scrollY
    let frame = 0
    const handleScroll = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        const y = window.scrollY
        const delta = y - lastY
        if (menuOpen || y <= 24 || delta < -5) setIsHidden(false)
        else if (delta > 6 && y > 80) setIsHidden(true)
        lastY = y
        frame = 0
      })
    }
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', handleScroll)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [menuOpen])

  useEffect(() => {
    document.documentElement.classList.toggle('navbar-is-hidden', isHidden)
    return () => document.documentElement.classList.remove('navbar-is-hidden')
  }, [isHidden])
  const isLanding = variant === 'landing'
  const isStudent = variant === 'student'
  const isEmployee = variant === 'employee'
  const firstName = userName.trim().split(/\s+/)[0] || 'الطالب'

  return (
    <header className={`app-navbar${isLanding ? ' app-navbar--landing' : ' app-navbar--account'}${isHidden ? ' app-navbar--hidden' : ''}`}>
      <div className="app-navbar__inner">
        {isLanding ? (
          <>
            <Link className="navbar__cta" to="/auth"><span>احجز دورك</span><span aria-hidden="true">←</span></Link>
            <nav id="main-navigation" className={`navbar__links${menuOpen ? ' navbar__links--open' : ''}`} aria-label="التنقل الرئيسي">
              <a href="#features" onClick={() => setMenuOpen(false)}>المميزات</a>
              <a href="#steps" onClick={() => setMenuOpen(false)}>رحلة الطالب</a>
              <a href="#campus" onClick={() => setMenuOpen(false)}>الكلية والإدارة</a>
            </nav>
            <Brand variant="landing" menuOpen={menuOpen} onClick={() => setMenuOpen((open) => !open)} />
          </>
        ) : isStudent || isEmployee ? (
          <>
            {isStudent && <Link className="navbar__user" to="/student/requests" aria-label="طلباتي"><i className="bi bi-folder2-open" /><span>طلباتي</span></Link>}
            <Link className="navbar__user" title={userName} to={isEmployee ? '/employee/account' : '/student/profile'} aria-label={`${isEmployee ? 'حساب الموظف' : 'حساب الطالب'} ${firstName}`}><i className="bi bi-person-fill" /><span>{firstName}</span></Link>
            <Brand variant="account" />
          </>
        ) : (
          <>
            <Link className="navbar__back" to={backTo}>
              <img src={backArrow} alt="" />
              <span>{backLabel}</span>
            </Link>
            <Brand variant="account" />
          </>
        )}
      </div>
    </header>
  )
}

