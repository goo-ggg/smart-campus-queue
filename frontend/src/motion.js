// حركة ظهور ناعمة عند التمرير لكل الكروت والعناوين في الموقع كله (تتوقف لو المستخدم مفعّل تقليل الحركة)
const SEL = '.section-heading, .section-copy, .benefit-item, .service-card, .step-card, .booking-banner, .employee-access, .dashboard-card, .hero-points > *, [class$="-card"]:not([class*="modal"]), [class*="-card "]:not([class*="modal"])'

export function startMotion() {
  if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('sr-in'); io.unobserve(e.target) }
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' })

  const scan = () => {
    const groups = new Map()
    document.querySelectorAll(SEL).forEach((el) => {
      if (el.dataset.sr || el.closest('[role=dialog], .sr:not(.sr-in)')) return
      el.dataset.sr = '1'
      const i = groups.get(el.parentElement) || 0
      groups.set(el.parentElement, i + 1)
      el.style.setProperty('--sr-delay', `${Math.min(i, 6) * 70}ms`)
      el.classList.add('sr')
      io.observe(el)
    })
  }
  let t
  new MutationObserver(() => { clearTimeout(t); t = setTimeout(scan, 40) }).observe(document.body, { childList: true, subtree: true })
  scan()

  const bar = document.createElement('div')
  bar.className = 'scroll-progress'
  document.body.appendChild(bar)
  let raf = 0
  const onScroll = () => {
    if (raf) return
    raf = requestAnimationFrame(() => {
      raf = 0
      const max = document.documentElement.scrollHeight - innerHeight
      bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`
    })
  }
  const top = document.createElement('button')
  top.type = 'button'; top.className = 'back-to-top'; top.setAttribute('aria-label', 'الرجوع لأعلى الصفحة'); top.innerHTML = '<i class="bi bi-arrow-up"></i>'
  top.onclick = () => scrollTo({ top: 0, behavior: 'smooth' })
  document.body.appendChild(top)
  addEventListener('scroll', () => top.classList.toggle('is-on', scrollY > innerHeight * 1.2), { passive: true })
  addEventListener('scroll', onScroll, { passive: true })
  addEventListener('resize', onScroll)
}
