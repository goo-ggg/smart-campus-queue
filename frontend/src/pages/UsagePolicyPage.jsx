import Navbar from '../components/layout/Navbar.jsx'
import { useLocation } from 'react-router-dom'
import './UsagePolicyPage.css'

const sections = [
  {
    id: 'scope', number: '١', title: 'القبول بالاتفاقية ونطاق الخدمة',
    content: <>تُعد منصة <b>Smart Campus Queue</b> نظامًا رسميًا معتمدًا لكلية التربية النوعية بجامعة المنصورة. باستخدام النظام يوافق المستخدم على تنظيم إدارة طوابير الطلاب والمراجعين عبر الخدمات الرقمية وحجوزات مسبقة للخدمات الإدارية، بما يشمل:</>,
    services: ['إدارة شؤون الطلاب واستخراج الشهادات', 'المعاملات المالية والخزينة وسداد الرسوم', 'شؤون الخريجين والدراسات العليا', 'المكاتب الإدارية ومكتب عميد/وكيل الكلية'],
  },
  {
    id: 'integration', number: '٢', title: 'سياسة الربط التقني مع بوابة جامعة المنصورة',
    content: <>تعتمد المنصة آليات تكامل مباشر وآمن مع البنية الرقمية المركزية لجامعة المنصورة وفق معايير الأمان المعتمدة لدى مركز تقنية الاتصالات والمعلومات (CITC):</>,
    points: [
      ['التكامل الموحد مع نظام ابن الهيثم لإدارة شؤون الطلاب', 'مطابقة دقيقة لبيانات الطالب المسجلة ومزامنة فورية لحركة الخدمة لتجنب التعارض بين الأنظمة.'],
      ['التحقق بالبريد الجامعي المعتمد (mans.edu.eg)', 'يشترط استخدام البريد الأكاديمي الرسمي أو الرقم القومي المسجل لدى قواعد بيانات الجامعة لتسجيل الدخول.'],
      ['تشفير كامل لكافة القنوات والاتصالات (SSL/TLS 256-bit)', 'تشمل ذلك كافة الاستعلامات البرمجية والبيانات المتبادلة بين المنصة وسيرفرات الجامعة لضمان أعلى درجات الحماية.'],
    ],
  },
  {
    id: 'data', number: '٣', title: 'البيانات المجمعة وأوجه استخدامها',
    content: 'تلتزم الكلية بعدم جمع إلا الحد الأدنى من البيانات الضرورية لتشغيل الخدمة الرقمية وتحسينها، وتشمل:',
    data: [
      ['بيانات الهوية الشخصية', 'الاسم الرباعي، الرقم القومي، رقم الطالب الجامعي.'],
      ['البيانات الأكاديمية', 'القسم العلمي، الفرقة الدراسية، والبريد الإلكتروني الجامعي.'],
      ['بيانات الحجز وسجل الخدمة', 'نوع الخدمة، توقيت الحجز، الشباك، ووزن/أثر الخدمة.'],
      ['مؤشرات الجودة والتقييم', 'تقييم الخدمة وملاحظات تحسين الأداء بعد إتمام المعاملة.'],
    ],
  },
  {
    id: 'responsibilities', number: '٤', title: 'مسؤوليات وواجبات المستخدم',
    bullets: [
      'الالتزام بالمواعيد المحددة في التذكرة الرقمية؛ التأخر لأكثر من ٥ دقائق يؤدي لإلغاء الحجز وإعادة الدخول في آخر طابور الخدمة.',
      'حظر المحاولات الوهمية: يُحظر الحجز المتكرر أو الوهمي بغرض حجز الدور، وقد يؤدي ذلك إلى تعليق الحساب لمدة ٧ أيام عمل.',
      'حماية بيانات الدخول: الطالب مسؤول مسؤولية تامة عن سرية بياناته وعدم مشاركة كلمة المرور مع أي طرف.',
    ],
  },
  {
    id: 'privacy', number: '٥', title: 'سرية وأمان البيانات والامتثال',
    content: 'تخضع جميع البيانات لمعايير الأمان واللوائح المصرية وقوانين حماية البيانات الشخصية. لا تُخزن البيانات الحساسة خارج الخوادم المعتمدة لجامعة المنصورة، ولا تتم مشاركتها أو بيعها لأي أطراف تجارية أو إعلانية أو لجهة خارج الجامعة إلا بأمر قضائي.',
    notice: 'كافة البيانات محمية ومشفرة وفقًا لأحدث المعايير المعمول بها في لائحة نظم الجامعات المصرية.',
  },
  {
    id: 'support', number: '٦', title: 'الدعم الفني والتواصل',
    content: 'في حال وجود استفسارات، شكاوى تتعلق بتسجيل الدخول أو الرغبة في تحديث البيانات غير المتطابقة، يرجى التواصل مع الجهات المختصة داخل الكلية:',
    contacts: [
      ['وحدة الخدمات الإلكترونية (IT)', 'المهندس / أ.د. أحمد – مسؤول التقنية', 'it_spec@mans.edu.eg'],
      ['مكتب شؤون الطلاب والتسجيل', 'للاستفسار حول الحسابات والبيانات الأكاديمية', 'داخلي: 1204'],
    ],
  },
]

