import { useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import EmployeeHomeNavigation from '../components/layout/EmployeeHomeNavigation.jsx'
import './EmployeeDailyPerformancePage.css'

const sampleWindowPerformance = {
  completedToday: 42,
  completedChangePercent: 12,
  averageMinutes: 4.2,
  averageTargetMinutes: 5,
  callCommitmentPercent: 98,
  studentRating: 4.9,
  reviewCount: 55,
  peakWindow: '11 ص - 12 م',
  quality: [
    { label: 'أسرع معاملة', value: 1.5, unit: 'دقيقة' },
    { label: 'متوسط انتظار الطالب', value: 8, unit: 'دقائق' },
    { label: 'تذاكر محولة', value: 3, unit: 'تذاكر' },
    { label: 'حالات عدم الحضور', value: 2, unit: 'حالات' },
  ],
  hourlyTransactions: [
    { label: '9 ص - 10 ص', count: 5 }, { label: '10 ص - 11 ص', count: 8 },
    { label: '11 ص - 12 م', count: 14 }, { label: '12 م - 1 م', count: 11 },
    { label: '1 م - 2 م', count: 8 }, { label: '2 م - 3 م', count: 4 },
  ],
  services: [
    { label: 'استخراج شهادة قيد', percent: 45 }, { label: 'تجديد كارنيه', percent: 25 },
    { label: 'بيان درجات', percent: 20 }, { label: 'أخرى', percent: 10 },
  ],
  reviews: [],
}

const sampleDailyStats = {
  completedTickets: 42,
  completionTargetPercent: 95,
  averageWaitMinutes: 4.5,
  waitImprovementPercent: 30,
  waitingStudents: 6,
  expectedWaitMinutes: 25,
  exceptionCount: 3,
  noShows: 2,
  transfers: 1,
  periods: [
    { label: 'الفترة الصباحية (9 ص - 12 م)', tickets: 28, percent: 67 },
    { label: 'فترة الظهيرة (12 م - 2 م)', tickets: 14, percent: 33 },
  ],
  peakTime: '10:30 ص - 11:30 ص',
  services: [
    { label: 'استخراج شهادة قيد', requests: 19 },
    { label: 'تجديد كارنيه', requests: 12 },
    { label: 'بيان درجات', requests: 8 },
    { label: 'أخرى', requests: 3 },
  ],
  recommendation: 'الأداء اليوم ممتاز ومعدل الانتظار مستقر. يُنصح بالحفاظ على نفس وتيرة النداء لتخفيف الطابور قبل الساعة 2:00 م.',
}

function readJson(storage, key) {
  try { return JSON.parse(storage.getItem(key) || '{}') } catch { return {} }
}

function getDailyStats(routeData) {
  const employee = readJson(window.localStorage, 'scq.employee.profile')
  const saved = readJson(window.sessionStorage, 'scq.employee.daily-performance')
  return { ...sampleDailyStats, ...employee.dailyPerformanceData, ...saved, ...routeData }
}

function Metric({ icon, label, value, unit, note, tone = 'purple', progress, badge }) {
  return <article className={`daily-stat-card daily-stat-card--${tone}`}>
    {badge && <span className="daily-stat-card__badge">{badge}</span>}
    <span className="daily-stat-card__icon"><i className={`bi ${icon}`} /></span>
    {progress !== undefined && <span className="daily-stat-card__ring" style={{ '--progress': `${Math.max(0, Math.min(100, Number(progress) || 0))}%` }} />}
    <small>{label}</small>
    <strong>{value}<em>{unit}</em></strong>
    <span className="daily-stat-card__note">{note}</span>
  </article>
}

async function renderDailyReport(stats, dateLabel) {
  await document.fonts?.ready
  const canvas = document.createElement('canvas')
  canvas.width = 1680
  canvas.height = 1080
  const ctx = canvas.getContext('2d')
  const colors = { purple: '#4b05d5', violet: '#7751e7', pale: '#f1efff', lime: '#a8ef39', ink: '#191f33', muted: '#77778d', border: '#eee9fc', white: '#ffffff', green: '#527b10', gray: '#858397' }
  const roundRect = (x, y, width, height, radius, fill, stroke) => {
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, radius)
    if (fill) { ctx.fillStyle = fill; ctx.fill() }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke() }
  }
  const text = (value, x, y, size, color = colors.ink, weight = 500, align = 'right', direction = 'rtl', maxWidth = 1500) => {
    ctx.save()
    ctx.direction = direction
    ctx.textAlign = align
    ctx.textBaseline = 'top'
    ctx.font = `${weight} ${size}px Cairo, Tahoma, sans-serif`
    ctx.fillStyle = color
    ctx.fillText(String(value ?? ''), x, y, maxWidth)
    ctx.restore()
  }
  const wrapText = (value, x, y, maxWidth, lineHeight, size, color, weight = 500) => {
    ctx.save()
    ctx.direction = 'rtl'
    ctx.textAlign = 'right'
    ctx.textBaseline = 'top'
    ctx.font = `${weight} ${size}px Cairo, Tahoma, sans-serif`
    ctx.fillStyle = color
    const words = String(value ?? '').split(/\s+/)
    let line = ''
    let row = 0
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word
      if (line && ctx.measureText(candidate).width > maxWidth) {
        ctx.fillText(line, x, y + row * lineHeight)
        line = word
        row += 1
      } else line = candidate
    }
    if (line) ctx.fillText(line, x, y + row * lineHeight)
    ctx.restore()
  }

  ctx.fillStyle = '#f8f6ff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  roundRect(24, 24, 1632, 122, 22, colors.white, colors.border)
  text('إحصائية سريعة للأداء اليومي', 1610, 47, 34, '#252940', 900)
  text(`ملخص أداء الشباك اليوم • ${dateLabel}`, 1610, 94, 18, colors.muted)

  const metrics = [
    { label: 'إجمالي التذاكر المنجزة', value: `${stats.completedTickets ?? 0}`, unit: 'تذكرة', note: `معدل إنجاز ${stats.completionTargetPercent ?? 0}% من المستهدف اليومي`, progress: stats.completionTargetPercent, icon: '▣' },
    { label: 'متوسط وقت الانتظار', value: `${stats.averageWaitMinutes ?? 0}`, unit: 'دقيقة', note: `أقل من الحد الأقصى بـ ${stats.waitImprovementPercent ?? 0}%`, icon: '◴', green: true, badge: 'ممتاز' },
    { label: 'التذاكر المتبقية في الانتظار', value: `${stats.waitingStudents ?? 0}`, unit: 'طلاب', note: `متوقع الانتهاء خلال ${stats.expectedWaitMinutes ?? 0} دقيقة`, icon: '♟', badge: 'قيد الانتظار' },
    { label: 'حالات الغياب / التحويل', value: `${stats.exceptionCount ?? 0}`, unit: 'حالات', note: `${stats.noShows ?? 0} غياب • ${stats.transfers ?? 0} تحويل`, icon: '↔', badge: 'اليوم' },
  ]
  metrics.forEach((metric, index) => {
    const x = 1285 - index * 410
    roundRect(x, 170, 370, 205, 20, colors.white, colors.border)
    roundRect(x + 307, 186, 43, 43, 12, metric.green ? colors.lime : '#e9e3ff')
    text(metric.icon, x + 328, 194, 23, metric.green ? colors.green : colors.purple, 800, 'center')
    if (metric.progress !== undefined) {
      ctx.beginPath(); ctx.arc(x + 43, 207, 17, 0, Math.PI * 2); ctx.strokeStyle = '#ede9fb'; ctx.lineWidth = 5; ctx.stroke()
      ctx.beginPath(); ctx.arc(x + 43, 207, 17, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(100, Number(metric.progress) || 0)) / 100); ctx.strokeStyle = colors.purple; ctx.lineWidth = 5; ctx.stroke()
    } else {
      roundRect(x + 16, 189, 105, 27, 14, metric.green ? '#efffdc' : colors.pale)
      text(metric.badge, x + 68, 195, 12, metric.green ? colors.green : colors.purple, 700, 'center')
    }
    text(metric.label, x + 350, 242, 17, '#6f6c82', 600)
    text(metric.value, x + 350, 270, 47, colors.ink, 900)
    text(metric.unit, x + 285, 294, 17, colors.muted, 500)
    roundRect(x + 16, 328, 338, 31, 9, colors.pale)
    text(metric.note, x + 342, 336, 13, metric.green ? colors.green : colors.purple, 700)
  })

  roundRect(24, 410, 806, 465, 20, colors.white, colors.border)
  roundRect(850, 410, 806, 465, 20, colors.white, colors.border)
  roundRect(1598, 426, 38, 38, 11, '#e9e3ff')
  text('▥', 1617, 432, 22, colors.purple, 800, 'center')
  text('توزيع الإنجاز خلال الفترات', 1578, 432, 23, '#29273e', 900, 'right', 'rtl', 290)
  roundRect(870, 432, 150, 32, 16, '#f0eaff')
  text(`إجمالي ${stats.completedTickets ?? 0} تذكرة`, 945, 440, 13, colors.purple, 700, 'center', 'rtl', 140)
  const periods = Array.isArray(stats.periods) ? stats.periods : []
  periods.forEach((period, index) => {
    const y = 515 + index * 130
    const percent = Math.max(0, Math.min(100, Number(period.percent ?? (Number(stats.completedTickets) ? Number(period.tickets) / Number(stats.completedTickets) * 100 : 0)) || 0))
    text(period.label, 1600, y, 18, '#29273e', 700)
    text(`${period.tickets ?? 0} تذكرة`, 925, y, 17, colors.purple, 700, 'left')
    roundRect(925, y + 34, 675, 16, 8, '#eeebff')
    roundRect(1600 - 675 * percent / 100, y + 34, 675 * percent / 100, 16, 8, colors.purple)
    text(`${percent}% من إجمالي إنجاز اليوم`, 1600, y + 61, 13, '#5c5a70')
  })
  roundRect(1598, 773, 38, 36, 10, colors.pale)
  text('◷', 1617, 781, 17, colors.purple, 700, 'center')
  text('ساعة الذروة المسجلة', 1578, 782, 13, colors.muted, 500, 'right', 'rtl', 190)
  text(stats.peakTime || '—', 950, 780, 16, colors.ink, 700, 'left', 'rtl', 220)

  roundRect(768, 426, 38, 38, 11, '#e9e3ff')
  text('☷', 787, 432, 22, colors.purple, 800, 'center')
  text('أكثر الخدمات طلبًا اليوم', 748, 432, 22, '#29273e', 900, 'right', 'rtl', 290)
  text('حسب عدد الطلبات', 75, 441, 13, colors.muted, 500, 'left', 'rtl', 170)
  const services = Array.isArray(stats.services) ? stats.services : []
  const serviceColors = [colors.purple, '#e8e1ff', '#e8e1ff', '#e8e1ff']
  const serviceTextColors = [colors.white, '#5d37d7', '#5d37d7', '#5d37d7']
  const serviceIcons = ['▤', '▣', '★', '•••']
  services.forEach((service, index) => {
    const y = 490 + index * 86
    roundRect(48, y, 758, 68, 14, '#f3f2ff')
    roundRect(745, y + 13, 43, 42, 11, serviceColors[index % 4])
    text(serviceIcons[index % 4], 766, y + 21, 20, index === 0 ? colors.white : colors.purple, 800, 'center')
    text(service.label, 728, y + 13, 17, '#343149', 700)
    text(service.description || ['الخدمة الأعلى طلبًا', 'البطاقة الجامعية', 'سجل أكاديمي', 'استفسارات وخدمات متنوعة'][index % 4], 728, y + 39, 13, colors.muted)
    roundRect(62, y + 20, 86, 28, 14, index === 0 ? colors.purple : '#e8e1ff')
    text(`${service.requests ?? 0} ${index === 2 ? 'طلبات' : 'طلب'}`, 105, y + 26, 13, index === 0 ? colors.white : '#554d78', 700, 'center')
  })

  roundRect(24, 900, 1632, 150, 20, '#e7dfff')
  roundRect(1585, 925, 42, 42, 12, colors.white)
  text('✦', 1606, 932, 22, colors.purple, 800, 'center')
  text('توصية سريعة للنظام', 1568, 921, 23, '#29273e', 900, 'right', 'rtl', 330)
  wrapText(stats.recommendation || 'لا توجد توصية حاليًا.', 1568, 968, 1450, 28, 16, colors.purple, 700)

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.96))
  if (!blob) throw new Error('تعذر تجهيز ملف PDF')
  return new Uint8Array(await blob.arrayBuffer())
}

