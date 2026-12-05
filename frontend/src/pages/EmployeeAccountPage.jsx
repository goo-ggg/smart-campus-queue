import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import logo from '../assets/smart-campus-queue-logo.png'
import { getProfile, logout as apiLogout, updateProfile } from '../api.js'
import './EmployeeAccountPage.css'

const profileKey = 'scq.employee.profile'
const notificationsKey = 'scq.employee.account-notifications'
const notificationDefaults = { call: true, transfer: true, queue: true, report: true }

const prefKeys = { call: 'sound_on_call', transfer: 'transfer_alert', queue: 'peak_alert', report: 'daily_report_email' }

function readEmployee() {
  try { return JSON.parse(window.localStorage.getItem(profileKey) || '{}') } catch { return {} }
}

function readNotifications() {
  try { return { ...notificationDefaults, ...JSON.parse(window.localStorage.getItem(notificationsKey) || '{}') } } catch { return notificationDefaults }
}

export default function EmployeeAccountPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [server, setServer] = useState(null)
  const [error, setError] = useState('')
  const employee = useMemo(() => {
    const stored = readEmployee()
    const passed = location.state?.employee || {}
    const base = { ...stored, ...passed, name: passed.name || stored.name || window.sessionStorage.getItem('scq.employee.name') || 'الموظف' }
    if (!server) return base
    return { ...base, name: server.full_name, email: server.email, phone: server.phone, jobTitle: server.job_title, department: server.department, jobCode: server.job_code, employeeId: server.job_code, windowName: server.current_counter?.name || base.windowName }
  }, [location.state?.employee, server])
  const [photo, setPhoto] = useState(employee.photo || '')
  const [phone, setPhone] = useState(employee.phone || employee.phoneNumber || '')
  const [notifications, setNotifications] = useState(readNotifications)
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    getProfile().then((p) => {
      setServer(p); setPhone(p.phone || '')
      setNotifications((n) => Object.fromEntries(Object.keys(n).map((k) => [k, p.prefs?.[prefKeys[k]] ?? n[k]])))
      window.localStorage.setItem(profileKey, JSON.stringify({ ...readEmployee(), name: p.full_name, email: p.email, phone: p.phone }))
    }).catch((e) => setError(e.message))
  }, [])
  const [logoutOpen, setLogoutOpen] = useState(false)
  const value = (field) => field || 'غير مسجل'

  const updateNotifications = (key) => setNotifications((current) => {
    const next = { ...current, [key]: !current[key] }
    window.localStorage.setItem(notificationsKey, JSON.stringify(next))
    return next
  })

  const uploadPhoto = (event) => {
    const file = event.target.files?.[0]
    if (!file || !file.type.startsWith('image/')) return
    const reader = new FileReader()
    const image = new Image()
    reader.onload = () => {
      image.onload = () => {
        const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
        const nextPhoto = canvas.toDataURL('image/jpeg', 0.84)
        setPhoto(nextPhoto)
        window.localStorage.setItem(profileKey, JSON.stringify({ ...readEmployee(), ...employee, photo: nextPhoto }))
      }
      image.src = String(reader.result)
    }
    reader.readAsDataURL(file)
    event.target.value = ''
  }

  const saveChanges = async () => {
    setError('')
    try {
      const prefs = Object.fromEntries(Object.entries(prefKeys).map(([k, v]) => [v, Boolean(notifications[k])]))
      const p = await updateProfile({ phone: phone.trim(), prefs })
      setServer(p)
      window.localStorage.setItem(profileKey, JSON.stringify({ ...readEmployee(), ...employee, phone: p.phone || '', photo }))
      window.localStorage.setItem(notificationsKey, JSON.stringify(notifications))
      setSaved(true)
    } catch (e) { setError(e.message) }
  }

  const logout = () => {
    apiLogout()
    setLogoutOpen(true)
  }

  const switches = [
    { key: 'call', icon: 'bi-volume-up', title: 'تنبيه صوتي وفوري عند استدعاء تذكرة جديدة للشباك', description: 'رنّ تنبيهي عبر سماعة الشباك عند النداء التلقائي' },
    { key: 'transfer', icon: 'bi-person-raised-hand', title: 'إشعار عند تحويل تذكرة من شباك آخر إلى شباكك', description: 'تنبيه فوري عند قيام موظف آخر بإعادة توجيه طالب إلى خدمتك' },
    { key: 'queue', icon: 'bi-people-fill', title: 'تنبيه وقت الذروة (أكثر من 10 منتظرين)', description: 'تحذير لإمكانية تعيين شباك مساعد في القاعة' },
    { key: 'report', icon: 'bi-envelope', title: 'إشعارات البريد لملخص تقرير الأداء اليومي PDF', description: 'إرسال التقرير الإحصائي اليومي لشباكك فور إغلاق الوردية' },
  ]

  return <div className="employee-account-page" dir="rtl">
    <Navbar variant="account" backLabel="العودة للرئيسية" backTo="/employee/home" />
    <main className="employee-account-main">
      <section className="employee-account-hero">
        <div className="employee-account-hero__identity">
          <label className="employee-account-hero__photo" htmlFor="employee-profile-photo" title="رفع صورة شخصية">
            <img src={photo || logo} alt={photo ? `صورة ${employee.name}` : 'شعار Smart Campus Queue'} />
            <span><i className="bi bi-camera-fill" /></span>
            <input id="employee-profile-photo" type="file" accept="image/*" onChange={uploadPhoto} aria-label="رفع صورة شخصية" />
          </label>
          <div className="employee-account-hero__copy">
            <h1>{employee.name}</h1>
            <p>{value(employee.jobTitle || employee.position || 'موظف إداري أول')} — {value(employee.department || 'شؤون الطلاب والتعليم')}</p>
            <div className="employee-account-hero__meta"><strong><i className="bi bi-person-vcard" /> {value(employee.employeeCode || employee.employeeId)}</strong><span><i className="bi bi-bank" /> كلية التربية النوعية</span></div>
            <span className="employee-account-hero__assignment"><i /> {value(employee.currentQueue || employee.serviceWindow || 'شباك نشط: شباك رقم 1')} {employee.currentService ? `(${employee.currentService})` : employee.service ? `(${employee.service})` : '(استخراج شهادات قيد وتجديد)'} | القاعة المركزية</span>
          </div>
        </div>
      </section>

      <div className="employee-account-grid">
        <section className="employee-account-card employee-account-card--details">
          <header className="employee-account-heading">
            <span className="employee-account-heading__icon"><i className="bi bi-person-vcard" /></span>
            <div><h2>البيانات الوظيفية والأساسية</h2><p>تفاصيل التعاقد وموقع تقديم الخدمة داخل الحرم الجامعي</p></div>
            <span className="employee-account-verified">موثق من شؤون العاملين</span>
          </header>
          <div className="employee-account-fields">
            <div className="employee-account-item"><small>الرقم الوظيفي (Employee ID)</small><div className="employee-account-value employee-account-value--id"><strong dir="ltr">{value(employee.employeeCode || employee.employeeId)}</strong><em>غير قابل للتعديل</em></div></div>
            <div className="employee-account-item"><small><i className="bi bi-lock" /> الجهة التابع لها</small><div className="employee-account-value"><strong>{value(employee.college || 'كلية التربية النوعية • جامعة المنصورة')}</strong></div></div>
            <div className="employee-account-item employee-account-item--wide"><small>الإدارة / وحدة الخدمة</small><div className="employee-account-value"><strong>{value(employee.department || employee.serviceUnit || 'إدارة شؤون الطلاب والتعليم — وحدة الشهادات والتسجيل')}</strong><button type="button">صفة الصلاحيات</button></div></div>
            <div className="employee-account-item employee-account-item--wide"><small>الشباك المعين وموقع العمل</small><div className="employee-account-value employee-account-value--station"><strong><span>١</span> {value(employee.serviceWindow || employee.currentQueue || 'شباك رقم 1 (استخراج شهادات قيد وتجديد)')}</strong><button type="button">محدد لهذا اليوم</button><small>{value(employee.hall || 'قاعة الخدمات الطلابية المركزية — الدور الأرضي، مبنى أ')}</small></div></div>
            <div className="employee-account-item"><small>البريد الإلكتروني الجامعي</small><div className="employee-account-value"><strong className="employee-account-email" dir="ltr">{value(employee.email)}</strong></div></div>
            <label className="employee-account-item employee-account-item--phone"><span className="employee-account-item__label"><small>هاتف التواصل الداخلي / الطوارئ</small><em>قابل للتعديل</em></span><div className="employee-account-value"><i className="bi bi-pencil" /><input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="أدخل رقم الهاتف" inputMode="tel" dir="ltr" /></div></label>
          </div><div className="employee-account-password">
            <header><strong><i className="bi bi-lock-fill" /> كلمة المرور والحساب</strong><small>آخر تحديث: {value(employee.passwordUpdatedAt || 'منذ 45 يومًا')}</small></header>
            <div className="employee-account-password__panel"><div className="employee-account-password__details"><span><i className="bi bi-arrow-repeat" /></span><div><strong>••••••••••••</strong><small>تم تأمين الحساب بكلمة مرور قوية</small></div></div><Link to="/employee/forgot-password" state={{ changePassword: true, email: employee.email, returnTo: '/employee/account' }}><i className="bi bi-key" /> تغيير كلمة المرور</Link></div>
          </div></section>

        <section className="employee-account-card employee-account-card--notifications">
          <header className="employee-account-heading">
            <span className="employee-account-heading__icon"><i className="bi bi-bell" /></span>
            <div><h2>تفضيلات الإشعارات والتنبيهات</h2><p>التحكم في طريقة وصول التنبيهات أثناء إدارة الشباك</p></div>
          </header>
          <div className="employee-account-switches">
            {switches.map((item) => <article className="employee-account-switch" key={item.key}>
              <button type="button" className={`employee-account-toggle${notifications[item.key] ? ' is-on' : ''}`} onClick={() => updateNotifications(item.key)} aria-label={item.title} aria-pressed={notifications[item.key]}><span /></button>
              <div><strong><i className={`bi ${item.icon}`} /> {item.title}</strong><small>{item.description}</small></div>
            </article>)}
          </div>
        </section>
      </div>

      <section className="employee-account-actions">
        {error && <p role="alert" style={{ color: '#c0392b' }}>{error}</p>}
        <button className="employee-account-save" type="button" onClick={saveChanges}><i className="bi bi-floppy" /> حفظ التغييرات</button>
        <button className="employee-account-logout" type="button" onClick={logout}><i className="bi bi-box-arrow-right" /> تسجيل الخروج من الحساب</button>
        <small><i className="bi bi-info-circle" /> تُحفظ الإعدادات وتُوثق في سجل العمل، وتُراجع إدارة الموارد البشرية طلبات تحديث البيانات الوظيفية.</small>
      </section>
      
    </main>

    {saved && <div className="employee-account-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setSaved(false) }}>
      <section className="employee-account-modal employee-account-save-modal" role="dialog" aria-modal="true" aria-labelledby="employee-account-save-title">
        <button type="button" className="employee-account-modal__close" onClick={() => setSaved(false)} aria-label="إغلاق">×</button>
        <span className="employee-account-modal__icon"><i className="bi bi-check-lg" /></span>
        <h2 id="employee-account-save-title">تم حفظ التغييرات بنجاح</h2>
        <p>تم تحديث بياناتك وحفظ التعديلات في المنظومة بنجاح.</p>
        <div className="employee-account-modal__actions">
          <button type="button" className="employee-account-modal__stay" onClick={() => setSaved(false)}>البقاء في الخدمة</button>
          <button type="button" onClick={() => navigate('/employee/home')}>العودة للرئيسية <i className="bi bi-arrow-left" /></button>
        </div>
      </section>
    </div>}
    {logoutOpen && <div className="employee-account-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) navigate('/') }}>
      <section className="employee-account-modal" role="dialog" aria-modal="true" aria-labelledby="employee-account-logout-title">
        <button type="button" className="employee-account-modal__close" onClick={() => navigate('/')} aria-label="إغلاق">×</button>
        <span className="employee-account-modal__icon employee-account-modal__icon--logout"><i className="bi bi-box-arrow-right" /></span>
        <h2 id="employee-account-logout-title">تم تسجيل الخروج من الحساب</h2>
        <p>تم إنهاء جلستك بأمان. نراك قريبًا!</p>
        <button type="button" onClick={() => navigate('/')}>العودة للرئيسية</button>
      </section>
    </div>}
  </div>
}
