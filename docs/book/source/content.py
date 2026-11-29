"""نصوص كتاب المشروع. عدّل هنا ثم شغّل build.py."""

UNIVERSITY = "جامعة المنصورة"
COLLEGE = "كلية التربية النوعية"
DEPARTMENT = "قسم الحاسب الآلي"
TITLE_AR = "منظومة الطابور الذكي لخدمات شؤون الطلاب"
TITLE_AR_2 = "Smart Campus Queue"
TITLE_EN = "AI-Powered Smart Queue & Student Services Management System"
YEAR = "2025 – 2026"

ABSTRACT_AR = """
<p>يعاني الطلاب في كليات الجامعات المصرية من طوابير طويلة أمام شبابيك شؤون الطلاب والخزينة ورعاية الشباب، خاصة في
مواسم بداية العام والتسجيل وظهور النتائج؛ فيضيع وقت الطالب في الانتظار، ويتكدس المكتب، ويعمل الموظف تحت ضغط دون
أي بيانات تساعد الإدارة على التخطيط.</p>
<p>يقدّم هذا المشروع <b>«منظومة الطابور الذكي لخدمات شؤون الطلاب» (Smart Campus Queue)</b>: منصة متكاملة تتيح للطالب
اختيار الخدمة، والاطلاع على المستندات والشروط المطلوبة ورفعها مسبقًا، وحجز دوره فورًا أو بموعد مسبق، ومتابعة مكانه في
الطابور لحظيًا من هاتفه، مع تنبيه عند اقتراب دوره. ويحصل الموظف على لوحة تحكم لإدارة شباكه واستدعاء الطلاب ومراجعة
المستندات قبل وصولهم، وتحصل الإدارة على مؤشرات أداء وتقارير يومية.</p>
<p>تم تنفيذ الخادم (Backend) بلغة Python وإطار FastAPI وقاعدة بيانات PostgreSQL، ويضم أكثر من 100 نقطة اتصال (API)
و21 جدولًا، مع ستة مكونات للذكاء الاصطناعي تعمل محليًا ومجانًا: توقع وقت الانتظار، وتوقع الازدحام، ومساعد ذكي يجيب
بالعربية، وفحص جودة المستندات المرفوعة، وقراءة المستندات آليًا (OCR) والتحقق من أن بطاقة الرقم القومي تخص الطالب، وتحليل
مشاعر تقييمات الطلاب. وتم التحقق من النظام بـ 60 اختبارًا تلقائيًا،
منها 20 اختبارًا يطابق كل شاشة من شاشات التصميم، وبتجربة فعلية على كشوف 1242 طالبًا من الكلية.</p>
"""

ABSTRACT_EN = """
<p>Students in Egyptian faculties lose hours in physical queues at student-affairs, treasury and student-welfare
counters, especially at the start of the year and after results are published. <b>Smart Campus Queue</b> is an integrated
platform that lets a student pick a service, review and pre-upload the required documents, book a ticket instantly or
for a scheduled slot, and track the queue live from a phone with a “your turn is near” alert. Staff get a counter
dashboard with proactive document review, and management gets daily KPIs and reports.</p>
<p>The backend is built with Python, FastAPI and PostgreSQL (100+ API endpoints, 21 tables) and includes six free,
locally-run AI components: wait-time prediction, crowd forecasting, an Arabic student assistant, document-quality
checking, Arabic document OCR that verifies the uploaded national-ID card belongs to the student, and sentiment analysis
of ratings. The system is verified by 60 automated tests — 20 of them map one-to-one
to the UI screens — and by a real import of 1,242 student records.</p>
"""

DEDICATION = """
<p>إلى من علّمونا أن العلم رسالة قبل أن يكون شهادة…</p>
<p>إلى آبائنا وأمهاتنا، سندنا الأول، الذين سهروا لننجح، وصبروا لنصل، ودعوا لنا في كل خطوة؛ فلهم بعد الله الفضل كله.</p>
<p>إلى أساتذتنا الأفاضل في كلية التربية النوعية، الذين لم يبخلوا علينا بعلمهم ووقتهم وتوجيههم طوال سنوات الدراسة.</p>
<p>إلى زملائنا الطلاب الذين وقفنا معهم يومًا في طابور طويل أمام شباك شؤون الطلاب؛ لعل هذا العمل يوفّر عليكم وعلى من
بعدكم ساعات من الانتظار.</p>
<p>نهدي هذا العمل المتواضع.</p>
"""

THANKS = """
<p>الحمد لله الذي بنعمته تتم الصالحات، والذي وفّقنا وأعاننا ويسّر لنا طريق العلم حتى أتممنا هذا المشروع.</p>
<p>نتقدم بخالص الشكر والتقدير إلى أساتذتنا المشرفين على هذا المشروع، على ما قدّموه لنا من علم وتوجيه ومتابعة، وعلى
ملاحظاتهم القيّمة التي كان لها أكبر الأثر في وصول العمل إلى هذه الصورة؛ فجزاهم الله عنا خير الجزاء.</p>
<p>كما نشكر إدارة كلية التربية النوعية — جامعة المنصورة، والسادة العاملين بإدارة شؤون الطلاب، على تعاونهم وتوفير
البيانات اللازمة لاختبار النظام في بيئة حقيقية.</p>
<p>والشكر موصول لكل من ساعدنا ولو بكلمة طيبة أو فكرة مفيدة.</p>
"""
