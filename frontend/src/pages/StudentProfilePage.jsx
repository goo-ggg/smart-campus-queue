import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, Link } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import { getProfile, logout as apiLogout, updateProfile } from '../api.js'
import logo from '../assets/smart-campus-queue-logo.png'
import './StudentProfilePage.css'

const profileStorageKey = 'scq.student.profile'
const notificationStorageKey = 'scq.student.profile-notifications'

function readProfile() {
  try { return JSON.parse(window.localStorage.getItem(profileStorageKey) || '{}') } catch { return {} }
}

export default function StudentProfilePage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [server, setServer] = useState(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({ phone: '', email: '', division: '' })
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState(null)
  useEffect(() => {
    getProfile().then((p) => {
      setServer(p)
      setNotificationsEnabled(p.prefs?.near_turn !== false)
      window.localStorage.setItem(profileStorageKey, JSON.stringify({ ...readProfile(), name: p.full_name, email: p.email, phone: p.phone, studentCode: p.code }))
    }).catch((e) => setMessage({ tone: 'error', text: e.message }))
  }, [])
  const profile = useMemo(() => {
    const saved = readProfile()
    const passed = location.state?.student || {}
    const base = { ...saved, ...passed, name: passed.name || saved.name || window.sessionStorage.getItem('scq.student.name') || 'الطالب' }
    if (!server) return base
    return {
      ...base, name: server.full_name, nationalId: server.national_id_masked, birthDate: server.birth_date, phone: server.phone, email: server.email,
      department: server.division, studyYear: server.academic_year ? `الفرقة ${Number(server.academic_year).toLocaleString('ar-EG')}` : '', studentCode: server.code,
      academicAdvisor: server.advisor, academicStatus: server.enrollment_status,
    }
  }, [location.state?.student, server])
  const [profilePhoto, setProfilePhoto] = useState(profile.photo || '')
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => window.localStorage.getItem(notificationStorageKey) !== 'false')
  const [logoutModalOpen, setLogoutModalOpen] = useState(false)
  const display = (value) => value || 'غير مسجل'

  const toggleNotifications = async () => {
    const next = !notificationsEnabled
    setNotificationsEnabled(next)
    window.localStorage.setItem(notificationStorageKey, String(next))
    try { await updateProfile({ prefs: { near_turn: next } }) } catch (e) { setNotificationsEnabled(!next); setMessage({ tone: 'error', text: e.message }) }
  }
  const startEdit = () => { setDraft({ phone: server?.phone || '', email: server?.email || '', division: server?.division || '' }); setMessage(null); setEditing(true) }
  const saveEdit = async () => {
    setSaving(true); setMessage(null)
    try {
      const body = { phone: draft.phone.trim(), email: draft.email.trim() || undefined, division: draft.division.trim() || undefined }
      const p = await updateProfile(body)
      setServer(p); setEditing(false); setMessage({ tone: 'ok', text: 'تم حفظ بياناتك.' })
    } catch (e) { setMessage({ tone: 'error', text: e.message }) } finally { setSaving(false) }
  }

  const uploadProfilePhoto = (event) => {
    const file = event.target.files?.[0]
    if (!file || !file.type.startsWith('image/')) return
    const image = new Image()
    const reader = new FileReader()
    reader.onload = () => {
      image.onload = () => {
        const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
        const photo = canvas.toDataURL('image/jpeg', 0.84)
        setProfilePhoto(photo)
        window.localStorage.setItem(profileStorageKey, JSON.stringify({ ...readProfile(), ...profile, photo }))
      }
      image.src = String(reader.result)
    }
    reader.readAsDataURL(file)
    event.target.value = ''
  }

  const logout = () => {
    apiLogout()
    setLogoutModalOpen(true)
  }

  return <div className="student-profile-page" dir="rtl">
    <Navbar variant="account" backLabel="العودة للرئيسية" backTo="/student/home" />
    <main className="student-profile-main">
      <section className="student-profile-hero" aria-label="حساب الطالب">
        <div className="student-profile-hero__identity"><label className="student-profile-hero__logo" htmlFor="student-profile-photo" title="رفع صورة شخصية"><img src={profilePhoto || logo} alt={profilePhoto ? `صورة ${profile.name}` : 'شعار Smart Campus Queue'} /><span><i className="bi bi-camera" /></span><input id="student-profile-photo" type="file" accept="image/*" onChange={uploadProfilePhoto} aria-label="رفع صورة شخصية" /></label><h1>{profile.name}</h1></div>
        <span className="student-profile-hero__college"><i className="bi bi-bank" /> كلية التربية النوعية • جامعة المنصورة</span>
      </section>

      <div className="student-profile-cards">
        <section className="student-profile-card student-profile-card--identity">
          <header className="student-profile-card__heading"><span className="student-profile-card__icon"><i className="bi bi-person" /></span><div><h2>البيانات الأساسية والهوية</h2><p>المعلومات الشخصية المسجلة بملفك الجامعي</p></div></header>
          <div className="student-profile-fields">
            <div className="student-profile-field student-profile-field--wide"><small>الاسم رباعي</small><strong>{profile.name}</strong></div>
            <div className="student-profile-field student-profile-field--wide"><small>رقم الهوية الشخصية</small><strong className="student-profile-field__number">{display(profile.nationalId)}</strong></div>
            <div className="student-profile-field student-profile-field--wide"><small>تاريخ الميلاد / العمر</small><strong><i className="bi bi-calendar3" /> {display(profile.birthDate || profile.dateOfBirth)}</strong></div>
            <div className="student-profile-field student-profile-field--wide"><small>رقم الهاتف</small>{editing ? <input dir="ltr" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} placeholder="01XXXXXXXXX" aria-label="رقم الهاتف" /> : <strong>{display(profile.phone || profile.phoneNumber)}</strong>}</div>
            <div className="student-profile-field student-profile-field--wide"><small>البريد الإلكتروني الجامعي المسجل</small>{editing ? <input type="email" dir="ltr" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} placeholder="name@example.com" aria-label="البريد الإلكتروني" /> : <strong className="student-profile-field__email">{display(profile.email)}</strong>}</div>
            <div className="student-profile-field student-profile-field--wide"><small>القسم / الشعبة الأكاديمية</small>{editing ? <input value={draft.division} onChange={(e) => setDraft({ ...draft, division: e.target.value })} placeholder="مثال: تكنولوجيا التعليم" aria-label="القسم" /> : <strong>{display(profile.department || profile.academicDepartment)}</strong>}</div>
          </div>
          <p className="student-profile-privacy"><i className="bi bi-info-circle" /> لا يتم مشاركة بياناتك الشخصية مع أي جهة خارج منظومة الجامعة.</p>
          <div className="student-profile-edit" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
            {editing ? <><button type="button" className="student-profile-notifications is-enabled" onClick={saveEdit} disabled={saving}>{saving ? 'جارٍ الحفظ…' : 'حفظ التعديلات'}</button><button type="button" className="student-profile-notifications" onClick={() => setEditing(false)}>إلغاء</button></> : <button type="button" className="student-profile-notifications" onClick={startEdit} disabled={!server}><i className="bi bi-pencil-square" /> تعديل البيانات</button>}
            {message && <span role="status" style={{ color: message.tone === 'ok' ? '#1e8e5a' : '#c0392b' }}>{message.text}</span>}
          </div>
        </section>

        <section className="student-profile-card student-profile-card--academic">
          <header className="student-profile-card__heading"><span className="student-profile-card__icon"><i className="bi bi-journal-bookmark" /></span><div><h2>البيانات الأكاديمية والقيد</h2><p>بياناتك الدراسية داخل كلية التربية النوعية</p></div><span className="student-profile-enrolled">بيانات التسجيل <i /></span></header>
          <div className="student-profile-fields">
            <div className="student-profile-field student-profile-field--wide"><small>الكلية والجامعة</small><strong>كلية التربية النوعية • جامعة المنصورة</strong></div>
            <div className="student-profile-field"><small>الفرقة الدراسية</small><strong>{display(profile.studyYear || profile.academicYear)}</strong></div>
            <div className="student-profile-field"><small>كود الطالب</small><strong>{display(profile.studentCode || profile.universityId)}</strong></div>
            <div className="student-profile-field student-profile-field--wide"><small>المستشار الأكاديمي</small><strong>{display(profile.academicAdvisor || profile.advisorName)}</strong></div>
            <div className="student-profile-field student-profile-field--wide student-profile-field--status"><small>الحالة الأكاديمية الحالية</small><strong><i /> {profile.academicStatus || (profile.studyYear ? `منتظم — مقيد للعام الجامعي ${profile.academicYear || '2026/2027'}` : 'بانتظار تحديث بيانات القيد من الجامعة')}</strong></div>
          </div>
          <p className="student-profile-privacy"><i className="bi bi-card-checklist" /> البيانات الأكاديمية مسجلة وفق بيانات حسابك. بعض التفاصيل يتم استكمالها لاحقًا.</p>
        </section>
      </div>

      <section className="student-profile-settings">
        <header className="student-profile-card__heading"><span className="student-profile-card__icon"><i className="bi bi-shield-lock" /></span><div><h2>إعدادات الأمان وقنوات التنبيه</h2><p>تحكم في أمان حسابك وطريقة استقبال التنبيهات المهمة</p></div></header>
        <div className="student-profile-settings__grid">
          <article className="student-profile-setting"><div><strong>كلمة المرور والحماية</strong><small>قم بتحديث كلمة المرور لحماية حسابك الجامعي</small></div><Link to="/student/forgot-password" state={{ changePassword: true, email: profile.email, returnTo: '/student/profile' }}><i className="bi bi-arrow-repeat" /> تغيير كلمة المرور</Link></article>
          <article className="student-profile-setting"><div><strong>قناة إشعارات تنبيهات الدور</strong><small>استقبل إشعارات دورك وحالة الخدمة المتغيرة</small></div><button type="button" className={`student-profile-notifications${notificationsEnabled ? ' is-enabled' : ''}`} onClick={toggleNotifications} aria-pressed={notificationsEnabled}><span>{notificationsEnabled ? 'تنبيهات الدور مفعّلة' : 'تنبيهات الدور متوقفة'}</span><i className="bi bi-check-circle" /></button></article>
        </div>
      </section>

      <section className="student-profile-logout"><button type="button" onClick={logout}><i className="bi bi-box-arrow-right" /> تسجيل الخروج من الحساب</button><small>لأي تعديل في البيانات الأساسية الرسمية (الاسم، الشعبة، الرقم القومي)، يُرجى مراجعة إدارة شؤون الطلاب بمبنى الكلية.</small></section>
    </main>
    {logoutModalOpen && <div className="student-profile-logout-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) navigate('/') }}>
      <section className="student-profile-logout-modal" role="dialog" aria-modal="true" aria-labelledby="student-profile-logout-title">
        <button className="student-profile-logout-modal__close" type="button" onClick={() => navigate('/')} aria-label="إغلاق">×</button>
        <span className="student-profile-logout-modal__icon"><i className="bi bi-check-lg" /><i /></span>
        <h2 id="student-profile-logout-title">تم تسجيل الخروج بنجاح</h2>
        <p>تم إنهاء جلستك بأمان. نراك قريبًا!</p>
        <button className="student-profile-logout-modal__login" type="button" onClick={() => navigate('/student/login')}><i className="bi bi-box-arrow-in-left" /> تسجيل الدخول مجددًا</button>
        <button className="student-profile-logout-modal__home" type="button" onClick={() => navigate('/')}>العودة للرئيسية <i className="bi bi-arrow-left" /></button>
      </section>
    </div>}
  </div>
}