function PolicySection({ section }) {
  return (
    <section className="policy-card" id={section.id}>
      <h2><span className="policy-card__number">{section.number}</span>{section.title}</h2>
      {section.content && <p className="policy-card__copy">{section.content}</p>}
      {section.services && <div className="policy-services">{section.services.map((item) => <div key={item}><i className="bi bi-circle-fill" />{item}</div>)}</div>}
      {section.points && <div className="policy-points">{section.points.map(([title, body]) => <article key={title}><strong><i className="bi bi-check-circle-fill" />{title}</strong><p>{body}</p></article>)}</div>}
      {section.data && <div className="policy-data-grid">{section.data.map(([title, body]) => <article key={title}><strong>{title}</strong><p>{body}</p></article>)}</div>}
      {section.bullets && <ul className="policy-bullets">{section.bullets.map((item) => <li key={item}><i className="bi bi-dot" />{item}</li>)}</ul>}
      {section.notice && <div className="policy-notice"><i className="bi bi-shield-lock-fill" />{section.notice}</div>}
      {section.contacts && <div className="policy-contacts">{section.contacts.map(([title, body, detail]) => <article key={title}><strong>{title}</strong><span>{body}</span><a href={detail.includes('@') ? `mailto:${detail}` : '#support'}>{detail}</a></article>)}</div>}
    </section>
  )
}

export default function UsagePolicyPage() {
  const location = useLocation()
  const registrationPath = ['/student/account', '/employee/account', '/employee/register'].includes(location.state?.from) ? location.state.from : '/student/account'
  return (
    <div className="policy-page" dir="rtl">
      <Navbar variant="account" backLabel="العودة" backTo={registrationPath} />
      <main className="policy-main">
        <header className="policy-hero">
          <span className="policy-hero__badge"><i className="bi bi-lock-fill" /> السياسات الرسمية والربط الأكاديمي</span>
          <h1>شروط الاستخدام وسياسة ربط البيانات</h1>
          <p>القواعد المنظمة لاستخدام منصة <b>Smart Campus Queue</b> وضوابط التكامل الآمن مع البوابة الرقمية<br className="policy-desktop-break" /> لجامعة المنصورة وحماية خصوصية بيانات الطلاب والموظفين.</p>
          <div className="policy-revision"><i className="bi bi-calendar-event-fill" /><span>آخر تحديث: العام الأكاديمي 2025/2026</span><b>معتمد من كلية التربية النوعية • جامعة المنصورة</b></div>
        </header>
        <div className="policy-layout">
          <div className="policy-content">{sections.map((section) => <PolicySection section={section} key={section.id} />)}
            <aside className="policy-seal"><div className="policy-seal__icon"><i className="bi bi-patch-check-fill" /></div><div><h2>منظومة موحدة ومعتمدة لجامعة المنصورة</h2><p>يلتزم النظام بمعايير الحوكمة الرقمية في مصر، ويعزز كفاءة وتحول الخدمات الجامعية الرقمية عبر بيئة تقنية موثوقة وآمنة.</p></div><span>معتمد رسميًا • 2026</span></aside>
          </div>
          <aside className="policy-index">
            <h2><i className="bi bi-list" /> فهرس الوثيقة والبنود</h2>
            <nav>{sections.map(({ id, title }) => <a href={`#${id}`} key={id}><i className="bi bi-circle-fill" />{title}</a>)}</nav>
            <div className="policy-index__support"><strong>مركز المساعدة الأكاديمي</strong><p>وحدة تكنولوجيا المعلومات • كلية التربية النوعية</p><a href="mailto:mansoura_queue@mans.edu.eg">mansoura_queue@mans.edu.eg</a></div>
          </aside>
        </div>
      </main>
    </div>
  )
}
