import { Link, useSearchParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar.jsx'
import './AuthPage.css'
import createUserIcon from '../assets/auth-create-user.svg'
import purpleCheck from '../assets/auth-check-purple.svg'
import createArrow from '../assets/auth-support.svg'
import loginIcon from '../assets/auth-login-arrow.svg'
import greenCheck from '../assets/auth-check-green.svg'
import loginArrow from '../assets/auth-login.svg'

const choices = [
  {
    id: 'create',
    label: 'مستخدم جديد',
    icon: createUserIcon,
    title: 'إنشاء حساب جديد',
    description: 'مستجد أو تسجل لأول مرة في منظومة الطوابير الذكية؟',
    points: [
      'حجز أدوار سريعة في شؤون الطلاب، الخزينة، والمكتبة',
      'استلام إشعارات حية وتنبيهات مسبقة قبل دورك',
      'إمكانية ربط حسابك بالرقم القومي والبريد الجامعي',
    ],
    action: 'إنشاء حساب طالب أو موظف جديد',
    note: 'يتطلب الرقم القومي أو البريد الإلكتروني',
    to: '/student/account',
    tone: 'create',
  },
  {
    id: 'login',
    label: 'الوصول السريع',
    icon: loginIcon,
    title: 'تسجيل الدخول',
    description: 'لديك حساب بالفعل كطالب أو موظف بالكلية؟',
    points: [
      'متابعة حجز تذكرتك الحالية ورقمك فوراً',
      'مراجعة سجل المواعيد والمعاملات السابقة',
      'الدخول السريع عبر بوابة جامعة المنصورة (Mansoura Portal)',
    ],
    action: 'تسجيل الدخول إلى حسابك',
    note: 'متاح لكافة طلاب وموظفي الكلية',
    to: '/student/login',
    tone: 'login',
  },
]

const employeeChoices = [
  {
    id: 'create', label: 'موظف جديد', icon: createUserIcon, title: 'إنشاء حساب موظف',
    description: 'سجّل بياناتك الوظيفية للوصول إلى أدوات إدارة الشباك وخدمات الكلية.',
    points: ['إدارة الطوابير والطلبات المسندة إليك', 'متابعة حركة المراجعين وحالة الشباك', 'الوصول إلى تقارير ومؤشرات الأداء'],
    action: 'إنشاء حساب موظف', note: 'لمنسوبي الكلية والإدارة', to: '/employee/register', tone: 'create',
  },
  {
    id: 'login', label: 'الوصول السريع', icon: loginIcon, title: 'تسجيل دخول الموظفين',
    description: 'لديك حساب موظف بالفعل؟ تابع إدارة الشباك وخدمة الطلاب.',
    points: ['متابعة الطابور والتذاكر الحالية', 'مراجعة الطلبات والمستندات', 'إدارة الشباك ومتابعة الأداء'],
    action: 'تسجيل الدخول كموظف', note: 'للموظفين المسجلين بالمنظومة', to: '/employee/login', tone: 'login',
  },
]
function ChoiceCard({ choice }) {
  const isCreate = choice.tone === 'create'
  const checkIcon = isCreate ? purpleCheck : greenCheck
  return (
    <article className={`auth-choice auth-choice--${choice.tone}`}>
      {isCreate && <span className="auth-choice__highlight"><span aria-hidden="true">✨</span> حساب جديد</span>}
      <div className="auth-choice__content">
        <div className="auth-choice__top">
          <span className={`auth-choice__tag auth-choice__tag--${choice.tone}`}>{choice.label}</span>
          <span className="auth-choice__icon"><img src={choice.icon} alt="" /></span>
        </div>
        <div className="auth-choice__heading">
          <h2>{choice.title}</h2>
          <p>{choice.description}</p>
        </div>
        <ul className="auth-choice__points">
          {choice.points.map((point) => (
            <li key={point}><span>{point}</span><span className={`auth-choice__check auth-choice__check--${choice.tone}`}><img src={checkIcon} alt="" /></span></li>
          ))}
        </ul>
      </div>
      <div className="auth-choice__actions">
        <Link className={`auth-choice__button auth-choice__button--${choice.tone}`} to={choice.to}>
          <img src={isCreate ? createArrow : loginArrow} alt="" />
          <span>{choice.action}</span>
        </Link>
        <small>{choice.note}</small>
      </div>
    </article>
  )
}

export default function AuthPage() {
  const [searchParams] = useSearchParams()
  const isEmployee = searchParams.get('role') === 'employee'
  const activeChoices = isEmployee ? employeeChoices : choices
  return (
    <div className="auth-page" dir="rtl">
      <Navbar variant="account" />
      <main className="auth-main">
        <div className="auth-main__inner">
          <section className="auth-intro" aria-labelledby="auth-title">
            <span className="auth-intro__badge"><span />{isEmployee ? 'بوابة الخدمات الذكية للموظفين' : 'بوابة الخدمات الذكية للطلاب والموظفين'}</span>
            <h1 id="auth-title"><span>أهلاً بك في</span><strong>Smart Campus Queue</strong></h1>
            <p>{isEmployee ? 'اختر تسجيل الدخول إلى حسابك الوظيفي أو أنشئ حساب موظف جديدًا للبدء.' : 'اختر ما ترغب بالقيام به للبدء في تنظيم وحجز دورك بخدمات الكلية بكل سهولة وسرعة دون عناء الانتظار'}</p>
          </section>

          <section className="auth-choices" aria-label={isEmployee ? 'اختيار تسجيل الدخول أو إنشاء حساب موظف' : 'اختيار تسجيل الدخول أو إنشاء حساب طالب'}>
            {activeChoices.map((choice) => <ChoiceCard key={choice.id} choice={choice} />)}
          </section>
</div>
      </main>
    </div>
  )
}











