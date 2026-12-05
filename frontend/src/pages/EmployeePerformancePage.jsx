import { useMemo } from 'react'
import { useLocation } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import EmployeeHomeNavigation from '../components/layout/EmployeeHomeNavigation.jsx'
import './EmployeePerformancePage.css'

const profileKey = 'scq.employee.profile'

const demoPerformance = {
  completedToday: 42,
  completedChangePercent: 12,
  averageMinutes: 4.2,
  averageTargetMinutes: 5,
  callCommitmentPercent: 98,
  studentRating: 4.9,
  reviewCount: 55,
  peakWindow: '11 ص - 12 م',
  quality: [
    { key: 'fastest', label: 'أسرع معاملة', value: 1.5, unit: 'دقيقة', icon: 'bi-lightning-charge-fill', tone: 'green' },
    { key: 'wait', label: 'متوسط انتظار الطالب', value: 8, unit: 'دقائق', icon: 'bi-hourglass-split', tone: 'purple' },
    { key: 'transfer', label: 'تذاكر محولة', value: 3, unit: 'تذاكر', icon: 'bi-arrow-left-right', tone: 'purple' },
    { key: 'noShow', label: 'حالات عدم الحضور', value: 2, unit: 'حالات', icon: 'bi-person-x-fill', tone: 'red' },
  ],
  hourlyTransactions: [
    { label: '9 ص - 10 ص', count: 5 },
    { label: '10 ص - 11 ص', count: 8 },
    { label: '11 ص - 12 م', count: 14 },
    { label: '12 م - 1 م', count: 11 },
    { label: '1 م - 2 م', count: 8 },
    { label: '2 م - 3 م', count: 4 },
  ],
  services: [
    { label: 'استخراج شهادة قيد', percent: 45, tone: 'purple' },
    { label: 'تجديد كارنيه', percent: 25, tone: 'violet' },
    { label: 'بيان درجات', percent: 20, tone: 'green' },
    { label: 'أخرى', percent: 10, tone: 'gray' },
  ],
  reviews: [
    { name: 'سارة محمود • الفرقة الثالثة', text: 'سرعة ممتازة في استخراج شهادة القيد، والموظف تعامل باحترام وأنهى الإجراء في دقائق.', rating: 5 },
    { name: 'يوسف إبراهيم • الفرقة الأولى', text: 'النظام واضح والإجراءات سهلة، وتم توجيهي للخدمة المناسبة بسرعة.', rating: 5 },
    { name: 'ندى عادل • الفرقة الرابعة', text: 'تجربة سلسة ومنظمة، شكرًا لكم على حسن التنظيم.', rating: 5 },
  ],
}

function readEmployee() {
  try { return JSON.parse(window.localStorage.getItem(profileKey) || '{}') } catch { return {} }
}

function readSavedPerformance() {
  try { return JSON.parse(window.sessionStorage.getItem('scq.employee.performance') || '{}') } catch { return {} }
}

function MetricCard({ icon, label, value, suffix, footnote, tone = 'purple', rating = false }) {
  return <article className={`performance-metric performance-metric--${tone}`}>
    <span className="performance-metric__icon"><i className={`bi ${icon}`} /></span>
    <small>{label}</small>
    <strong className={rating ? 'performance-metric__value--rating' : ''}>{value}<em>{suffix}</em></strong>
    <b><i className="bi bi-lightning-charge-fill" /> {footnote}</b>
  </article>
}

