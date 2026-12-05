import { useRef } from 'react'
import { Link } from 'react-router-dom'
import './LandingPage.css'
import Navbar from '../components/layout/Navbar.jsx'
import phoneMockup from '../assets/phone-mockup.png'

const benefits = [
  { icon: '◷', title: 'الانتظار من غير معلومة', text: 'الطالب يبقى عارف دوره ووقت انتظاره بدل ما يفضل واقف من غير ما يعرف.' },
  { icon: '↗', title: 'زحمة مش متوقعة', text: 'ضغط أقل على شباك الخدمات، خصوصًا وقت التسجيل والامتحانات.' },
  { icon: '◎', title: 'قرارات مبنية على بيانات', text: 'الإدارة تتابع حركة الأدوار وأوقات الذروة وتاخد قرارات أدق.' },
]

const services = [
  { icon: '▣', title: 'احجز من الموبايل', text: 'اختار الشباك والخدمة واحجز دورك في أي وقت ومن أي مكان.' },
  { icon: '▧', title: 'تذكرة رقمية بـ QR', text: 'استلم تذكرتك برقم آمن وكود QR جاهز لإظهاره عند الشباك.' },
  { icon: '◷', title: 'وقت انتظار متوقع', text: 'اعرف الوقت التقريبي لدورك وخطط يومك بشكل أفضل.' },
  { icon: '▤', title: 'طلبك ومستنداتك', text: 'تابع حالة طلبك وجهّز المستندات المطلوبة قبل ما توصل.' },
  { icon: '▥', title: 'توقع الازدحام', text: 'مؤشرات تساعدك تختار أنسب وقت لزيارة الخدمات.' },
  { icon: '♧', title: 'تنبيهات في وقتها', text: 'يوصلك تنبيه لما دورك يقرب عشان تفضل متابع من غير انتظار.' },
]

const steps = [
  { number: '01', icon: '▣', title: 'احجز دورك', text: 'اختار الخدمة والوقت المناسب، واستلم تذكرتك الرقمية بكود QR.' },
  { number: '02', icon: '♧', title: 'تابع من مكانك', text: 'تابع ترتيبك ووقت انتظارك، واستعد لما ييجي دورك.' },
  { number: '03', icon: '✓', title: 'احضر في وقتك', text: 'اتجه للشباك عند اقتراب دورك وأنجز طلبك بسهولة.' },
]

