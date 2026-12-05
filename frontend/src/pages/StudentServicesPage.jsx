import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import BookingSteps from '../components/booking/BookingSteps.jsx'
import { loadSummary } from '../api.js'
import './StudentServicesPage.css'

const filters = ['الكل (٦ خدمات)', 'شؤون الطلاب', 'الخزينة', 'التسجيل والإرشاد', 'رعاية الشباب', 'الدراسات العليا', 'العيادات الطبية']

const serviceOptions = [
  {
    id: 'student-success', department: 'شؤون الطلاب', category: 'شؤون الطلاب', title: 'استخراج بيان نجاح / شهادة تخرج',
    description: 'احصل على بيان النجاح أو شهادة التخرج المعتمدة، مع إمكانية استلامها إلكترونيًا أو من مقر الكلية.',
    icon: 'bi-award', status: 'الأكثر طلبًا', statusTone: 'popular', tags: ['بيان نجاح', 'شهادة التخرج', 'الفرقة النهائية'], wait: '٥ دقائق', demand: 'منخفض',
  },
  {
    id: 'treasury', department: 'الخزينة', category: 'الخزينة', title: 'سداد الرسوم والمعاملات المالية',
    description: 'استعلم عن الرسوم الدراسية، واطبع إيصال الدفع أو تابع طلب الاسترداد المالي.',
    icon: 'bi-cash-coin', status: 'متاح الآن', statusTone: 'available', tags: ['استعلام الرسوم', 'سداد نقدي', 'إيصال الدفع'], wait: '٨ دقائق', demand: 'متوسط',
  },
  {
    id: 'registration', department: 'التسجيل والإرشاد', category: 'التسجيل والإرشاد', title: 'التسجيل والإرشاد الأكاديمي',
    description: 'تابع خطتك الدراسية، وسجل مقرراتك، أو قدّم طلب تعديل الجدول الدراسي.',
    icon: 'bi-journal-bookmark', status: 'كثافة مرتفعة', statusTone: 'busy', tags: ['تعديل الجدول', 'تسجيل المقررات', 'الإرشاد الأكاديمي'], wait: '١٢ دقيقة', demand: 'مرتفع',
  },
  {
    id: 'youth', department: 'رعاية الشباب', category: 'رعاية الشباب', title: 'رعاية الشباب والأنشطة',
    description: 'سجل في الأنشطة والفعاليات الطلابية، واطّلع على فرص المشاركة داخل الكلية.',
    icon: 'bi-people', status: 'خدمة متاحة', statusTone: 'available', tags: ['الأنشطة الطلابية', 'الرحلات', 'المشاركة'], wait: '٦ دقائق', demand: 'منخفض',
  },
  {
    id: 'graduate', department: 'الدراسات العليا', category: 'الدراسات العليا', title: 'الدراسات العليا والبحوث',
    description: 'قدّم طلبات الدراسات العليا، وتابع تسجيل الرسائل العلمية والخدمات البحثية.',
    icon: 'bi-mortarboard', status: 'متاح الآن', statusTone: 'available', tags: ['تسجيل الدراسات', 'الرسائل العلمية', 'البحث'], wait: '١٠ دقائق', demand: 'متوسط',
  },
  {
    id: 'clinic', department: 'العيادات الطبية', category: 'العيادات الطبية', title: 'العيادات الطبية والبطاقات الصحية',
    description: 'احجز موعدًا بالعيادة، أو تابع إصدار البطاقة الصحية والخدمات الطبية للطلاب.',
    icon: 'bi-heart-pulse', status: 'خدمة متاحة', statusTone: 'available', tags: ['حجز طبي', 'البطاقة الصحية', 'العيادة'], wait: '٧ دقائق', demand: 'منخفض',
  },
]

