import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { verifyCertificate } from '../api.js'
import './VerifyPage.css'

// صفحة عامة: أي جهة تمسح QR الشهادة وتتأكد إنها صحيحة
export default function VerifyPage() {
  const { code } = useParams()
  const [res, setRes] = useState(null)
  useEffect(() => { verifyCertificate(code).then(setRes).catch(() => setRes({ valid: false, offline: true })) }, [code])
  return <main className="verify-page" dir="rtl">
    <section className={`verify-card${res ? (res.valid ? ' is-valid' : ' is-invalid') : ''}`}>
      <div className="verify-card__brand">Smart Campus Queue · كلية التربية النوعية – جامعة المنصورة</div>
      {!res && <p>جاري التحقق...</p>}
      {res?.valid && <>
        <i className="bi bi-patch-check-fill verify-card__icon" />
        <h1>الشهادة صحيحة</h1>
        <dl>
          <dt>اسم الطالب</dt><dd>{res.student}</dd>
          <dt>الكود الجامعي</dt><dd>{res.code}</dd>
          <dt>الخدمة</dt><dd>{res.service}</dd>
          <dt>رقم الطلب</dt><dd>{res.request}</dd>
          <dt>الحالة</dt><dd>{res.status}</dd>
        </dl>
      </>}
      {res && !res.valid && <>
        <i className="bi bi-x-octagon-fill verify-card__icon" />
        <h1>{res.offline ? 'تعذّر التحقق الآن' : 'الشهادة غير صحيحة'}</h1>
        <p>{res.offline ? 'جرّب تاني بعد شوية.' : 'الرمز ده مش صادر من النظام أو الطلب اتلغى.'}</p>
      </>}
    </section>
  </main>
}