function PhoneMockup() {
  const deviceRef = useRef(null)
  const dragRef = useRef({ active: false, startX: 0 })

  const startPhoneDrag = (event) => {
    event.preventDefault()
    dragRef.current = { active: true, startX: event.clientX, startAngle: -2 }
    if (deviceRef.current) deviceRef.current.style.transition = "none"
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const rotatePhone = (event) => {
    if (!dragRef.current.active || !deviceRef.current) return
    const angle = Math.max(-40, Math.min(40, dragRef.current.startAngle + (event.clientX - dragRef.current.startX) * 0.8))
    deviceRef.current.style.transform = `rotate(${angle}deg)`
  }

  const resetPhone = () => {
    dragRef.current.active = false
    if (deviceRef.current) {
      deviceRef.current.style.transition = ''
      deviceRef.current.style.transform = ''
    }
  }

  return (
    <div
      className="phone-stage"
      aria-label="اسحبي لإمالة الهاتف يمينًا ويسارًا"
      onPointerDown={startPhoneDrag}
      onPointerMove={rotatePhone}
      onPointerUp={resetPhone}
      onPointerCancel={resetPhone}
    >
      <span className="phone-stage__glow" />
      <div className="phone-stage__device" ref={deviceRef}>
        <img draggable="false" className="phone-stage__mockup" src={phoneMockup} alt="الهاتف بإطار التطبيق وواجهة Smart Campus Queue" />
      </div>
      <span className="float-note float-note--top"><i>🔔</i> فاضل ٣ أدوار</span>
      <span className="float-note float-note--bottom">تابع دورك من مكانك <i>✓</i></span>
    </div>
  )
}

function QueueIllustration() {
  return (
    <div className="queue-illustration" aria-label="رسم توضيحي لطابور الطلاب">
      <div className="queue-illustration__card">
        <strong>طابور شؤون الطلاب</strong>
        {[0, 1, 2].map((item) => <div className="queue-line" key={item}><span /><i /></div>)}
        <div className="queue-line queue-line--active"><span>دورك</span><i /></div>
      </div>
      <span className="queue-illustration__orbit" />
    </div>
  )
}

function DashboardCard({ label, title, text, dark = false }) {
  const card = (
    <article className={`dashboard-card${dark ? ' dashboard-card--dark' : ''}`}>
      <small>{label}</small>
      <h3>{title}</h3>
      <p>{text}</p>
      <div className="dashboard-bars" aria-hidden="true">
        {[34, 60, 48, 82, 64, 74, 43, 28].map((height, index) => <i key={index} style={{ '--bar-height': `${height}%` }} />)}
      </div>
    </article>
  )

  return card
}

export default function LandingPage() {
  return (
    <div className="landing-page" id="top">
      <Navbar variant="landing" />

      <main>
        <section className="hero-section">
          <div className="hero-section__inner page-width">
            <div className="hero-copy">
              <div className="eyebrow"><span /> خدمات جامعية أذكى، ووقت أكتر ليك</div>
              <h1>دورك في الكلية،<br /><em>بقى أذكى.</em></h1>
              <p>احجز دورك من موبايلك، اعرف وقت الانتظار المتوقع، وخليك قريب من خدماتك من غير ما تضيع وقتك واقف في الطابور.</p>
              <div className="hero-actions">
                <Link className="button button--primary" to="/auth">شوف هيشتغل إزاي <span>←</span></Link>
                <a className="button button--outline" href="#features">اعرف أكتر</a>
              </div>
              <small className="hero-caption">خطوة ذكية لرحلة جامعية أسهل وأسرع</small>
              <div className="hero-points">
                <div><span>♧</span><strong>تنبيه مسبق</strong></div>
                <div><span>▦</span><strong>تذكرة QR</strong></div>
                <div><span>◷</span><strong>حجز ذكي</strong></div>
              </div>
            </div>
            <PhoneMockup />
          </div>
        </section>

        <section className="benefits-section section-pad" id="features">
          <div className="benefits-layout page-width">
            <QueueIllustration />
            <div className="section-copy">
              <span className="section-kicker">المشكلة اتحلت</span>
              <h2>مشوارك الجامعي يستاهل<br />يبقى أسهل</h2>
              <div className="benefit-list">
                {benefits.map((benefit) => (
                  <article className="benefit-item" key={benefit.title}>
                    <span className="benefit-item__icon">{benefit.icon}</span>
                    <div><h3>{benefit.title}</h3><p>{benefit.text}</p></div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="services-section section-pad" id="services">
          <div className="page-width">
            <div className="section-heading">
              <span className="section-kicker">من أول خطوة</span>
              <h2>كل خطوة في مكانها</h2>
              <p>من أول حجز الدور لحد استلام الخدمة، كل حاجة واضحة وسهلة وتتم من مكانك.</p>
            </div>
            <div className="services-grid">
              {services.map((service) => (
                <article className="service-card" key={service.title}>
                  <span className="service-card__icon">{service.icon}</span>
                  <h3>{service.title}</h3>
                  <p>{service.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="steps-section section-pad" id="steps">
          <div className="page-width">
            <div className="section-heading">
              <span className="section-kicker">رحلة بسيطة</span>
              <h2>من الحجز للمتابعة في ٣ خطوات</h2>
              <p>تجربة واضحة للطالب، وسير عمل منظم للشباك.</p>
            </div>
            <div className="steps-grid">
              {steps.map((step) => (
                <article className="step-card" key={step.number}>
                  <div className="step-card__top"><span>{step.icon}</span><small>الخطوة {step.number}</small></div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="campus-section section-pad" id="campus">
          <div className="page-width">
            <div className="section-heading">
              <span className="section-kicker">من داخل الكلية</span>
              <h2>رؤية أوضح لشغل الكلية</h2>
              <p>لوحة للموظفين عشان ينظموا الأدوار، ولوحة للإدارة عشان تتابع الأداء وتخطط بشكل أفضل.</p>
            </div>
            <div className="dashboard-grid">
              <DashboardCard label="لوحة الإدارة" title="قرارات مبنية على بيانات" text="تابع أوقات الذروة، أنماط الاستخدام، ومستوى تنظيم الخدمات." />
              <DashboardCard label="لوحة الموظف" title="طابور مرتب، وخدمة أسرع" text="اعرف الطلب التالي ونظّم حركة الشباك بخطوات واضحة." dark />
            </div>
            <div className="employee-access">
              <p>موظف بالكلية؟ ادخل إلى لوحة الموظف لمتابعة الطوابير وتنظيم حركة الشباك.</p>
              <Link to="/auth?role=employee">دخول الموظفين <span aria-hidden="true">←</span></Link>
            </div>
          </div>
        </section>

        <section className="booking-section" id="booking">
          <div className="booking-banner page-width">
            <Link className="booking-banner__button" to="/auth"><span>احجز دورك</span><span aria-hidden="true">←</span></Link>
            <div><h2>طابور أهدى، وقت أوفر، وخدمة جامعية أذكى</h2><p>تجربة جديدة بتنظم طابورك وبتخلي رحلتك أسهل من أول الحجز لحد الخدمة.</p></div>
          </div>
        </section>
      </main>
    </div>
  )
}


























