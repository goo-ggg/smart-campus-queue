import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import './EmployeeHomeNavigation.css'

const items = [
  ['الرئيسية', 'employee-home-top'],
  ['إدارة الطابور', 'employee-queue'],
  ['الطلبات والمستندات', 'employee-current-transaction'],
  ['أداء الشباك', 'employee-performance'],
  ['إحصائية سريعة للأداء اليومي', 'employee-daily-performance'],
  ['المساعدة والدعم', 'employee-current-transaction'],
]

export default function EmployeeHomeNavigation({ active = 'الرئيسية' }) {
  const location = useLocation()
  const navigate = useNavigate()
  const nav = useRef(null)
  useEffect(() => { nav.current?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' }) }, [active])

  const handleNavigation = (event, label, target) => {
    event.preventDefault()
    if (label === 'إدارة الطابور') {
      navigate('/employee/queue')
      return
    }
    if (label === 'أداء الشباك') {
      navigate('/employee/performance')
      return
    }
    if (label === 'إحصائية سريعة للأداء اليومي') {
      navigate('/employee/daily-performance')
      return
    }
    if (label === 'المساعدة والدعم') {
      navigate('/employee/support')
      return
    }
    if (label === 'الطلبات والمستندات') {
      navigate('/employee/requests')
      return
    }
    if (location.pathname === '/employee/home') {
      document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    navigate(`/employee/home#${target}`)
    window.setTimeout(() => document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
  }

  return <nav ref={nav} className="employee-home-nav" aria-label="تنقل الموظف">
    {items.map(([label, target]) => <a key={label} className={active === label ? 'is-active' : ''} href={label === 'إدارة الطابور' ? '/employee/queue' : label === 'أداء الشباك' ? '/employee/performance' : label === 'إحصائية سريعة للأداء اليومي' ? '/employee/daily-performance' : label === 'المساعدة والدعم' ? '/employee/support' : label === 'الطلبات والمستندات' ? '/employee/requests' : `/employee/home#${target}`} onClick={(event) => handleNavigation(event, label, target)} aria-current={active === label ? 'page' : undefined}>{label}</a>)}
  </nav>
}


