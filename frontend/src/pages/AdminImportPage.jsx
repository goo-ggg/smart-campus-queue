import { useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar.jsx'
import { adminResetPassword, importStaff, importStudents, isLoggedIn } from '../api.js'

const box = { background: '#fff', border: '1px solid #e4def8', borderRadius: 16, padding: 20, display: 'grid', gap: 12 }
const btn = { padding: '10px 18px', borderRadius: 12, border: 0, background: '#4b05d5', color: '#fff', font: 'inherit', fontWeight: 700, cursor: 'pointer' }

function Result({ r }) {
  if (!r) return null
  if (r.error) return <p role="alert" style={{ color: '#c0392b', margin: 0 }}>{r.error}</p>
  const skipped = r.skipped_codes || r.skipped_rows || []
  return <p role="status" style={{ color: '#1e8e5a', margin: 0 }}>تمت الإضافة: {r.new} جديد، تحديث: {r.updated}{skipped.length ? `، صفوف تم تخطيها: ${skipped.length} (${skipped.slice(0, 5).join('، ')})` : ''}</p>
}

export default function AdminImportPage() {
  const [year, setYear] = useState(1)
  const [students, setStudents] = useState(null)
  const [staff, setStaff] = useState(null)
  const [busy, setBusy] = useState('')
  const [result, setResult] = useState({})
  const [nid, setNid] = useState('')
  const [pw, setPw] = useState('')

  const run = async (key, fn) => {
    setBusy(key); setResult((r) => ({ ...r, [key]: null }))
    try { const out = await fn(); setResult((r) => ({ ...r, [key]: out })) } catch (e) { setResult((r) => ({ ...r, [key]: { error: e.message } })) } finally { setBusy('') }
  }

  if (!isLoggedIn()) return <div dir="rtl"><Navbar variant="account" backLabel="الرئيسية" backTo="/" /><main style={{ maxWidth: 640, margin: '3rem auto', padding: 16 }}><p>سجّل الدخول بحساب الأدمن أولًا: <Link to="/employee/login">دخول الموظف</Link></p></main></div>

  return <div dir="rtl">
    <Navbar variant="account" backLabel="الرئيسية" backTo="/" />
    <main style={{ maxWidth: 640, margin: '2rem auto', padding: 16, display: 'grid', gap: 16 }}>
      <h1>الكشوف وكلمات المرور</h1>
      <p><Link to="/admin">→ الرجوع للوحة الأدمن</Link></p>
      <p><Link to="/display" target="_blank" rel="noopener noreferrer">افتح شاشة عرض الطابور (للتلفزيون) ↗</Link></p>
      <p>ارفع ملفات Excel الرسمية. الأرقام القومية بتتحوّل لبصمة ومبتتخزنش، ورفع نفس الكشف مرتين مفيهوش تكرار. الصفحة دي بتشتغل بحساب الأدمن بس.</p>
      <section style={box}>
        <h2>كشف الطلبة</h2>
        <label>الفرقة <select value={year} onChange={(e) => setYear(Number(e.target.value))}>{[1, 2, 3, 4].map((y) => <option key={y} value={y}>الفرقة {y}</option>)}</select></label>
        <input type="file" accept=".xlsx" aria-label="كشف الطلبة" onChange={(e) => setStudents(e.target.files?.[0] || null)} />
        <button type="button" style={btn} disabled={!students || busy === 'students'} onClick={() => run('students', () => importStudents(year, students))}>{busy === 'students' ? 'جارٍ الرفع…' : 'رفع كشف الطلبة'}</button>
        <Result r={result.students} />
      </section>
      <section style={box}>
        <h2>كشف الموظفين</h2>
        <input type="file" accept=".xlsx" aria-label="كشف الموظفين" onChange={(e) => setStaff(e.target.files?.[0] || null)} />
        <button type="button" style={btn} disabled={!staff || busy === 'staff'} onClick={() => run('staff', () => importStaff(staff))}>{busy === 'staff' ? 'جارٍ الرفع…' : 'رفع كشف الموظفين'}</button>
        <Result r={result.staff} />
      </section>
      <section style={box}>
        <h2>إعادة تعيين كلمة المرور</h2>
        <p style={{ margin: 0 }}>لطالب أو موظف نسي كلمة المرور ومعندوش إيميل، أو لتغيير كلمة مرورك أنت. اكتب الرقم القومي وكلمة مرور مؤقتة وبلّغه بيها.</p>
        <input inputMode="numeric" placeholder="الرقم القومي (14 رقم)" value={nid} onChange={(e) => setNid(e.target.value)} />
        <input type="text" placeholder="كلمة المرور الجديدة (8 أحرف على الأقل، حروف وأرقام)" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
        <button type="button" style={btn} disabled={!nid.trim() || pw.length < 8 || busy === 'reset'} onClick={() => run('reset', () => adminResetPassword(nid, pw))}>{busy === 'reset' ? 'جارٍ الحفظ…' : 'تعيين كلمة المرور'}</button>
        {result.reset && (result.reset.error ? <p role="alert" style={{ color: '#c0392b', margin: 0 }}>{result.reset.error}</p> : <p role="status" style={{ color: '#1e8e5a', margin: 0 }}>تم تغيير كلمة مرور {result.reset.name}.</p>)}
      </section>
    </main>
  </div>
}