export default function StudentServicesPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const studentName = location.state?.student?.name || window.sessionStorage.getItem('scq.student.name') || 'الطالب'
  const [dashboardData, setDashboardData] = useState(location.state?.dashboardData || {})
  useEffect(() => { loadSummary().then((d) => setDashboardData({ openWindows: d.open_counters, averageWaitMinutes: d.avg_wait_minutes })).catch(() => {}) }, [])
  const initialCategory = location.state?.selectedService || 'شؤون الطلاب'
  const [selectedFilter, setSelectedFilter] = useState('الكل (٦ خدمات)')
  const [selectedId, setSelectedId] = useState(() => serviceOptions.find((service) => service.category === initialCategory || service.department === initialCategory)?.id || serviceOptions[0].id)
  const [search, setSearch] = useState('')
  const selectedService = serviceOptions.find((service) => service.id === selectedId) || serviceOptions[0]
  const visibleServices = useMemo(() => serviceOptions.filter((service) => {
    const matchesFilter = selectedFilter.startsWith('الكل') || service.category === selectedFilter
    const query = search.trim().toLocaleLowerCase('ar')
    const matchesSearch = !query || `${service.title} ${service.department} ${service.tags.join(' ')}`.toLocaleLowerCase('ar').includes(query)
    return matchesFilter && matchesSearch
  }), [search, selectedFilter])

  return (
    <div className="student-services-page" dir="rtl">
      <Navbar variant="student" userName={studentName} />
      <main className="student-services-main">
        <BookingSteps />
        <div className="services-intro-row">
          <header className="services-heading">
            <span className="services-heading__eyebrow"><i className="bi bi-stars" /> بوابة الخدمات الجامعية</span>
            <h1>الخطوة ١: حدد الخدمة المطلوبة</h1>
            <p>اختر المعاملة التي ترغب بإنجازها اليوم من الخدمات الطلابية، وذلك لتحديد المستندات المطلوبة ومكان شباك الانتظار في الكلية. يمكنك البحث والوصول إلى تذكرتك بشكل سريع.</p>
          </header>
          <div className="services-open-status"><span className="services-open-status__icon"><i className="bi bi-ticket-perforated" /></span><div><strong>{dashboardData.openWindows ?? 15} شباكًا</strong><small>متوسط الانتظار العام: {dashboardData.averageWaitMinutes ?? 5} دقائق / للطالب</small></div><span className="services-open-status__pill"><i />مفتوح الآن</span></div>
        </div>

        <div className="services-toolbar">
          <div className="services-filters" aria-label="تصفية الخدمات">
            {filters.map((filter) => <button type="button" key={filter} className={selectedFilter === filter ? 'is-active' : ''} onClick={() => setSelectedFilter(filter)}>{filter}</button>)}
          </div>
          <label className="services-search"><i className="bi bi-search" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث باسم الخدمة، الإدارة أو التخصص..." /><kbd>/</kbd></label>
        </div>

        <section className="services-grid" aria-label="الخدمات المتاحة">
          {visibleServices.map((service) => <button type="button" key={service.id} className={`service-option-card${selectedId === service.id ? ' is-selected' : ''}`} onClick={() => setSelectedId(service.id)} aria-pressed={selectedId === service.id}>
            {selectedId === service.id && <span className="service-option-card__selected"><i className="bi bi-check-circle-fill" /> اختيارك الحالي</span>}
            <div className="service-option-card__top"><span className={`service-option-card__status service-option-card__status--${service.statusTone}`}><i />{service.status}</span><span className="service-option-card__icon"><i className={`bi ${service.icon}`} /></span></div>
            <div className="service-option-card__copy"><small>{service.department}</small><h2>{service.title}</h2><p>{service.description}</p></div>
            <div className="service-option-card__tags">{service.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
            <div className="service-option-card__meta"><span><i className="bi bi-clock" /> متوسط الانتظار <strong>{service.wait}</strong></span><span>الضغط الحالي <strong className={`service-option-card__demand service-option-card__demand--${service.demand === 'منخفض' ? 'low' : service.demand === 'مرتفع' ? 'high' : 'medium'}`}>{service.demand}</strong></span></div>
          </button>)}
          {!visibleServices.length && <div className="services-empty"><i className="bi bi-search" /><strong>لم نعثر على خدمة مطابقة</strong><span>جرّب كلمة بحث أخرى أو اختر تصنيفًا مختلفًا.</span></div>}
        </section>

        <div className="services-guidance"><i className="bi bi-info-circle" /><span>تأكد من اختيار الخدمة المناسبة، وستظهر لك المستندات المطلوبة في الخطوة التالية.</span></div>
      </main>
      <div className="service-selection-bar">
        <div className="service-selection-bar__summary"><span className="service-selection-bar__check"><i className="bi bi-check-lg" /></span><div><small>الخدمة المحددة الآن</small><strong>{selectedService.title}</strong><span>{selectedService.department} • متوسط الانتظار {selectedService.wait}</span></div></div>
        <div className="service-selection-bar__actions"><button type="button" className="service-selection-bar__continue" onClick={() => navigate(`/student/services/${selectedService.id}/subservices`, { state: { service: selectedService, student: location.state?.student, dashboardData } })}><span>متابعة</span><i className="bi bi-arrow-left" /></button></div>
      </div>
    </div>
  )
}
