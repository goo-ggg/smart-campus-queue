import { useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import Navbar from '../components/layout/Navbar.jsx'
import BookingSteps from '../components/booking/BookingSteps.jsx'
import './StudentSubservicesPage.css'

const studentAffairsTransactions = [
  { id: 'graduation-statement', title: 'استخراج بيان نجاح / شهادة تخرج', description: 'طلب استخراج بيان نجاح أو شهادة تخرج معتمدة من الكلية، لتقديمها للجهات الرسمية أو للاستخدام الشخصي.', icon: 'bi-award', category: 'الشهادات وبيانات التخرج', time: '٣ أيام', popularity: 'الأكثر طلبًا', tags: ['بيان نجاح', 'شهادة تخرج'] },
  { id: 'enrollment-certificate', title: 'شهادة قيد موجهة لجهة رسمية (إثبات قيد)', description: 'طلب شهادة قيد حديثة ومختومة لتقديمها إلى جهة رسمية أو لاستكمال الإجراءات.', icon: 'bi-journal-check', category: 'إفادات القيد والشهادات الجامعية', time: 'يوم عمل', popularity: 'متاح الآن', tags: ['إثبات قيد', 'جهة رسمية'] },
  { id: 'university-card', title: 'استخراج أو تجديد الكارنيه الجامعي', description: 'إصدار كارنيه جامعي جديد أو تجديد الكارنيه للعام الدراسي الحالي.', icon: 'bi-person-badge', category: 'البيانات الشخصية والمعلومات', time: '٣ أيام', popularity: 'متاح الآن', tags: ['كارنيه جامعي', 'تجديد'] },
  { id: 'military-deferment', title: 'إجراءات تأجيل التجنيد (٢، ٦ جند)', description: 'تجهيز طلبات ونماذج التأجيل واستخراج المستندات المطلوبة للطلاب.', icon: 'bi-card-checklist', category: 'التجنيد والتأجيل', time: '٥ دقائق', popularity: 'متاح الآن', tags: ['نموذج ٢ جند', 'نموذج ٦ جند'] },
  { id: 'clearance', title: 'طلب إخلاء طرف وتصفية حسابات', description: 'تقديم طلب إخلاء الطرف ومراجعة الموقف المالي والإداري قبل إنهاء الإجراءات.', icon: 'bi-clipboard-check', category: 'البيانات الشخصية والمعلومات', time: '٥ دقائق', popularity: 'متاح الآن', tags: ['إخلاء طرف', 'تصفية حسابات'] },
  { id: 'record-update', title: 'طلب تعديل بيانات أو نقل القيد', description: 'تقديم طلب مراجعة بيانات الطالب أو استكمال إجراءات نقل القيد وفقًا للوائح الكلية.', icon: 'bi-person-lines-fill', category: 'القيد والتسجيل', time: '٥ دقائق', popularity: 'متاح الآن', tags: ['تعديل بيانات', 'نقل القيد'] },
]

const servicePages = {
  'student-success': {
    title: 'شؤون الطلاب والقيود الأكاديمي',
    description: 'اختر المعاملة المناسبة لتبدأ طلبك إلكترونيًا وتتابع حالته من خلال بوابة الكلية.',
    filters: ['كل المعاملات', 'الشهادات وبيانات التخرج', 'إفادات القيد والشهادات الجامعية', 'التجنيد والتأجيل', 'القيد والتسجيل'],
    transactions: studentAffairsTransactions,
    tipsTitle: 'إرشادات وتنبيهات هامة للمعاملات الخاصة بشؤون الطلاب',
    tips: [
      ['المستندات المطلوبة تختلف', 'تأكد من مراجعة متطلبات المعاملة المختارة قبل بدء تقديم الطلب.'],
      ['راجع بياناتك قبل المتابعة', 'تحقق من صحة بياناتك، واحتفظ برقم الطلب لمتابعة المعاملة.'],
    ],
  },
  treasury: {
    title: 'الخزينة والمعاملات المالية',
    description: 'اختر المعاملة المالية التي ترغب بإنجازها، وتابع الرسوم والمدفوعات إلكترونيًا.',
    filters: ['جميع الخدمات المالية', 'المصروفات الدراسية', 'رسوم الشهادات', 'الدورات والتحويلات', 'خدمات مالية أخرى'],
    transactions: [
      { id: 'annual-fees', title: 'سداد المصروفات الدراسية السنوية (نظام / انتساب)', description: 'استعلم عن المصروفات الدراسية وسدد الرسوم المقررة للعام الجامعي الحالي.', icon: 'bi-mortarboard', category: 'المصروفات الدراسية', time: '٥ دقائق', popularity: 'متاح الآن', tags: ['نظامي', 'انتساب'] },
      { id: 'certificate-fees', title: 'سداد رسوم استخراج شهادات التخرج والتقديرات', description: 'سداد رسوم استخراج الشهادات وبيانات التقدير المطلوبة للتقديم للجهات المختلفة.', icon: 'bi-award', category: 'رسوم الشهادات', time: '٥ دقائق', popularity: 'متاح الآن', tags: ['شهادة تخرج', 'بيان تقديرات'] },
      { id: 'transfer-fees', title: 'سداد رسوم المعادلة العلمية والتحويلات', description: 'إنهاء المدفوعات الخاصة بطلبات المعادلة أو التحويل بين الكليات.', icon: 'bi-arrow-left-right', category: 'الدورات والتحويلات', time: 'يوم عمل', popularity: 'متاح الآن', tags: ['معادلة', 'تحويل'] },
      { id: 'training-fees', title: 'رسوم تسجيل دورات التدريب والتربية العملية', description: 'سداد رسوم التسجيل في الدورات التدريبية وبرامج التربية العملية.', icon: 'bi-clipboard2-check', category: 'الدورات والتحويلات', time: 'يوم عمل', popularity: 'متاح الآن', tags: ['دورات تدريبية', 'تربية عملية'] },
      { id: 'postgraduate-fees', title: 'سداد رسوم تقديم الدراسات العليا (دبلوم / ماجستير / دكتوراه)', description: 'سداد رسوم التقديم والقيد ببرامج الدراسات العليا في الكلية.', icon: 'bi-journal-bookmark', category: 'المصروفات الدراسية', time: 'يوم عمل', popularity: 'متاح الآن', tags: ['دبلوم', 'ماجستير', 'دكتوراه'] },
      { id: 'card-fees', title: 'سداد رسوم بطاقة الكلية وتجديد الكارنيه المفقود (بدل فاقد)', description: 'إصدار بطاقة جامعية جديدة أو تجديد الكارنيه في حالة الفقد أو التلف.', icon: 'bi-person-vcard', category: 'خدمات مالية أخرى', time: '٣ أيام', popularity: 'متاح الآن', tags: ['بطاقة الكلية', 'بدل فاقد'] },
    ],
    tipsTitle: 'تنبيهات هامة للمعاملات المالية',
    tips: [['تأكد من بيانات السداد', 'راجع نوع الرسوم والعام الدراسي قبل تأكيد الدفع.'], ['احتفظ بإيصال الدفع', 'يمكنك الرجوع إلى تفاصيل المعاملة وإيصال السداد من حسابك.']],
  },
  registration: {
    title: 'التسجيل والإرشاد الأكاديمي',
    description: 'سجل المقررات المطلوبة، وتابع خطتك الأكاديمية وطلبات التعديل بالتنسيق مع المرشد الأكاديمي.',
    filters: ['جميع خدمات التسجيل والإرشاد', 'تسجيل المقررات وحذفها وإضافتها', 'الإرشاد الأكاديمي', 'إفادة القيد والدرجات', 'التحويل بين البرامج والأقسام', 'حجز خرائط وتسجيل المقررات GPA'],
    transactions: [
      { id: 'course-registration', title: 'اعتماد تسجيل المقررات الفصلية (حذف / إضافة)', description: 'تسجيل المقررات أو تعديلها خلال فترة التسجيل المعتمدة بالتنسيق مع المرشد الأكاديمي.', icon: 'bi-person-check', category: 'تسجيل المقررات وحذفها وإضافتها', time: '٣ - ٥ أيام', popularity: 'متاح الآن', tags: ['حذف', 'إضافة'] },
      { id: 'schedule-conflict', title: 'حل مشاكل التعارض في الجداول الدراسية', description: 'قدّم طلب مراجعة عند وجود تعارض بين مواعيد المحاضرات أو الامتحانات.', icon: 'bi-calendar-week', category: 'تسجيل المقررات وحذفها وإضافتها', time: '٣ أيام', popularity: 'متاح الآن', tags: ['الجداول الدراسية', 'تعارض'] },
      { id: 'grades-statement', title: 'استخراج بيان درجات أو إفادة قيد أكاديمي مؤقتة', description: 'طلب بيان أكاديمي مؤقت للاطلاع على الدرجات أو تقديمه لإحدى الجهات.', icon: 'bi-file-earmark-text', category: 'إفادة القيد والدرجات', time: 'يوم عمل', popularity: 'متاح الآن', tags: ['بيان درجات', 'إفادة قيد'] },
      { id: 'overload', title: 'تسجيل مقرر إضافي (تجاوز العبء الدراسي - Overload)', description: 'طلب تسجيل مقرر إضافي بعد مراجعة العبء الدراسي والموافقة الأكاديمية.', icon: 'bi-journal-plus', category: 'تسجيل المقررات وحذفها وإضافتها', time: 'يومان', popularity: 'متاح الآن', tags: ['عبء دراسي', 'Overload'] },
      { id: 'advisor', title: 'جلسة استشارة مع المرشد الأكاديمي', description: 'احجز موعدًا لمناقشة خطتك الدراسية واختيار المقررات المناسبة.', icon: 'bi-question-circle', category: 'الإرشاد الأكاديمي', time: 'حسب المواعيد', popularity: 'متاح للحجز', tags: ['إرشاد أكاديمي', 'خطة دراسية'] },
      { id: 'program-transfer', title: 'طلب تعديل المسار أو التحويل الداخلي بين الأقسام', description: 'تقديم طلب تعديل المسار الأكاديمي أو التحويل الداخلي وفق ضوابط الكلية.', icon: 'bi-arrow-left-right', category: 'التحويل بين البرامج والأقسام', time: '٣ أيام', popularity: 'متاح الآن', tags: ['تعديل المسار', 'تحويل داخلي'] },
    ],
    tipsTitle: 'إرشادات مهمة قبل تسجيل المقررات',
    tips: [['راجع خطتك الدراسية', 'تأكد من استيفاء المتطلبات السابقة للمقررات قبل إضافتها.'], ['تواصل مع مرشدك الأكاديمي', 'استشر المرشد عند وجود تعارض أو رغبة في تعديل العبء الدراسي.']],
  },
  youth: {
    title: 'خدمات رعاية الطلاب والأنشطة الشبابية',
    description: 'اكتشف الأنشطة والفعاليات الطلابية، وقدم طلبات الدعم والمشاركة في برامج رعاية الشباب.',
    filters: ['جميع خدمات رعاية الشباب', 'التكافل الاجتماعي والدعم', 'الأنشطة والبطولات الرياضية', 'الأنشطة الثقافية والفنية', 'الرحلات والمعسكرات الطلابية'],
    transactions: [
      { id: 'social-support', title: 'طلب دعم التكافل الاجتماعي والمصروفات الدراسية', description: 'تقديم طلب دعم اجتماعي ومراجعة المستندات اللازمة لتحديد مدى الاستحقاق.', icon: 'bi-mortarboard', category: 'التكافل الاجتماعي والدعم', time: '٣ - ٥ أيام', popularity: 'الأكثر طلبًا', tags: ['دعم اجتماعي', 'مصروفات'] },
      { id: 'trips', title: 'استمارة الرحلات والأنشطة الطلابية', description: 'سجل للمشاركة في الرحلات والأنشطة والفعاليات الطلابية التي تنظمها الكلية.', icon: 'bi-bus-front', category: 'الرحلات والمعسكرات الطلابية', time: '٣ أيام', popularity: 'متاح الآن', tags: ['رحلات', 'أنشطة طلابية'] },
      { id: 'sports', title: 'التسجيل في الأنشطة والبطولات الرياضية', description: 'اختر النشاط الرياضي وسجل للمشاركة في بطولات الجامعة والكلية.', icon: 'bi-dribbble', category: 'الأنشطة والبطولات الرياضية', time: '٥ دقائق', popularity: 'متاح الآن', tags: ['بطولات', 'أنشطة رياضية'] },
      { id: 'arts', title: 'المسابقات الثقافية والفنية والمواهب', description: 'شارك موهبتك في المسابقات الثقافية والفنية والفعاليات الإبداعية.', icon: 'bi-palette', category: 'الأنشطة الثقافية والفنية', time: 'يوم عمل', popularity: 'متاح الآن', tags: ['ثقافة', 'فنون'] },
      { id: 'initiatives', title: 'تنظيم الأنشطة والمبادرات الطلابية', description: 'قدّم مبادرة أو شارك في تنظيم الأنشطة التي تخدم مجتمع الكلية.', icon: 'bi-people', category: 'الأنشطة الثقافية والفنية', time: 'يومان', popularity: 'متاح الآن', tags: ['مبادرات', 'عمل جماعي'] },
      { id: 'sports-certificate', title: 'استخراج كارنيه أو إفادة تميز رياضي / فني', description: 'طلب إفادة مشاركة أو تميز في الأنشطة والبطولات الطلابية.', icon: 'bi-patch-check', category: 'الأنشطة والبطولات الرياضية', time: 'يوم عمل', popularity: 'متاح الآن', tags: ['إفادة مشاركة', 'تميز'] },
    ],
    tipsTitle: 'معلومات مهمة عن أنشطة رعاية الشباب',
    tips: [['تابع مواعيد التسجيل', 'تختلف مواعيد الأنشطة والرحلات حسب الجدول المعلن لكل فعالية.'], ['جهّز المستندات المطلوبة', 'قد تتطلب بعض طلبات الدعم مستندات تثبت الحالة الاجتماعية.']],
  },
  graduate: {
    title: 'قسم الدراسات العليا والبحوث',
    description: 'تابع إجراءات القيد والتسجيل والبحث العلمي، وقدّم طلباتك لبرامج الدراسات العليا إلكترونيًا.',
    filters: ['جميع خدمات الدراسات العليا', 'القيود والتسجيل', 'تعديل بيانات الرسائل', 'المنح والبعثات العلمية', 'الرسوم ومكافحة الاقتباس'],
    transactions: [
      { id: 'research-plan', title: 'تسجيل الخطة البحثية وتعديل العنوان (رسالة)', description: 'تسجيل خطة البحث أو طلب تعديل عنوان الرسالة بعد مراجعة المشرف والقسم العلمي.', icon: 'bi-journal-text', category: 'تعديل بيانات الرسائل', time: 'أسبوع', popularity: 'متاح الآن', tags: ['خطة بحثية', 'عنوان الرسالة'] },
      { id: 'postgrad-enrollment', title: 'استخراج إفادات القيد والدرجات والتسجيل', description: 'طلب إفادة حديثة ببيانات القيد أو الدرجات أو حالة التسجيل بالدراسات العليا.', icon: 'bi-file-earmark-text', category: 'القيود والتسجيل', time: 'يوم عمل', popularity: 'متاح الآن', tags: ['إفادة قيد', 'بيان درجات'] },
      { id: 'thesis-committee', title: 'طلب تشكيل لجنة الحكم والمناقشة وصلاحية الرسالة', description: 'تقديم طلب تشكيل لجنة المناقشة ومراجعة صلاحية الرسالة لاستكمال إجراءاتها.', icon: 'bi-people', category: 'القيود والتسجيل', time: 'أسبوع', popularity: 'متاح الآن', tags: ['لجنة المناقشة', 'الرسالة'] },
      { id: 'turnitin', title: 'سداد الرسوم المقررة للتسجيل والإشراف (Turnitin)', description: 'سداد الرسوم الخاصة بالتسجيل والإشراف وفحص الاقتباس العلمي للرسالة.', icon: 'bi-credit-card', category: 'الرسوم ومكافحة الاقتباس', time: '٥ دقائق', popularity: 'متاح الآن', tags: ['رسوم التسجيل', 'Turnitin'] },
      { id: 'scholarships', title: 'التقديم على المنح والبعثات العلمية', description: 'استعرض فرص المنح والبعثات المتاحة وقدّم طلبك وفق شروط كل فرصة.', icon: 'bi-mortarboard', category: 'المنح والبعثات العلمية', time: '٥ أيام', popularity: 'متاح الآن', tags: ['منح', 'بعثات'] },
      { id: 'research-data', title: 'التعديل الإلكتروني للبيانات والمرفقات البحثية', description: 'تحديث بيانات الباحث أو إضافة المستندات والمرفقات المطلوبة لملف الدراسات العليا.', icon: 'bi-pencil-square', category: 'تعديل بيانات الرسائل', time: 'يومان', popularity: 'متاح الآن', tags: ['تحديث بيانات', 'مرفقات'] },
    ],
    tipsTitle: 'معلومات ومستندات الدراسات العليا',
    tips: [['المستندات المطلوبة مسبقًا', 'تأكد من إرفاق موافقات القسم والمشرف والمستندات الأكاديمية اللازمة.'], ['تنبيه الحضور والرسالة', 'تابع حالة الطلب وملاحظات الدراسات العليا من صفحة طلباتك.']],
  },
  clinic: {
    title: 'قسم العيادات الطبية والتأمين الصحي',
    description: 'احجز موعدًا بالعيادات الطبية أو قدّم طلبًا للبطاقة الصحية ومتابعة الخدمات العلاجية.',
    filters: ['جميع الخدمات الطبية', 'الكشف الطبي والعلاج', 'البطاقة الصحية والتأمين', 'الاعتذار عن الامتحانات', 'العيادات التخصصية'],
    transactions: [
      { id: 'medical-exam', title: 'الكشف الطبي العام وصرف العلاج الشهري', description: 'احجز كشفًا طبيًا عامًا وتابع صرف العلاج الشهري وفقًا لتقييم الطبيب.', icon: 'bi-heart-pulse', category: 'الكشف الطبي والعلاج', time: 'حسب المواعيد', popularity: 'الأكثر طلبًا', tags: ['كشف طبي', 'علاج'] },
      { id: 'health-card', title: 'استخراج وتجديد بطاقة التأمين الصحي للطلاب', description: 'إصدار أو تجديد البطاقة الصحية الجامعية للاستفادة من خدمات التأمين.', icon: 'bi-person-vcard', category: 'البطاقة الصحية والتأمين', time: '٣ أيام', popularity: 'متاح الآن', tags: ['بطاقة صحية', 'تجديد'] },
      { id: 'medical-excuse', title: 'اعتماد الإجراءات المرضية والاعتذار عن الامتحانات', description: 'تقديم المستندات الطبية ومتابعة اعتماد العذر المرضي أو طلب الاعتذار.', icon: 'bi-file-earmark-medical', category: 'الاعتذار عن الامتحانات', time: 'يوم عمل', popularity: 'متاح الآن', tags: ['عذر مرضي', 'اعتذار'] },
      { id: 'dental', title: 'عيادة طب وجراحة الفم والأسنان', description: 'احجز موعدًا للفحص أو العلاج في عيادة الأسنان بالكلية.', icon: 'bi-emoji-smile', category: 'العيادات التخصصية', time: 'حسب المواعيد', popularity: 'متاح للحجز', tags: ['أسنان', 'حجز موعد'] },
      { id: 'eye-clinic', title: 'الكشف على العيون وصرف العلاج المناسب', description: 'احجز كشفًا بعيادة العيون وتابع توصيات الطبيب والعلاج المناسب.', icon: 'bi-eye', category: 'العيادات التخصصية', time: 'حسب المواعيد', popularity: 'متاح للحجز', tags: ['عيون', 'فحص'] },
      { id: 'specialist-clinic', title: 'إعادة الكشف أو التحويل للعيادات التخصصية', description: 'اطلب إعادة الكشف أو التحويل إلى العيادة التخصصية المناسبة لحالتك.', icon: 'bi-hospital', category: 'العيادات التخصصية', time: 'حسب المواعيد', popularity: 'متاح للحجز', tags: ['تحويل طبي', 'متابعة'] },
    ],
    tipsTitle: 'المستندات والتنبيهات الطبية',
    tips: [['المستندات المطلوبة مسبقًا', 'أحضر البطاقة الجامعية وأي تقارير أو مستندات طبية متعلقة بطلبك.'], ['تنبيه الحضور والتأمين', 'تأكد من موعد الحجز وصلاحية بطاقة التأمين قبل التوجه للعيادة.']],
  },
}

export default function StudentSubservicesPage() {
  const { serviceId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const student = location.state?.student || { name: window.sessionStorage.getItem('scq.student.name') || 'الطالب' }
  const page = servicePages[serviceId] || servicePages['student-success']
  const department = location.state?.service?.department || page.title
  const [filter, setFilter] = useState(page.filters[0])
  const [selectedId, setSelectedId] = useState(location.state?.transaction?.id || page.transactions[0].id)
  const [notice, setNotice] = useState(false)
  const visibleTransactions = useMemo(() => page.transactions.filter((transaction) => filter === page.filters[0] || transaction.category === filter), [filter, page])
  const selectedTransaction = page.transactions.find((transaction) => transaction.id === selectedId) || page.transactions[0]

  return <div className="student-subservices-page" dir="rtl">
    <Navbar variant="student" userName={student.name} />
    <main className="student-subservices-main">
      <BookingSteps currentStep={0} />

      <header className="subservices-heading">
        <span><i className="bi bi-stars" /> بوابة الخدمات الطلابية الذكية</span>
        <h1>{page.title}</h1>
        <p>{page.description}</p>
      </header>

      <div className="subservices-filters" aria-label="تصنيفات المعاملات">
        {page.filters.map((item) => <button type="button" key={item} className={filter === item ? 'is-active' : ''} onClick={() => setFilter(item)}>{item}</button>)}
      </div>

      <section className="subservices-grid" aria-label={`معاملات ${department}`}>
        {visibleTransactions.map((transaction) => <button type="button" key={transaction.id} className={`transaction-card${selectedId === transaction.id ? ' is-selected' : ''}`} onClick={() => { setSelectedId(transaction.id); setNotice(false) }} aria-pressed={selectedId === transaction.id}>
          {selectedId === transaction.id && <span className="transaction-card__selected"><i className="bi bi-check-circle-fill" /> اختيارك الحالي</span>}
          <div className="transaction-card__top"><span className="transaction-card__count">خدمة {page.transactions.indexOf(transaction) + 1}</span><span className="transaction-card__icon"><i className={`bi ${transaction.icon}`} /></span></div>
          <h2>{transaction.title}</h2>
          <p>{transaction.description}</p>
          <div className="transaction-card__tags">{transaction.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
          <div className="transaction-card__meta"><span><i className="bi bi-clock" /> {transaction.time}</span><strong><i className="bi bi-circle-fill" /> {transaction.popularity}</strong></div>
        </button>)}
      </section>

      <section className="subservices-tips" aria-label="إرشادات وتنبيهات">
        <h2><i className="bi bi-info-circle" /> {page.tipsTitle}</h2>
        {page.tips.map(([title, text], index) => <div key={title}><strong><span>{index + 1}</span> {title}</strong><p>{text}</p></div>)}
      </section>

      {notice && <p className="subservices-notice" role="status">تم اختيار «{selectedTransaction.title}». يمكنك الآن تجهيز المستندات المطلوبة.</p>}
    </main>

    <div className="subservices-selection-bar">
      <div className="subservices-selection-bar__summary"><span><i className="bi bi-check-lg" /></span><div><small>المعاملة المحددة الآن</small><strong>{selectedTransaction.title}</strong></div></div>
      <div className="subservices-selection-bar__actions">
        <button type="button" className="subservices-back" onClick={() => navigate('/student/services', { state: { student, selectedService: location.state?.service?.department || department } })}><i className="bi bi-arrow-right" /> الرجوع لقائمة الخدمات</button>
        <button type="button" className="subservices-continue" onClick={() => navigate(`/student/services/${serviceId}/subservices/${selectedTransaction.id}/documents`, { state: { student, service: location.state?.service, transaction: selectedTransaction } })}>متابعة للخطوة التالية: المستندات والمتطلبات <i className="bi bi-arrow-left" /></button>
      </div>
    </div>
  </div>
}
