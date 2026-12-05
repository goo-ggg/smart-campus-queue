import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { loadCatalog, request } from '../api.js'
import logo from '../assets/smart-campus-queue-logo.png'
import 'bootstrap-icons/font/bootstrap-icons.css'
import './DisplayPage.css'

// شاشة عرض الطابور (تلفزيون القسم): أرقام فقط بدون بيانات شخصية، تتحدث كل 4 ثواني وتنادي الرقم الجديد بالصوت
const statusLabel = { called: 'تم النداء', serving: 'جاري الخدمة', in_service: 'جاري الخدمة' }

function chime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)()
    ;[880, 1175].forEach((f, i) => {
      const o = ctx.createOscillator(); const g = ctx.createGain()
      o.frequency.value = f; o.type = 'sine'; o.connect(g); g.connect(ctx.destination)
      const t = ctx.currentTime + i * 0.28
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6)
      o.start(t); o.stop(t + 0.65)
    })
  } catch { /* بدون صوت */ }
}

function announce(number, counter) {
  chime()
  if (!('speechSynthesis' in window)) return
  const spoken = String(number).replace(/([A-Za-z]+)-?0*(\d+)/, '$1 $2')
  const u = new SpeechSynthesisUtterance(`رقم ${spoken}، اتفضل على ${counter}`)
  u.lang = 'ar-EG'; u.rate = 0.9
  setTimeout(() => { window.speechSynthesis.cancel(); window.speechSynthesis.speak(u) }, 650)
}

export default function DisplayPage() {
  const [params, setParams] = useSearchParams()
  const deptId = Number(params.get('dept')) || 0
  const [departments, setDepartments] = useState([])
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [now, setNow] = useState(new Date())
  const [sound, setSound] = useState(false)
  const [flash, setFlash] = useState({})
  const last = useRef({})

  useEffect(() => { loadCatalog().then(setDepartments).catch(() => setError('تعذّر تحميل الأقسام')) }, [])
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t) }, [])

  useEffect(() => {
    if (!deptId) return undefined
    let alive = true
    last.current = {}
    const load = () => request(`/display/departments/${deptId}`).then((d) => {
      if (!alive) return
      const changed = {}
      d.counters.forEach((c) => {
        const prev = last.current[c.name]
        if (c.current && prev !== undefined && prev !== c.current) { changed[c.name] = true; if (sound) announce(c.current, c.name) }
        last.current[c.name] = c.current
      })
      if (Object.keys(changed).length) { setFlash(changed); setTimeout(() => setFlash({}), 4000) }
      setData(d); setError('')
    }).catch((e) => alive && setError(e.message || 'تعذّر الاتصال بالسيرفر'))
    load()
    const t = setInterval(load, 4000)
    return () => { alive = false; clearInterval(t) }
  }, [deptId, sound])

  const time = now.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' })
  const date = now.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })
  const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())

  if (!deptId) {
    return <div className="display display--pick" dir="rtl">
      <header className="display-head"><img src={logo} alt="" /><div><h1>شاشة عرض الطابور</h1><p>اختار القسم اللي الشاشة دي هتعرض أدواره</p></div></header>
      {error && <p className="display-error">{error}</p>}
      <div className="display-picks">
        {departments.map((d) => <button type="button" key={d.id} onClick={() => setParams({ dept: d.id })}><i className="bi bi-display" /> {d.name}</button>)}
      </div>
    </div>
  }

  return <div className="display" dir="rtl">
    <header className="display-head">
      <img src={logo} alt="" />
      <div><h1>{data?.department || '…'}</h1><p>{data ? (data.is_open_now ? <><span className="display-live" /> مفتوح الآن</> : 'القسم مغلق الآن') : 'جارٍ التحميل…'}</p></div>
      <div className="display-clock"><strong>{time}</strong><span>{date}</span></div>
    </header>

    {error && <p className="display-error">{error}</p>}

    <main className="display-grid">
      <section className="display-counters">
        {(data?.counters || []).map((c) => <article key={c.name} className={`display-counter${c.current ? '' : ' is-idle'}${flash[c.name] ? ' is-flash' : ''}${c.is_open ? '' : ' is-closed'}`}>
          <span className="display-counter__name">{c.name}</span>
          <strong className="display-counter__num">{c.current || '—'}</strong>
          <span className="display-counter__status">{!c.is_open ? 'مغلق' : c.current ? (statusLabel[c.status] || 'جاري الخدمة') : 'في انتظار التالي'}</span>
        </article>)}
        {data && !data.counters.length && <p className="display-empty">مفيش شبابيك متسجلة للقسم ده.</p>}
      </section>
      <aside className="display-next">
        <h2>الأدوار التالية</h2>
        {(data?.next || []).length ? <ol>{data.next.map((n, i) => <li key={n} style={{ '--i': i }}>{n}</li>)}</ol> : <p className="display-empty">مفيش حد في الانتظار</p>}
      </aside>
    </main>

    <footer className="display-foot">
      <span>احجز دورك من موبايلك: <b>{window.location.host}</b></span>
      <div>
        <button type="button" onClick={() => { setSound((s) => !s); if (!sound) chime() }}><i className={`bi ${sound ? 'bi-volume-up-fill' : 'bi-volume-mute'}`} /> {sound ? 'الصوت شغال' : 'تفعيل النداء الصوتي'}</button>
        <button type="button" onClick={fullscreen}><i className="bi bi-arrows-fullscreen" /> ملء الشاشة</button>
        <button type="button" onClick={() => setParams({})}><i className="bi bi-arrow-repeat" /> تغيير القسم</button>
      </div>
    </footer>
  </div>
}
