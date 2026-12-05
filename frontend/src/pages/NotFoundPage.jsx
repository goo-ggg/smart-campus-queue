import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar.jsx'

export default function NotFoundPage() {
  return <div dir="rtl">
    <Navbar variant="account" backLabel="الرئيسية" backTo="/" />
    <main style={{ minHeight: '70vh', display: 'grid', placeItems: 'center', textAlign: 'center', padding: 24 }}>
      <div>
        <div style={{ fontSize: 'clamp(80px, 22vw, 150px)', fontWeight: 900, lineHeight: 1, background: 'linear-gradient(90deg,#4b05d5,#c026d3)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>404</div>
        <h1 style={{ fontSize: 24, fontWeight: 900, margin: '12px 0 6px' }}>الصفحة دي مش موجودة</h1>
        <p style={{ color: '#767896', margin: '0 0 22px' }}>يمكن الرابط اتكتب غلط أو الصفحة اتنقلت.</p>
        <Link to="/" className="button button--primary" style={{ display: 'inline-flex', padding: '12px 26px', borderRadius: 14, background: '#4b05d5', color: '#fff', textDecoration: 'none', fontWeight: 800 }}>ارجع للرئيسية</Link>
      </div>
    </main>
  </div>
}
