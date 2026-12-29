import { useEffect, useRef, useState } from 'react'
import { ticketByQr } from '../api.js'
import './QrScanner.css'

const STATUS = { waiting: 'في الانتظار', called: 'تم النداء', serving: 'قيد الخدمة', done: 'انتهت', cancelled: 'ملغاة', no_show: 'غياب' }

// jsQR يتحمّل عند فتح الماسح فقط، ويعمل على كل المتصفحات بما فيها آيفون
async function decode(source, width, height) {
  const { default: jsQR } = await import('jsqr')
  const scale = Math.min(1, 800 / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  return jsQR(img.data, img.width, img.height)?.data || null
}

/** يمسح رمز تذكرة الطالب ويعرض بياناتها والإجراء المناسب لها على شباك الموظف. */
export default function QrScanner({ desk, onClose }) {
  const video = useRef(null)
  const [round, setRound] = useState(0)
  const [ticket, setTicket] = useState(null)
  const [error, setError] = useState('')
  const [cameraOff, setCameraOff] = useState(false)

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const lookup = async (token) => {
    try { setTicket({ ...(await ticketByQr(token)), token }); setError('') } catch (e) { setError(e.message) }
  }

  useEffect(() => {
    let on = true, stream, timer
    const scan = async () => {
      const v = video.current
      if (!on || !v) return
      const token = v.videoWidth ? await decode(v, v.videoWidth, v.videoHeight).catch(() => null) : null
      if (!on) return
      if (token) { on = false; stream?.getTracks().forEach((t) => t.stop()); lookup(token) } else timer = setTimeout(scan, 200)
    }
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (!on || !video.current) { stream.getTracks().forEach((t) => t.stop()); return }
        video.current.srcObject = stream
        await video.current.play()
        scan()
      } catch { if (on) setCameraOff(true) }
    })()
    return () => { on = false; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()) }
  }, [round])

  const fromImage = async (file) => {
    if (!file) return
    try {
      const bmp = await createImageBitmap(file)
      const token = await decode(bmp, bmp.width, bmp.height)
      if (token) await lookup(token); else setError('مفيش رمز واضح في الصورة. قرّب من الرمز وصوّره تاني.')
    } catch { setError('تعذّر فتح الصورة.') }
  }

  const mine = ticket && desk.current?.id === ticket.id
  const inQueue = ticket && desk.queue.some((t) => t.id === ticket.id)
  const act = (fn) => { fn(); onClose() }
  const again = () => { setTicket(null); setError(''); setRound((r) => r + 1) }

  return <div className="qr-scan" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
    <section role="dialog" aria-modal="true" aria-labelledby="qr-scan-title" dir="rtl">
      <header><h2 id="qr-scan-title"><i className="bi bi-qr-code-scan" /> مسح تذكرة الطالب</h2><button type="button" onClick={onClose} aria-label="إغلاق"><i className="bi bi-x-lg" /></button></header>
      {ticket ? <div className="qr-scan__ticket">
        <strong dir="ltr">{ticket.number}</strong>
        <h3>{ticket.student_name}</h3>
        <dl>
          <div><dt>الكود</dt><dd>{ticket.student_code || '—'}</dd></div>
          <div><dt>الخدمة</dt><dd>{ticket.service_name}</dd></div>
          <div><dt>الحالة</dt><dd>{STATUS[ticket.status] || ticket.status}{ticket.counter_name ? ` • ${ticket.counter_name}` : ''}</dd></div>
          <div><dt>المستندات</dt><dd>{ticket.docs_count ? `${ticket.docs_count} ملف${ticket.docs_complete ? '، مكتملة' : '، ناقصة'}` : 'بدون مستندات'}</dd></div>
        </dl>
        {mine && ticket.status === 'called' && <button type="button" className="qr-scan__main" onClick={() => act(() => desk.serve(ticket.id, ticket.token, ticket.number))}><i className="bi bi-person-check" /> تأكيد الحضور وبدء الخدمة</button>}
        {inQueue && (desk.current ? <p>أنهِ المعاملة الحالية الأول، وبعدها نادِ على التذكرة دي.</p> : <button type="button" className="qr-scan__main" disabled={desk.paused} onClick={() => act(() => desk.callNext({ id: ticket.id }))}><i className="bi bi-megaphone-fill" /> نداء الآن</button>)}
        {!mine && !inQueue && <p>{['waiting', 'called', 'serving'].includes(ticket.status) ? 'التذكرة دي مش على شباكك.' : 'التذكرة دي مش سارية.'}</p>}
      </div> : error ? null : cameraOff ? <p>الكاميرا مش متاحة. اسمح بيها من المتصفح، أو صوّر الرمز من الزرار اللي تحت.</p> : <><video ref={video} muted playsInline /><p>وجّه الكاميرا على رمز QR في موبايل الطالب.</p></>}
      {error && <p role="alert" className="is-bad">{error}</p>}
      <footer>
        {(ticket || error) && <button type="button" onClick={again}><i className="bi bi-arrow-repeat" /> مسح تذكرة تانية</button>}
        {!ticket && <label><i className="bi bi-image" /> صورة للرمز<input type="file" accept="image/*" onChange={(e) => fromImage(e.target.files[0])} /></label>}
      </footer>
    </section>
  </div>
}