export default function EmployeePerformancePage() {
  const location = useLocation()
  const employee = useMemo(readEmployee, [])
  const performance = useMemo(() => ({ ...demoPerformance, ...readSavedPerformance(), ...employee.performanceData, ...location.state?.employeePerformanceData }), [employee.performanceData, location.state?.employeePerformanceData])
  const hourlyTransactions = Array.isArray(performance.hourlyTransactions) ? performance.hourlyTransactions : demoPerformance.hourlyTransactions
  const services = Array.isArray(performance.services) ? performance.services : demoPerformance.services
  const quality = Array.isArray(performance.quality) ? performance.quality : demoPerformance.quality
  const reviews = Array.isArray(performance.reviews) ? performance.reviews : demoPerformance.reviews
  const maxHourlyCount = Math.max(1, ...hourlyTransactions.map((item) => Number(item.count) || 0))
  const employeeName = employee.name || window.sessionStorage.getItem('scq.employee.name') || 'الموظف'
  const peakPeriod = performance.peakWindow || hourlyTransactions.reduce((peak, item) => (Number(item.count) > Number(peak?.count || 0) ? item : peak), null)?.label || '—'

  return <div className="employee-performance-page" dir="rtl">
    <Navbar variant="employee" userName={employeeName} />
    <main className="employee-performance-main">
      <EmployeeHomeNavigation active="أداء الشباك" />

      <header className="employee-performance-hero">
        <div>
          <span className="employee-performance-hero__eyebrow"><i className="bi bi-graph-up-arrow" /> مؤشرات الأداء اليومي</span>
          <h1>أداء الشباك ومؤشرات الكفاءة</h1>
          <p>متابعة لحظية لمعدلات إنجاز المعاملات، ومتوسط زمن الخدمة، ومؤشرات رضا الطلاب في {employee.windowName || employee.department || 'شباك 1 (شؤون الطلاب)'}.</p>
        </div>
        <span className="employee-performance-hero__status"><i /> الشباك نشط • أداء ممتاز</span>
      </header>

      <section className="employee-performance-metrics" aria-label="مؤشرات الأداء الرئيسية">
        <MetricCard icon="bi-check2-circle" label="المعاملات المنجزة اليوم" value={performance.completedToday ?? 0} suffix="معاملة" footnote={`زيادة ${performance.completedChangePercent ?? 0}% عن المعدل`} tone="green" />
        <MetricCard icon="bi-stopwatch" label="متوسط زمن المعاملة" value={performance.averageMinutes ?? 0} suffix="دقيقة" footnote={`ضمن الهدف ${performance.averageTargetMinutes ?? 0} دقائق`} />
        <MetricCard icon="bi-megaphone-fill" label="معدل الالتزام بالنداء" value={`${performance.callCommitmentPercent ?? 0}%`} suffix="" footnote="استجابة فورية" tone="lime" />
        <MetricCard icon="bi-star-fill" label="تقييم رضا الطلاب" value={performance.studentRating ?? 0} suffix="/ 5" footnote={`من ${performance.reviewCount ?? reviews.length} تقييم`} rating />
      </section>

      <div className="employee-performance-grid">
        <div className="employee-performance-visuals">
          <section className="performance-card performance-hourly">
            <header className="performance-card__header">
              <span className="performance-card__icon"><i className="bi bi-speedometer2" /></span>
              <div><h2>توزيع المعاملات حسب الساعة (أوقات الذروة)</h2><p>عدد المعاملات المنجزة خلال ساعات الدوام</p></div>
              <span className="performance-peak"><i className="bi bi-clock-fill" /> الذروة {peakPeriod}</span>
            </header>
            <div className="performance-chart" role="img" aria-label="رسم بياني بعدد المعاملات حسب الساعة">
              {hourlyTransactions.map((item, index) => {
                const count = Number(item.count) || 0
                const height = Math.max(8, count / maxHourlyCount * 100)
                const isPeak = count === maxHourlyCount
                return <div className={`performance-chart__column${isPeak ? ' is-peak' : ''}`} key={`${item.label}-${index}`}>
                  <span className="performance-chart__count">{count}</span>
                  <div className="performance-chart__bar-wrap"><i style={{ height: `${height}%` }} /></div>
                  <small>{item.label}</small>
                </div>
              })}
            </div>
          </section>

          <section className="performance-card performance-services">
            <header className="performance-card__header">
              <span className="performance-card__icon"><i className="bi bi-pie-chart" /></span>
              <div><h2>توزيع أنواع الخدمات المنجزة</h2><p>نسب الخدمات المقدمة للطلاب خلال الفترة المحددة</p></div>
            </header>
            <div className="performance-service-list">
              {services.map((service, index) => <div className="performance-service" key={`${service.label}-${index}`}>
                <div><span><i className={`performance-service__dot tone-${service.tone || 'purple'}`} />{service.label}</span><b>{service.percent}%</b></div>
                <div className="performance-service__track"><i className={`tone-${service.tone || 'purple'}`} style={{ width: `${Math.max(0, Math.min(100, Number(service.percent) || 0))}%` }} /></div>
              </div>)}
            </div>
          </section>
        </div>

        <aside className="employee-performance-side">
          <section className="performance-card performance-quality">
            <header className="performance-card__header">
              <span className="performance-card__icon"><i className="bi bi-speedometer2" /></span>
              <div><h2>تفاصيل جودة الخدمة والسرعة</h2><p>مؤشرات مساعدة لتحسين تجربة الطالب</p></div>
            </header>
            <div className="performance-quality__grid">
              {quality.map((item, index) => <article className={`performance-quality__item tone-${item.tone || 'purple'}`} key={item.key || `${item.label}-${index}`}>
                <span><i className={`bi ${item.icon || 'bi-check-circle'}`} /> {item.label}</span>
                <strong>{item.value}<em>{item.unit}</em></strong>
              </article>)}
            </div>
          </section>

          <section className="performance-card performance-reviews">
            <header className="performance-card__header">
              <span className="performance-card__icon"><i className="bi bi-chat-square-heart" /></span>
              <div><h2>أحدث تقييمات الطلاب للشباك</h2><p>آراء الطلاب بعد إتمام معاملاتهم</p></div>
              <span className="performance-reviews__badge">ممتاز</span>
            </header>
            <div className="performance-review-list">
              {reviews.map((review, index) => <article className="performance-review" key={`${review.name}-${index}`}>
                <div><strong>{review.name}</strong><span aria-label={`${review.rating} من 5 نجوم`}>{'★'.repeat(Math.max(0, Math.min(5, Number(review.rating) || 0)))}</span></div>
                <p>{review.text}</p>
              </article>)}
            </div>
          </section>
        </aside>
      </div>
    </main>
  </div>
}