async function renderWindowReport(performance, dateLabel, employee) {
  await document.fonts?.ready
  const canvas = document.createElement('canvas')
  canvas.width = 1680
  canvas.height = 1080
  const ctx = canvas.getContext('2d')
  const purple = '#4b05d5', pale = '#f1efff', ink = '#191f33', muted = '#77778d'
  const roundRect = (x, y, width, height, radius, fill, stroke) => {
    ctx.beginPath(); ctx.roundRect(x, y, width, height, radius)
    if (fill) { ctx.fillStyle = fill; ctx.fill() }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke() }
  }
  const text = (value, x, y, size, color = ink, weight = 500, align = 'right', direction = 'rtl', maxWidth = 1500) => {
    ctx.save(); ctx.direction = direction; ctx.textAlign = align; ctx.textBaseline = 'top'
    ctx.font = `${weight} ${size}px Cairo, Tahoma, sans-serif`; ctx.fillStyle = color
    ctx.fillText(String(value ?? ''), x, y, maxWidth); ctx.restore()
  }
  const wrap = (value, x, y, maxWidth, size, color = muted) => {
    ctx.save(); ctx.direction = 'rtl'; ctx.textAlign = 'right'; ctx.textBaseline = 'top'
    ctx.font = `500 ${size}px Cairo, Tahoma, sans-serif`; ctx.fillStyle = color
    let line = '', row = 0
    for (const word of String(value ?? '').split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word
      if (line && ctx.measureText(candidate).width > maxWidth) { ctx.fillText(line, x, y + row * (size + 9)); row += 1; line = word }
      else line = candidate
    }
    if (line) ctx.fillText(line, x, y + row * (size + 9))
    ctx.restore()
  }
  ctx.fillStyle = '#f8f6ff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
  roundRect(24, 24, 1632, 122, 22, '#fff', '#eee9fc')
  text('أداء الشباك ومؤشرات الكفاءة', 1610, 47, 34, '#252940', 900)
  text(`${employee.windowName || employee.department || 'شباك 1 (شؤون الطلاب)'} • ${dateLabel}`, 1610, 94, 18, muted)

  const reviews = Array.isArray(performance.reviews) ? performance.reviews : []
  const metrics = [
    { label: 'المعاملات المنجزة اليوم', value: performance.completedToday ?? 0, unit: 'معاملة', note: `زيادة ${performance.completedChangePercent ?? 0}% عن المعدل`, color: '#5b8a13' },
    { label: 'متوسط زمن المعاملة', value: performance.averageMinutes ?? 0, unit: 'دقيقة', note: `ضمن الهدف ${performance.averageTargetMinutes ?? 0} دقائق` },
    { label: 'معدل الالتزام بالنداء', value: `${performance.callCommitmentPercent ?? 0}%`, unit: '', note: 'استجابة فورية', color: '#5b8a13' },
    { label: 'تقييم رضا الطلاب', value: performance.studentRating ?? 0, unit: '/ 5', note: `من ${performance.reviewCount ?? reviews.length} تقييم` },
  ]
  metrics.forEach((metric, index) => {
    const x = 1285 - index * 410
    roundRect(x, 170, 370, 174, 20, '#fff', '#eee9fc')
    roundRect(x + 307, 186, 43, 43, 12, index === 0 || index === 2 ? '#a8ef39' : '#e9e3ff')
    text(['✓', '◴', '⚑', '★'][index], x + 328, 194, 22, purple, 800, 'center')
    text(metric.label, x + 350, 238, 17, '#6f6c82', 600)
    text(metric.value, x + 350, 263, 42, ink, 900)
    text(metric.unit, x + 280, 285, 15, muted)
    roundRect(x + 16, 310, 338, 24, 8, pale)
    text(metric.note, x + 342, 315, 12, metric.color || purple, 700)
  })

  roundRect(24, 370, 806, 325, 20, '#fff', '#eee9fc')
  roundRect(850, 370, 806, 325, 20, '#fff', '#eee9fc')
  text('تفاصيل جودة الخدمة والسرعة', 800, 391, 22, '#29273e', 900)
  text('مؤشرات مساعدة لتحسين تجربة الطالب', 800, 424, 14, muted)
  const quality = Array.isArray(performance.quality) ? performance.quality : []
  quality.forEach((item, index) => {
    const x = 48 + (index % 2) * 385
    const y = 470 + Math.floor(index / 2) * 92
    roundRect(x, y, 365, 74, 13, pale)
    text(item.label, x + 340, y + 12, 15, '#6540d4', 700)
    text(`${item.value ?? 0} ${item.unit || ''}`, x + 340, y + 38, 22, ink, 900)
  })
  text('توزيع المعاملات حسب الساعة (أوقات الذروة)', 1600, 391, 22, '#29273e', 900)
  text(`وقت الذروة ${performance.peakWindow || '—'}`, 1600, 424, 14, purple, 700)
  const hourly = Array.isArray(performance.hourlyTransactions) ? performance.hourlyTransactions : []
  const maxHourly = Math.max(1, ...hourly.map((item) => Number(item.count) || 0))
  const chartX = 890, chartY = 470, chartW = 720, chartH = 170
  hourly.forEach((item, index) => {
    const slotW = chartW / Math.max(1, hourly.length)
    const barW = Math.min(54, slotW * 0.48)
    const count = Number(item.count) || 0
    const barH = Math.max(12, count / maxHourly * 125)
    const x = chartX + index * slotW + (slotW - barW) / 2
    const y = chartY + 130 - barH
    roundRect(x, y, barW, barH, 10, count === maxHourly ? purple : '#c8baff')
    text(count, x + barW / 2, y - 23, 13, purple, 800, 'center', 'ltr')
    text(item.label, x + barW / 2, chartY + 138, 10, muted, 500, 'center')
  })

  roundRect(24, 715, 806, 285, 20, '#fff', '#eee9fc')
  roundRect(850, 715, 806, 285, 20, '#fff', '#eee9fc')
  text('أحدث تقييمات الطلاب للشباك', 800, 738, 22, '#29273e', 900)
  text('آراء الطلاب بعد إتمام معاملاتهم', 800, 770, 14, muted)
  const visibleReviews = reviews.length ? reviews.slice(0, 3) : [{ name: 'ملخص التقييمات', text: 'لا توجد تقييمات إضافية مسجلة للفترة الحالية.', rating: 0 }]
  visibleReviews.forEach((review, index) => {
    const y = 807 + index * 60
    text(`${review.name || 'طالب'}  ${'★'.repeat(Math.max(0, Math.min(5, Number(review.rating) || 0)))}`, 790, y, 13, '#537a0d', 700)
    wrap(review.text || '', 790, y + 21, 730, 11)
  })
  text('توزيع أنواع الخدمات المنجزة', 1600, 738, 22, '#29273e', 900)
  text('نسب الخدمات المقدمة للطلاب خلال الفترة المحددة', 1600, 770, 14, muted)
  const services = Array.isArray(performance.services) ? performance.services : []
  services.forEach((service, index) => {
    const y = 813 + index * 43
    const percent = Math.max(0, Math.min(100, Number(service.percent) || 0))
    text(service.label, 1600, y, 14, '#4d4b60', 600)
    text(`${percent}%`, 890, y, 14, purple, 800, 'left', 'ltr')
    roundRect(890, y + 22, 710, 9, 5, '#eeebff')
    roundRect(1600 - 710 * percent / 100, y + 22, 710 * percent / 100, 9, 5, service.tone === 'green' ? '#527b10' : service.tone === 'gray' ? '#858397' : purple)
  })
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.96))
  if (!blob) throw new Error('تعذر تجهيز ملف PDF')
  return new Uint8Array(await blob.arrayBuffer())
}

