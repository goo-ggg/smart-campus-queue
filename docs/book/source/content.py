"""نصوص كتاب المشروع. عدّل هنا ثم شغّل build.py."""

UNIVERSITY = "جامعة المنصورة"
COLLEGE = "كلية التربية النوعية"
DEPARTMENT = "قسم الحاسب الآلي"
TITLE_AR = "منظومة الطابور الذكي لخدمات شؤون الطلاب"
TITLE_AR_2 = "Smart Campus Queue"
TITLE_EN = "AI-Powered Smart Queue & Student Services Management System"
YEAR = "2025 – 2026"

ABSTRACT_AR = """
<p>يقف الطلاب في كليتنا وقتًا طويلًا أمام شبابيك شؤون الطلاب والخزينة ورعاية الشباب، خاصة في بداية العام وبعد النتائج.
وكثير منهم يرجع مرة ثانية لأن ورقة ناقصة. والموظف يعمل تحت ضغط، والإدارة ليس عندها أرقام توضح أوقات الزحام.</p>
<p>مشروعنا <b>«منظومة الطابور الذكي لخدمات شؤون الطلاب» (Smart Campus Queue)</b> موقع يختار منه الطالب الخدمة، ويعرف
مستنداتها ويرفعها، ويحجز دوره في الحال أو بموعد، ويتابع مكانه في الطابور من الموبايل. وللموظف صفحة ينادي منها الطلاب
ويراجع مستنداتهم قبل وصولهم، وللإدارة تقارير يومية.</p>
<p>كتبنا الخادم بلغة C# وإطار ASP.NET Core 8 مع قاعدة بيانات PostgreSQL فيها 22 جدولًا، والواجهات بمكتبة React،
والذكاء الاصطناعي بلغة Python في خدمة منفصلة. ويستخدم المشروع الذكاء الاصطناعي في توقع الانتظار والزحام، والرد على أسئلة
الطلاب، وفحص المستندات وقراءتها، وتحليل التقييمات. واختبرنا النظام بـ 78 اختبارًا تلقائيًا، وجربنا استيراد كشوف 1242 طالبًا
من الكلية.</p>
"""

ABSTRACT_EN = """
<p>Students in our faculty spend a long time queuing at the student-affairs, treasury and student-welfare counters,
especially at the start of the year and after results. Many of them come back a second time because a document was missing.</p>
<p><b>Smart Campus Queue</b> is a website where a student picks a service, checks and uploads the required documents, books a
ticket now or for a later slot, and follows the queue from a phone. Staff call students and review their documents from a
counter page, and management gets daily reports.</p>
<p>The backend uses C#, ASP.NET Core 8 and PostgreSQL (22 tables), the frontend uses React, and a separate Python service
handles the AI parts: wait-time and crowd prediction, a question-answering assistant, document checking and OCR, and
analysis of ratings. We tested the system with 78 automated tests and an import of 1,242 student records.</p>
"""

DEDICATION = """
<p>إلى آبائنا وأمهاتنا، الذين تعبوا معنا سنين الدراسة كلها، ودعواتهم كانت معنا في كل امتحان.</p>
<p>إلى إخوتنا الذين تحملوا انشغالنا في شهور المشروع.</p>
<p>إلى أساتذتنا الذين علمونا وصبروا على أسئلتنا.</p>
<p>إلى زميلات الفريق، على السهر والتعب والضحك الذي جمعنا.</p>
<p>وإلى كل طالب وقف أمام شباك ولا يعرف متى يأتي دوره.</p>
<p>نهدي لكم هذا المشروع.</p>
"""

THANKS = """
<p>الحمد لله الذي وفقنا حتى أنهينا هذا المشروع.</p>
<p>نشكر أساتذتنا المشرفين على وقتهم وملاحظاتهم، فقد راجعوا معنا العمل من أول فكرة حتى آخر نسخة، وتعلمنا منهم الكثير.</p>
<p>ونشكر إدارة كلية التربية النوعية بجامعة المنصورة، وموظفي شؤون الطلاب، على تعاونهم معنا وعلى الكشوف التي جربنا عليها النظام.</p>
<p>ونشكر أهلنا وزملاءنا وكل من ساعدنا برأي أو تجربة أو كلمة تشجيع.</p>
"""
