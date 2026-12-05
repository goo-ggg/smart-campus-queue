import './BookingSteps.css'

const steps = [
  { label: 'اختيار الخدمة', detail: 'حدد الخدمة المطلوبة' },
  { label: 'المستندات والمتطلبات', detail: 'ارفع الملفات اللازمة' },
  { label: 'تحديد الموعد والوقت', detail: 'اختر وقت الحضور' },
  { label: 'تأكيد التذكرة', detail: 'استلم رقم دورك' },
]

export default function BookingSteps({ currentStep = 0 }) {
  return <ol className="booking-steps" aria-label="خطوات حجز الدور">
    {steps.map((step, index) => <li className={index === currentStep ? 'is-current' : index < currentStep ? 'is-complete' : ''} key={step.label}>
      <span className="booking-steps__number">{index < currentStep ? <i className="bi bi-check-lg" /> : index + 1}</span>
      <span className="booking-steps__text"><strong>{step.label}</strong><small>{step.detail}</small></span>
    </li>)}
  </ol>
}
