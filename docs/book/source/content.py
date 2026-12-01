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
<p>تم تنفيذ الخادم (Backend) بلغة C# وإطار ASP.NET Core 8 وقاعدة بيانات PostgreSQL، ومكونات الذكاء الاصطناعي بلغة Python كخدمة مستقلة، ويضم نحو 100 نقطة اتصال (API)
و20 جدولًا، مع ستة مكونات للذكاء الاصطناعي تعمل محليًا ومجانًا: توقع وقت الانتظار، وتوقع الازدحام، ومساعد ذكي يجيب
بالعربية، وفحص جودة المستندات المرفوعة، وقراءة المستندات آليًا (OCR) والتحقق من أن بطاقة الرقم القومي تخص الطالب، وتحليل
مشاعر تقييمات الطلاب. وتم التحقق من النظام بـ 74 اختبارًا تلقائيًا (56 للخادم و18 للذكاء الاصطناعي)،
منها 20 اختبارًا يطابق كل شاشة من شاشات التصميم، وبتجربة فعلية على كشوف 1242 طالبًا من الكلية.</p>
"""

ABSTRACT_EN = """
<p>Students in Egyptian faculties lose hours in physical queues at student-affairs, treasury and student-welfare
counters, especially at the start of the year and after results are published. <b>Smart Campus Queue</b> is an integrated
platform that lets a student pick a service, review and pre-upload the required documents, book a ticket instantly or
for a scheduled slot, and track the queue live from a phone with a “your turn is near” alert. Staff get a counter
dashboard with proactive document review, and management gets daily KPIs and reports.</p>
<p>The backend is built with C#, ASP.NET Core 8 and PostgreSQL (about 100 API endpoints, 20 tables), with a separate Python AI service, and includes six free,
locally-run AI components: wait-time prediction, crowd forecasting, an Arabic student assistant, document-quality
checking, Arabic document OCR that verifies the uploaded national-ID card belongs to the student, and sentiment analysis
of ratings. The system is verified by 74 automated tests (56 backend, 18 AI) — 20 of them map one-to-one
to the UI screens — and by a real import of 1,242 student records.</p>
"""

DEDICATION = """
<p>إلى النور الذي أضاء دربنا، والقلوب التي احتضنت أحلامنا قبل أن تتحقق…</p>
<p>إلى والدينا الأعزاء، نبع العطاء الذي لا ينضب، ومن كانت دعواتهم زادنا في كل خطوة، وابتسامتهم أعظم مكافأة لنا.</p>
<p>إلى أساتذتنا الكرام، الذين غرسوا فينا حب المعرفة، وعلّمونا أن العلم يُثمر حين يخدم الناس.</p>
<p>إلى صديقات الرحلة، اللواتي تقاسمنا معهن التعب والضحكات والسهر، فكانت الطريق بهن أجمل وأخف.</p>
<p>وإلى كل طالب انتظر يومًا أمام شباك لا يعرف متى يأتي دوره؛ صنعنا هذا العمل ليكون انتظارك أقصر ويومك أيسر.</p>
<p>نهدي ثمرة جهدنا هذه، راجين أن تكون بداية لعطاء أكبر.</p>
"""

THANKS = """
<p>الحمد لله حمدًا يليق بجلال وجهه وعظيم سلطانه، أن يسّر لنا السبيل، ومنحنا القوة والصبر حتى بلغنا هذه اللحظة.</p>
<p>يسعدنا أن نتوجه بأسمى عبارات الامتنان والعرفان إلى أساتذتنا المشرفين على هذا المشروع؛ فقد كانوا لنا خير مرشد
ومعين، أناروا لنا الطريق بعلمهم، وشجعونا على أن نحلم ونجرّب ونتعلم من كل خطوة، فلهم منا كل التقدير والاحترام.</p>
<p>ونخص بالشكر إدارة كلية التربية النوعية — جامعة المنصورة، وأسرة إدارة شؤون الطلاب، على ما لقيناه منهم من ترحيب
وتعاون كريم، وعلى البيانات التي أتاحت لنا اختبار المنظومة في بيئة حقيقية.</p>
<p>كما نشكر كل من مد لنا يد العون، أو شاركنا رأيًا، أو شجّعنا بكلمة؛ فلكل منهم أثر جميل في هذا العمل.</p>
"""