async function downloadDailyPdf(dailyStats, windowPerformance, dateLabel, employee) {
  const [dailyJpeg, performanceJpeg] = await Promise.all([
    renderDailyReport(dailyStats, dateLabel),
    renderWindowReport(windowPerformance, dateLabel, employee),
  ])
  const encoder = new TextEncoder()
  const parts = []
  let offset = 0
  const pushText = (value) => { const bytes = encoder.encode(value); parts.push(bytes); offset += bytes.length }
  const pushBytes = (bytes) => { parts.push(bytes); offset += bytes.length }
  const offsets = [0]
  pushText('%PDF-1.4\n%SCQ\n')
  const object = (number, content) => { offsets[number] = offset; pushText(`${number} 0 obj\n${content}\nendobj\n`) }
  const imageObject = (number, jpeg) => {
    offsets[number] = offset
    pushText(`${number} 0 obj\n<< /Type /XObject /Subtype /Image /Width 1680 /Height 1080 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`)
    pushBytes(jpeg)
    pushText('\nendstream\nendobj\n')
  }
  const pageContent = 'q\n842 0 0 541 0 0 cm\n/Im0 Do\nQ\n'
  const contentObject = (number) => object(number, `<< /Length ${encoder.encode(pageContent).length} >>\nstream\n${pageContent}endstream`)
  object(1, '<< /Type /Catalog /Pages 2 0 R >>')
  object(2, '<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>')
  object(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 541] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>')
  imageObject(4, dailyJpeg)
  contentObject(5)
  object(6, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 541] /Resources << /XObject << /Im0 7 0 R >> >> /Contents 8 0 R >>')
  imageObject(7, performanceJpeg)
  contentObject(8)
  const xrefOffset = offset
  pushText(`xref\n0 9\n0000000000 65535 f \n${offsets.slice(1, 9).map((entry) => `${String(entry).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 9 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`)
  const blob = new Blob(parts, { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `daily-and-window-performance-${new Date().toISOString().slice(0, 10)}.pdf`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function EmployeeDailyPerformancePage() {
  const location = useLocation()
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const employee = useMemo(() => readJson(window.localStorage, 'scq.employee.profile'), [])
  const stats = useMemo(() => getDailyStats(location.state?.employeeDailyPerformanceData), [location.state?.employeeDailyPerformanceData])
  const windowPerformance = useMemo(() => ({ ...sampleWindowPerformance, ...readJson(window.sessionStorage, 'scq.employee.performance'), ...employee.performanceData, ...location.state?.employeePerformanceData }), [employee.performanceData, location.state?.employeePerformanceData])
  const periods = Array.isArray(stats.periods) ? stats.periods : []
  const services = Array.isArray(stats.services) ? stats.services : []
  const employeeName = employee.name || window.sessionStorage.getItem('scq.employee.name') || 'الموظف'
  const dateLabel = new Intl.DateTimeFormat('ar-EG', { dateStyle: 'long' }).format(new Date())
  const exportPdf = async () => {
    setExporting(true)
    setExportError('')
    try { await downloadDailyPdf(stats, windowPerformance, dateLabel, employee) } catch { setExportError('تعذر إنشاء ملف PDF، حاول مرة أخرى.') } finally { setExporting(false) }
  }
  const metricCards = [
    { icon: 'bi-ticket-perforated-fill', label: 'إجمالي التذاكر المنجزة', value: stats.completedTickets ?? 0, unit: 'تذكرة', note: `معدل إنجاز ${stats.completionTargetPercent ?? 0}% من المستهدف اليومي`, tone: 'purple', progress: stats.completionTargetPercent },
    { icon: 'bi-stopwatch-fill', label: 'متوسط وقت الانتظار', value: stats.averageWaitMinutes ?? 0, unit: 'دقيقة', note: `أقل من الحد الأقصى بـ ${stats.waitImprovementPercent ?? 0}%`, tone: 'lime', badge: 'ممتاز' },
    { icon: 'bi-people-fill', label: 'التذاكر المتبقية في الانتظار', value: stats.waitingStudents ?? 0, unit: 'طلاب', note: `متوقع الانتهاء خلال ${stats.expectedWaitMinutes ?? 0} دقيقة`, tone: 'violet', badge: 'قيد الانتظار' },
    { icon: 'bi-arrow-left-right', label: 'حالات الغياب / التحويل', value: stats.exceptionCount ?? 0, unit: 'حالات', note: `${stats.noShows ?? 0} غياب • ${stats.transfers ?? 0} تحويل`, tone: 'purple', badge: 'اليوم' },
  ]

  return <div className="employee-daily-page" dir="rtl">
    <Navbar variant="employee" userName={employeeName} />
    <main className="employee-daily-main">
      <EmployeeHomeNavigation active="إحصائية سريعة للأداء اليومي" />
      <header className="employee-daily-hero">
        <div><span className="employee-daily-eyebrow"><i className="bi bi-graph-up-arrow" /> لوحة تحكم الموظف • شباك 1</span><h1>إحصائية سريعة للأداء اليومي</h1><p>ملخص فوري ومباشر لحركة الطابور وإنجازات شباك 1 (شؤون الطلاب) خلال اليوم</p></div>
        <span className="employee-daily-update"><i /> تحديث تلقائي • اليوم</span>
      </header>

      <section className="employee-daily-metrics" aria-label="ملخص الإحصائيات اليومية">
        {metricCards.map((card) => <Metric key={card.label} {...card} />)}
      </section>

      <div className="employee-daily-grid">
        <section className="employee-daily-panel employee-daily-periods">
          <header className="employee-daily-panel__header"><span className="employee-daily-panel__icon"><i className="bi bi-bar-chart-line-fill" /></span><div><h2>توزيع الإنجاز خلال الفترات</h2><p>توزيع المعاملات المنجزة حسب ساعات الدوام</p></div><b>إجمالي {stats.completedTickets ?? 0} تذكرة</b></header>
          <div className="employee-daily-period-list">
            {periods.map((period, index) => {
              const percent = Math.max(0, Math.min(100, Number(period.percent ?? (Number(stats.completedTickets) ? Number(period.tickets) / Number(stats.completedTickets) * 100 : 0)) || 0))
              return <article className="employee-daily-period" key={`${period.label}-${index}`}><div><span>{period.label}<i className="bi bi-sun-fill" /></span><strong>{percent}%</strong></div><div className="employee-daily-track"><i style={{ width: `${percent}%` }} /></div><small>{percent}% من إجمالي إنجاز اليوم</small></article>
            })}
          </div>
          <div className="employee-daily-peak"><span><i className="bi bi-clock-history" /> ساعة الذروة المسجلة</span><strong>{stats.peakTime || '—'}</strong></div>
        </section>

        <section className="employee-daily-panel employee-daily-services">
          <header className="employee-daily-panel__header"><span className="employee-daily-panel__icon"><i className="bi bi-card-checklist" /></span><div><h2>أكثر الخدمات طلبًا اليوم</h2><p>حسب عدد الطلبات</p></div></header>
          <div className="employee-daily-service-list">
            {services.map((service, index) => <article className="employee-daily-service" key={`${service.label}-${index}`}><span className={`employee-daily-service__icon tone-${index}`}><i className={`bi ${['bi-file-earmark-text', 'bi-person-vcard', 'bi-star', 'bi-three-dots'][index % 4]}`} /></span><div><strong>{service.label}</strong><small>{service.description || ['الخدمة الأعلى طلبًا', 'البطاقة الجامعية', 'سجل أكاديمي', 'استفسارات وخدمات متنوعة'][index % 4]}</small></div><b>{service.requests ?? 0} طلب</b></article>)}
          </div>
        </section>
      </div>

      <aside className="employee-daily-recommendation"><span className="employee-daily-recommendation__icon"><i className="bi bi-stars" /></span><div><strong>توصية سريعة للنظام</strong><p>{stats.recommendation || 'لا توجد توصية حاليًا.'}</p></div><button className="employee-daily-export" onClick={exportPdf} disabled={exporting}><i className={`bi ${exporting ? 'bi-hourglass-split' : 'bi-file-earmark-pdf'}`} /> {exporting ? 'جارٍ تجهيز PDF...' : 'تصدير ملخص اليوم (PDF)'}</button></aside>
      {exportError && <p className="employee-daily-export-error" role="alert">{exportError}</p>}
    </main>
  </div>
}
