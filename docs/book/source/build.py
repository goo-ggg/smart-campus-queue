"""يبني كتاب المشروع (HTML ثم PDF للطباعة).
الاستخدام:  python build.py            ← book.html + book.pdf
أسماء الفريق والمشرفين في team.json (تعدّلها ثم تعيد التشغيل)."""
import ast
import html
import json
import re
import subprocess
import sys
from pathlib import Path

from pygments import highlight
from pygments.formatters import HtmlFormatter
from pygments.lexers import PythonLexer, CSharpLexer

import content as C

ROOT = Path(__file__).parent
REPO = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parents[2]   # جذر المشروع
sys.path.insert(0, str(ROOT))
TEAM = json.loads((ROOT / "team.json").read_text(encoding="utf-8"))

TOC: list[tuple[int, str, str]] = []   # (level, id, title)
FIGS: list[tuple[str, str]] = []       # (id, caption)
_n = {"sec": 0, "fig": 0, "tbl": 0, "code": 0}


def esc(s):
    return html.escape(s, quote=False)


def mark(i):
    """علامة غير مرئية لاستخراج رقم الصفحة في الفهرس."""
    return f'<span class="mk">ZZ{i}ZZ</span>'


# ------------------------------------------------------------------ مكونات
LOGO = """<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7B4DFF"/>
<stop offset="1" stop-color="#3A12B8"/></linearGradient></defs>
<path d="M14 26a12 12 0 0 1 12-12h68a12 12 0 0 1 12 12v22a10 10 0 0 0 0 24v22a12 12 0 0 1-12 12H26a12 12 0 0 1-12-12V72a10 10 0 0 0 0-24z" fill="url(#lg)"/>
<path d="M60 36 92 50 60 64 28 50z" fill="#fff"/><path d="M42 57v12c0 5 8 9 18 9s18-4 18-9V57l-18 8z" fill="#fff" opacity=".92"/>
<path d="M88 52v16" stroke="#C6F432" stroke-width="4" stroke-linecap="round"/><circle cx="88" cy="71" r="4" fill="#C6F432"/>
<circle cx="44" cy="90" r="3" fill="#C6F432"/><circle cx="56" cy="90" r="3" fill="#fff" opacity=".7"/><circle cx="68" cy="90" r="3" fill="#fff" opacity=".45"/></svg>"""


def h2(title, sid=None):
    _n["sec"] += 1
    sid = sid or f"s{_n['sec']}"
    TOC.append((2, sid, title))
    return f'<h2 id="{sid}">{mark(sid)}<span class="hn"></span>{title}</h2>'


def h3(title):
    return f"<h3>{title}</h3>"


def fig(img, caption, wide=False, h=None):
    _n["fig"] += 1
    fid = f"f{_n['fig']}"
    FIGS.append((fid, caption))
    style = f' style="max-height:{h}mm"' if h else ""
    return (f'<figure class="{"wide" if wide else ""}">{mark(fid)}<div class="shot"><img src="assets/{img}"{style}></div>'
            f'<figcaption><b>شكل {_n["fig"]}:</b> {caption}</figcaption></figure>')


def svgfig(svg, caption):
    _n["fig"] += 1
    fid = f"f{_n['fig']}"
    FIGS.append((fid, caption))
    return f'<figure class="diagram">{mark(fid)}{svg}<figcaption><b>شكل {_n["fig"]}:</b> {caption}</figcaption></figure>'


def table(head, rows, cls="", caption=None):
    _n["tbl"] += 1
    th = "".join(f"<th>{h}</th>" for h in head)
    tr = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows)
    cap = f'<caption>جدول {_n["tbl"]}: {caption}</caption>' if caption else ""
    return f'<table class="{cls}">{cap}<thead><tr>{th}</tr></thead><tbody>{tr}</tbody></table>'


def cards(items, cols=2):
    out = "".join(f'<div class="card"><div class="card-t">{t}</div><div class="card-b">{b}</div></div>' for t, b in items)
    return f'<div class="cards c{cols}">{out}</div>'


def callout(title, body, kind="info"):
    return f'<div class="callout {kind}"><div class="co-t">{title}</div><div>{body}</div></div>'


def chips(xs):
    return '<div class="chips">' + "".join(f"<span>{x}</span>" for x in xs) + "</div>"


def func_src(rel, name, cls=None):
    """يقتطع دالة من كود المشروع الفعلي."""
    src = (REPO / rel).read_text(encoding="utf-8")
    tree = ast.parse(src)
    nodes = tree.body
    if cls:
        nodes = next(n for n in tree.body if isinstance(n, ast.ClassDef) and n.name == cls).body
    node = next(n for n in nodes if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)) and n.name == name)
    start = node.decorator_list[0].lineno if node.decorator_list else node.lineno
    lines = src.splitlines()[start - 1: node.end_lineno]
    return "\n".join(lines)


class Fmt(HtmlFormatter):
    pass


FMT = Fmt(nowrap=True)


def code(rel, name, title, explain):
    _n["code"] += 1
    if rel.endswith(".cs"):
        from cs_common import extract
        src = extract(rel, name)[0]
        src = "\n".join(l[4:] if l.startswith("    ") else l for l in src.splitlines())
        body = highlight(src, CSharpLexer(), FMT)
    else:
        src = func_src(rel, name)
        body = highlight(src, PythonLexer(), FMT)
    short = rel.replace("backend/src/Scq.Api/", "")
    return (f'<div class="listing"><div class="lst-h"><span class="lst-n">كود {_n["code"]}</span>'
            f'<span class="lst-t">{title}</span><span class="lst-f" dir="ltr">{short} → {name}()</span></div>'
            f'<pre dir="ltr"><code>{body}</code></pre><div class="lst-x">{explain}</div></div>')


def chapter(num, title, subtitle, sections_preview, icon):
    cid = f"ch{num}"
    TOC.append((1, cid, f"الفصل {['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس'][num]}: {title}"))
    items = "".join(f"<li>{s}</li>" for s in sections_preview)
    return f"""
<section class="full chapter" id="{cid}">{mark(cid)}
  <div class="ch-bg"></div>
  <div class="ch-num">0{num}</div>
  <div class="ch-icon">{icon}</div>
  <div class="ch-body">
    <div class="ch-k">الفصل {['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس'][num]}</div>
    <h1>{title}</h1>
    <p class="ch-sub">{subtitle}</p>
    <ul class="ch-list">{items}</ul>
  </div>
  <div class="ch-foot"><span>{C.TITLE_AR_2}</span><span>{C.COLLEGE} — {C.UNIVERSITY}</span></div>
</section>"""


ICON = {
    "intro": '<svg viewBox="0 0 64 64"><path d="M12 14h26l14 14v24a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4z" fill="none" stroke="currentColor" stroke-width="3"/><path d="M38 14v14h14M18 36h24M18 44h18" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round"/></svg>',
    "code": '<svg viewBox="0 0 64 64"><path d="M22 18 8 32l14 14M42 18l14 14-14 14M36 12 28 52" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    "design": '<svg viewBox="0 0 64 64"><rect x="8" y="10" width="48" height="34" rx="4" fill="none" stroke="currentColor" stroke-width="3"/><path d="M24 54h16M32 44v10M16 20h14M16 28h22M16 36h10" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>',
    "ai": '<svg viewBox="0 0 64 64"><rect x="16" y="16" width="32" height="32" rx="6" fill="none" stroke="currentColor" stroke-width="3"/><path d="M26 8v8M38 8v8M26 48v8M38 48v8M8 26h8M8 38h8M48 26h8M48 38h8" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M25 39l5-14 5 14M27 34h6M40 25v14" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round"/></svg>',
    "book": '<svg viewBox="0 0 64 64"><path d="M8 14c8-3 16-3 24 2 8-5 16-5 24-2v38c-8-3-16-3-24 2-8-5-16-5-24-2z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M32 16v38" stroke="currentColor" stroke-width="3"/></svg>',
}


# ------------------------------------------------------------------ مخططات SVG
def svg_arch():
    def box(x, y, w, h, t, s="", fill="#F4F0FF", stroke="#5B2EE6", tc="#1B1530"):
        sub = f'<text x="{x + w / 2}" y="{y + h / 2 + 15}" class="sv2" style="fill:{"#C6F432" if tc == "#fff" else "#6B6585"}">{s}</text>' if s else ""
        return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="{fill}" stroke="{stroke}" stroke-width="1.5"/>'
                f'<text x="{x + w / 2}" y="{y + h / 2 + (0 if s else 5)}" class="sv1" style="fill:{tc}">{t}</text>{sub}')
    a = lambda x1, y1, x2, y2: f'<path d="M{x1} {y1} L{x2} {y2}" class="arr"/>'
    return f"""<svg viewBox="0 0 680 430" class="dg" direction="rtl">
<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#5B2EE6"/></marker></defs>
<text x="340" y="22" class="svh">الواجهات</text>
{box(20, 34, 150, 56, "تطبيق الطالب", "ويب / موبايل")}{box(190, 34, 150, 56, "لوحة الموظف", "الشباك")}
{box(360, 34, 140, 56, "شاشة العرض", "صالة الانتظار")}{box(520, 34, 140, 56, "الكشك", "بدون موبايل")}
{a(95, 90, 300, 140)}{a(265, 90, 320, 140)}{a(430, 90, 360, 140)}{a(590, 90, 390, 140)}
<rect x="20" y="142" width="640" height="150" rx="14" fill="#fff" stroke="#5B2EE6" stroke-width="2" stroke-dasharray="6 5"/>
<text x="340" y="164" class="svh">الخادم — ASP.NET Core 8 (C#)</text>
{box(40, 176, 140, 46, "المصادقة والصلاحيات")}{box(196, 176, 140, 46, "محرك الطابور")}
{box(352, 176, 140, 46, "الطلبات والمستندات")}{box(508, 176, 132, 46, "التقارير")}
{box(40, 232, 200, 46, "خدمة AI — Python (6 مكونات)", fill="#EAFBC2", stroke="#7DA600")}
{box(256, 232, 190, 46, "الإشعارات + WebSocket")}{box(462, 232, 178, 46, "مهمة خلفية (المهلات)")}
{a(140, 292, 140, 340)}{a(340, 292, 340, 340)}{a(540, 292, 540, 340)}
{box(40, 342, 200, 60, "PostgreSQL", "20 جدولًا", fill="#2A0E7A", stroke="#2A0E7A", tc="#fff")}
{box(256, 342, 190, 60, "مخزن الملفات", "المستندات المرفوعة")}{box(462, 342, 178, 60, "البريد (SMTP)", "اختياري ومجاني")}
</svg>"""


def svg_states():
    st = [("waiting", "في الانتظار", 70, 80), ("called", "تم الاستدعاء", 260, 80), ("serving", "قيد الخدمة", 450, 80),
          ("done", "تمت الخدمة", 610, 80), ("no_show", "لم يحضر", 260, 230), ("cancelled", "ملغاة", 70, 230)]
    nodes = "".join(
        f'<rect x="{x - 62}" y="{y - 24}" width="124" height="48" rx="24" fill="{"#2A0E7A" if k == "done" else "#F4F0FF"}" stroke="#5B2EE6" stroke-width="1.5"/>'
        f'<text x="{x}" y="{y - 1}" class="sv1" style="fill:{"#fff" if k == "done" else "#1B1530"}">{t}</text>'
        f'<text x="{x}" y="{y + 15}" class="sv3" style="fill:{"#C6F432" if k == "done" else "#6B6585"}">{k}</text>'
        for k, t, x, y in st)
    a = lambda d, lbl, lx, ly: f'<path d="{d}" class="arr"/><text x="{lx}" y="{ly}" class="sv2">{lbl}</text>'
    return f"""<svg viewBox="0 -50 690 330" class="dg">
<defs><marker id="ah2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#5B2EE6"/></marker></defs>
{nodes}
{a("M132 80 L198 80", "استدعاء", 165, 70)}{a("M322 80 L388 80", "مسح QR", 355, 70)}{a("M512 80 L548 80", "إنهاء", 530, 70)}
{a("M235 104 C215 150 125 150 105 104", "غاب ← آخر الطابور (مرة واحدة)", 168, 162)}
{a("M290 104 L290 206", "غاب مرة ثانية", 345, 160)}{a("M50 104 L50 206", "إلغاء", 28, 160)}
{a("M450 56 C430 -10 110 -10 90 56", "", 0, 0)}<text x="270" y="-6" class="sv2">تحويل لخدمة أو شباك آخر (بنفس الأقدمية)</text>
</svg>"""


def svg_journey():
    steps = ["إنشاء حساب بالكود والرقم القومي", "اختيار القسم والخدمة", "التحقق من الشروط ورفع المستندات",
             "اختيار الموعد والشباك", "تذكرة ذكية + QR", "متابعة حية وتنبيه «دورك قرّب»",
             "الاستدعاء والخدمة", "تقييم الخدمة"]
    out = []
    for i, s in enumerate(steps):
        col, row = i % 4, i // 4
        x = 600 - col * 175 if row == 0 else 75 + col * 175
        y = 60 + row * 130
        out.append(f'<circle cx="{x}" cy="{y}" r="22" fill="{"#C6F432" if i in (4, 7) else "#5B2EE6"}"/>'
                   f'<text x="{x}" y="{y + 6}" class="svn" style="fill:{"#1B1530" if i in (4, 7) else "#fff"}">{i + 1}</text>'
                   f'<foreignObject x="{x - 80}" y="{y + 28}" width="160" height="60"><div xmlns="http://www.w3.org/1999/xhtml" class="fo">{s}</div></foreignObject>')
    path = '<path d="M600 60 H75 Q30 60 30 125 Q30 190 75 190 H600" fill="none" stroke="#D8CCFF" stroke-width="6" stroke-linecap="round"/>'
    return f'<svg viewBox="0 0 680 280" class="dg">{path}{"".join(out)}</svg>'


def svg_erd():
    ent = {
        "students": (20, 20, ["id", "code", "full_name", "academic_year", "nid_hash", "governorate"]),
        "users": (20, 200, ["id", "nid_hash", "email", "role", "student_id", "staff_id"]),
        "tickets": (250, 110, ["id", "number", "status", "student_id", "service_id", "counter_id", "scheduled_for",
                               "queue_key", "predicted_wait_min"]),
        "services": (480, 20, ["id", "department_id", "name", "prefix", "fee", "conditions"]),
        "counters": (480, 210, ["id", "department_id", "name", "is_open", "is_paused", "operator_id"]),
        "service_requests": (250, 340, ["id", "student_id", "service_id", "status", "payment_status"]),
        "documents": (480, 380, ["id", "request_id", "status", "quality"]),
        "ratings": (20, 380, ["id", "ticket_id", "stars", "sentiment"]),
    }
    out = []
    for name, (x, y, cols) in ent.items():
        h = 26 + 15 * len(cols)
        out.append(f'<rect x="{x}" y="{y}" width="180" height="{h}" rx="8" fill="#fff" stroke="#5B2EE6" stroke-width="1.4"/>'
                   f'<rect x="{x}" y="{y}" width="180" height="22" rx="8" fill="#5B2EE6"/><rect x="{x}" y="{y + 12}" width="180" height="10" fill="#5B2EE6"/>'
                   f'<text x="{x + 90}" y="{y + 16}" class="sve">{name}</text>')
        for i, c in enumerate(cols):
            out.append(f'<text x="{x + 10}" y="{y + 38 + 15 * i}" class="svc">{c}</text>')
    lines = [(200, 60, 250, 150), (110, 200, 110, 132), (430, 160, 480, 70), (430, 200, 480, 260),
             (340, 280, 340, 340), (430, 380, 480, 410), (250, 260, 200, 400)]
    out += [f'<path d="M{a} {b} L{c} {d}" stroke="#9B86F0" stroke-width="1.5" fill="none" stroke-dasharray="4 3"/>'
            for a, b, c, d in lines]
    return f'<svg viewBox="0 0 680 470" class="dg erd" direction="ltr">{"".join(out)}</svg>'


def svg_phases():
    ph = [("0", "التجهيز"), ("1", "قاعدة البيانات"), ("2", "المصادقة"), ("3", "الكتالوج"), ("4", "الطابور"),
          ("5", "الوقت الفعلي"), ("6", "لوحة الموظف"), ("7", "الإشعارات"), ("8", "التقارير"), ("9", "الجودة والنشر"),
          ("AI", "الذكاء الاصطناعي"), ("✓", "مطابقة الشاشات")]
    out = []
    for i, (n, t) in enumerate(ph):
        x = 640 - (i % 6) * 120
        y = 50 + (i // 6) * 110
        hl = n in ("AI", "✓")
        out.append(f'<circle cx="{x}" cy="{y}" r="24" fill="{"#C6F432" if hl else "#5B2EE6"}"/>'
                   f'<text x="{x}" y="{y + 6}" class="svn" style="fill:{"#1B1530" if hl else "#fff"}">{n}</text>'
                   f'<text x="{x}" y="{y + 46}" class="sv1">{t}</text>')
    return (f'<svg viewBox="0 0 690 230" class="dg"><path d="M640 50 H40 M640 160 H40" stroke="#E4DBFF" stroke-width="5"/>'
            f'{"".join(out)}</svg>')


def bar_mae():
    return """<svg viewBox="0 0 600 170" class="dg">
<text x="300" y="20" class="svh">متوسط الخطأ المطلق (دقيقة) — كلما قل كان أفضل</text>
<rect x="160" y="40" width="377" height="30" rx="6" fill="#D8CCFF"/><text x="150" y="61" class="sv1" text-anchor="end">النسخة الأولى (مرفوضة)</text><text x="547" y="61" class="sv1" text-anchor="start">3.52</text>
<rect x="160" y="82" width="336" height="30" rx="6" fill="#9B86F0"/><text x="150" y="103" class="sv1" text-anchor="end">القاعدة البسيطة</text><text x="506" y="103" class="sv1" text-anchor="start">3.14</text>
<rect x="160" y="124" width="321" height="30" rx="6" fill="#5B2EE6"/><text x="150" y="145" class="sv1" text-anchor="end">الموديل المعتمد</text><text x="491" y="145" class="sv1" text-anchor="start">3.00</text>
</svg>"""


# ------------------------------------------------------------------ الصفحات
def front():
    team = TEAM["team"]
    names = "".join(
        f'<div class="nm">{esc(n["name"])}{"<span class=lead>قائد الفريق</span>" if n.get("leader") else ""}</div>' for n in team)
    sups = "".join(f'<div class="nm">{esc(s)}</div>' for s in TEAM["supervisors"])
    cover = f"""
<section class="full cover">
  <div class="cv-shape s1"></div><div class="cv-shape s2"></div><div class="cv-dots"></div>
  <div class="cv-top">
    <div class="cv-inst"><div>{C.UNIVERSITY}</div><div>{C.COLLEGE}</div><div>{C.DEPARTMENT}</div></div>
    <div class="cv-logo">{LOGO}</div>
  </div>
  <div class="cv-mid">
    <div class="cv-tag">مشروع التخرج</div>
    <h1>{C.TITLE_AR}</h1>
    <div class="cv-en">{C.TITLE_AR_2}</div>
    <div class="cv-en2">{C.TITLE_EN}</div>
    <div class="cv-ticket"><div><small>رقم دورك الآن</small><b>A — 024</b></div><div class="tk-side"><small>الانتظار المتوقع</small><b>5 – 7 د</b></div></div>
  </div>
  <div class="cv-people">
    <div class="cv-block"><div class="cv-lbl">إعداد</div>{names}</div>
    <div class="cv-block"><div class="cv-lbl">إشراف</div>{sups}</div>
  </div>
  <div class="cv-year">العام الجامعي {C.YEAR}</div>
</section>"""

    tcards = "".join(
        f'<div class="tm{" leader" if n.get("leader") else ""}"><div class="av">{LOGO if n.get("leader") else ""}<span>{i + 1}</span></div>'
        f'<div class="tm-n">{esc(n["name"])}</div><div class="tm-r">{esc(n.get("role", ""))}</div>'
        f'{"<div class=tm-b>قائد الفريق</div>" if n.get("leader") else ""}</div>' for i, n in enumerate(team))
    team_pg = f"""<section class="page center-page"><div class="pg-title">فريق العمل</div><div class="team">{tcards}</div></section>"""

    basmala = """<section class="page basmala">
<div class="bs-1">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</div>
<div class="bs-orn">❁</div>
<div class="bs-2">﴿ يَرْفَعِ اللَّهُ الَّذِينَ آمَنُوا مِنكُمْ وَالَّذِينَ أُوتُوا الْعِلْمَ دَرَجَاتٍ ﴾</div>
<div class="bs-3">صدق الله العظيم — سورة المجادلة: 11</div></section>"""

    ded = f'<section class="page prose-page"><div class="pg-title">الإهداء</div><div class="prose">{C.DEDICATION}</div></section>'
    sup_lines = "".join(f"<div>{esc(s)}</div>" for s in TEAM["supervisors"])
    thanks = (f'<section class="page prose-page"><div class="pg-title">شكر وتقدير</div><div class="prose">{C.THANKS}'
              f'<div class="sig">{sup_lines}</div></div></section>')
    abstract = (f'<section class="page abstract"><div class="pg-title">ملخص المشروع</div>{mark("abs")}<div class="prose">{C.ABSTRACT_AR}</div>'
                f'<div class="pg-title en">Abstract</div><div class="prose en" dir="ltr">{C.ABSTRACT_EN}</div>'
                f'<div class="kw"><b>الكلمات المفتاحية:</b> إدارة الطوابير، شؤون الطلاب، التحول الرقمي، C#، ASP.NET Core، الذكاء الاصطناعي، تعلم الآلة</div></section>')
    TOC.insert(0, (2, "abs", "ملخص المشروع (عربي / English)"))
    return cover + team_pg + basmala + ded + thanks + abstract


def toc_pages(pages=None):
    pages = pages or {}
    rows = []
    for lvl, i, t in TOC:
        p = pages.get(i, "")
        rows.append(f'<div class="toc-r l{lvl}"><span class="toc-t">{t}</span><span class="toc-d"></span><span class="toc-p">{p}</span></div>')
    frows = "".join(f'<div class="toc-r l3"><span class="toc-t">شكل {n + 1}: {t}</span><span class="toc-d"></span>'
                    f'<span class="toc-p">{pages.get(i, "")}</span></div>' for n, (i, t) in enumerate(FIGS))
    return (f'<section class="page toc"><div class="pg-title">الفهرس</div>{"".join(rows)}</section>'
            f'<section class="page toc"><div class="pg-title">فهرس الأشكال</div>{frows}</section>')


def ch1():
    s = chapter(1, "مقدمة عن المشروع", "الفكرة، المشكلة، الأهداف، والأهمية",
                ["فكرة المشروع بالتفصيل", "مشكلة البحث", "أهداف المشروع وأهميته", "الأدوات والتقنيات",
                 "لماذا اخترنا المشروع", "المشكلات التي يحلها", "منهجية العمل"], ICON["intro"])
    s += f"""<section class="page title-page">{h2("عنوان المشروع")}
<div class="tp-ill">{LOGO}</div>
<div class="tp-ar">{C.TITLE_AR}</div><div class="tp-en" dir="ltr">{C.TITLE_AR_2}<br><span>{C.TITLE_EN}</span></div>
{chips(["حجز الدور عن بُعد", "متابعة لحظية", "رفع المستندات مسبقًا", "موعد مسبق", "لوحة الموظف", "تقارير الأداء", "ذكاء اصطناعي محلي"])}
</section>
<section class="flow">
{h2("فكرة المشروع بالتفصيل")}
<p>«منظومة الطابور الذكي» منصة رقمية متكاملة تنقل طابور شؤون الطلاب من أمام الشباك إلى هاتف الطالب. بدلًا من أن يقف
الطالب ساعات في صالة مزدحمة دون أن يعرف متى سيأتي دوره أو ما الأوراق المطلوبة، يستطيع من خلال المنصة أن:</p>
<ul class="ticks">
<li>يختار القسم والخدمة المطلوبة (إثبات قيد، بيان نجاح، تجديد كارنيه، تأجيل تجنيد، سداد مصروفات، تكافل اجتماعي…)، ويرى
الرسوم وعدد المنتظرين والوقت المتوقع قبل أن يتحرك من بيته.</li>
<li>يطّلع على <b>شروط الخدمة</b> فيتحقق النظام منها تلقائيًا (مثل سريان القيد أو أن الخدمة لطلاب الفرقة الرابعة)، ويرى
<b>المستندات المطلوبة</b> ويرفعها مسبقًا مع فحص فوري لجودة الصورة.</li>
<li>يحجز دوره <b>فورًا</b>، أو بـ<b>موعد مسبق</b> في فترة زمنية يختارها، ويختار شباكًا بعينه أو يترك النظام يوجّهه
لأسرع شباك.</li>
<li>يحصل على <b>تذكرة ذكية</b> برقم ورمز QR ونطاق للوقت المتوقع، ويتابع مكانه في الطابور لحظيًا، ويصله تنبيه عندما
«يقترب دوره» وتنبيه آخر عند استدعائه.</li>
</ul>
<p>وفي الجهة الأخرى يعمل الموظف من <b>لوحة شباك</b> يستدعي منها التالي، ويرى بيانات الطالب ومستنداته وحالة سداده قبل وصوله،
ويحوّل التذكرة لشباك آخر، أو يسجّل الغياب. وتتابع الإدارة <b>مؤشرات الأداء اليومية</b> وتوقعات الزحام، وتصدّر تقارير
PDF وExcel. ويعرض <b>شاشة عرض</b> في الصالة الأرقام المستدعاة فقط دون أي بيانات شخصية، ويتيح <b>كشك</b> الحجز للطلاب
الذين لا يملكون هاتفًا ذكيًا.</p>
{callout("الفكرة في جملة", "«دورك في الكلية، بقى أذكى وأسهل»: احجز من مكانك، واحضر في وقتك، وأوراقك جاهزة قبل ما توصل.", "lime")}

{h2("مشكلة البحث")}
<p>من خلال ملاحظتنا كطلاب، ومراجعة الأنظمة المتاحة في الجامعات المصرية (الفصل الخامس)، رصدنا المشكلات التالية:</p>
{cards([
    ("طوابير طويلة بلا معلومة", "لا يعرف الطالب عدد من أمامه أو متى يأتي دوره، فيضطر للانتظار واقفًا لساعات."),
    ("أوراق ناقصة ورحلات متكررة", "يكتشف الطالب نقص مستند عند الشباك، فيعود في يوم آخر ويقف في الطابور من جديد."),
    ("ضغط على الموظف", "يتعامل الموظف مع زحام وأسئلة متكررة دون أدوات تنظيم أو أولوية أو تحويل منظم."),
    ("غياب البيانات", "لا تعرف الإدارة أوقات الذروة ولا متوسط الانتظار ولا أداء كل شباك، فلا تخطط لعدد الشبابيك."),
    ("بوابات بلا طابور", "البوابات الإلكترونية الحالية تغطي النتائج والمصروفات، لكنها لا تنظّم الحضور الفعلي للمكاتب."),
    ("حلول تجارية غير مناسبة", "أنظمة الطوابير المتاحة مصممة للبنوك والمستشفيات، مدفوعة، وغير مخصصة لإجراءات شؤون الطلاب العربية."),
])}

{h2("أهداف المشروع")}
<ol class="goals">
<li>تقليل وقت انتظار الطالب داخل الكلية عبر الحجز عن بُعد والمتابعة اللحظية.</li>
<li>تقليل الزيارات المتكررة بإظهار الشروط والمستندات مسبقًا وفحصها قبل الحضور.</li>
<li>تنظيم عمل الموظف بلوحة شباك واضحة تدعم الاستدعاء والتحويل والأولوية وتسجيل الغياب.</li>
<li>تزويد الإدارة بمؤشرات أداء وتقارير وتوقعات للزحام تساعد على اتخاذ القرار.</li>
<li>توظيف الذكاء الاصطناعي بشكل عملي ومجاني لتوقع الانتظار والزحام، ومساعدة الطالب، وفحص المستندات وتحليل الآراء.</li>
<li>حماية بيانات الطلاب الشخصية وعدم تخزين الرقم القومي بصورته الأصلية.</li>
</ol>

{h2("أهمية المشروع")}
{cards([
    ("للطالب", "توفير الوقت والجهد، ومعرفة المطلوب مسبقًا، وتجربة منظمة ومحترمة بدل الوقوف في الزحام."),
    ("للموظف", "عمل أهدأ وأكثر تنظيمًا، ومستندات مُراجَعة قبل وصول الطالب، وتقليل الأسئلة المتكررة."),
    ("للإدارة", "بيانات حقيقية عن الأداء والذروة، وتوزيع أفضل للشبابيك، وتقارير يومية جاهزة."),
    ("للكلية والدولة", "خطوة عملية في التحول الرقمي داخل الجامعة، تتماشى مع توجه الدولة نحو «مصر الرقمية»، بتكلفة شبه معدومة."),
], 2)}

{h2("الفئات المستهدفة والأدوار")}
{table(["الدور", "من هو", "أهم ما يفعله في النظام"], [
    ["الطالب", "كل طلاب الكلية (من كشف شؤون الطلاب)", "الحجز، رفع المستندات، المتابعة، التقييم، الشكاوى"],
    ["الموظف", "موظفو الشبابيك", "فتح الشباك، الاستدعاء، الخدمة، التحويل، مراجعة المستندات"],
    ["المشرف", "رئيس القسم / مسؤول الخدمة", "إدارة الخدمات والشبابيك والمواعيد، التقارير، توقع الزحام"],
    ["الأدمن", "مسؤول النظام", "الأقسام، استيراد الكشوف، اعتماد الموظفين، سجل التدقيق"],
    ["الكشك والشاشة", "أجهزة داخل الكلية", "حجز للطلاب بدون موبايل، وعرض الأرقام المستدعاة"],
], caption="أدوار المستخدمين")}

{h2("الأدوات والتقنيات والمكتبات المستخدمة")}
<p>اخترنا مجموعة تقنيات حديثة <b>مجانية ومفتوحة المصدر بالكامل</b>، لا تحتاج أي اشتراك أو خدمة مدفوعة:</p>
{table(["المجال", "التقنية"], [
    ["لغات البرمجة", "C# (الخادم)، Python 3.12 (الذكاء الاصطناعي)، SQL"],
    ["إطار الخادم", "ASP.NET Core 8 (.NET 8)"],
    ["قاعدة البيانات", "PostgreSQL 16 + Entity Framework Core 8 (مع الترحيل Migrations)"],
    ["الأمان", "BCrypt لكلمات المرور، JWT للجلسات، SHA-256 للرقم القومي"],
    ["الوقت الفعلي", "WebSocket"],
    ["الذكاء الاصطناعي", "خدمة FastAPI بلغة Python: scikit-learn، NumPy، Pillow، OpenCV، Tesseract OCR"],
    ["التقارير", "ClosedXML (Excel)، QuestPDF (PDF عربي)، QRCoder"],
    ["النشر والاختبار", "Docker، docker-compose، xUnit (C#)، pytest (Python)"],
], caption="ملخص تقنيات الخادم والذكاء الاصطناعي (تقنيات الواجهات في الجزء الخاص بها)")}

{h2("لماذا اخترنا هذا المشروع؟")}
<ul class="ticks">
<li><b>مشكلة نعيشها:</b> وقفنا بأنفسنا في هذه الطوابير، ونعرف تفاصيلها.</li>
<li><b>فجوة حقيقية في السوق المصري:</b> لم نجد نظام طوابير مخصصًا لشؤون الطلاب في الجامعات المصرية (انظر الفصل الخامس).</li>
<li><b>أثر مباشر وقابل للقياس:</b> دقائق انتظار أقل، وزيارات متكررة أقل، وبيانات تساعد الإدارة.</li>
<li><b>فرصة لتطبيق ما تعلمناه:</b> قواعد البيانات، وبرمجة الخوادم، والأمان، وتعلم الآلة، في مشروع واحد متكامل.</li>
<li><b>قابل للتطبيق فعلًا:</b> تكلفة تشغيل شبه معدومة لأن كل مكوناته مجانية، ويعمل على سيرفر الكلية.</li>
</ul>

{h2("المشكلات التي يحلها المشروع")}
{table(["المشكلة", "الحل في المنظومة"], [
    ["الانتظار واقفًا دون معلومة", "حجز عن بُعد + مكانك في الطابور لحظيًا + تنبيه «دورك قرّب»"],
    ["نقص الأوراق واكتشافه عند الشباك", "عرض المستندات والشروط مسبقًا، ورفعها وفحص جودتها، وتدقيق استباقي من الموظف"],
    ["زحام في أوقات معينة", "الحجز بموعد مسبق في فترات محددة السعة، وتوقع الزحام لفتح شبابيك إضافية"],
    ["عدم عدالة الدور", "ترتيب صارم بالأسبقية، وأولوية لذوي الهمم، والاحتفاظ بالأقدمية عند التحويل"],
    ["طالب غائب يعطّل الشباك", "مهلة حضور 3 دقائق، ثم آخر الطابور مرة واحدة، ثم إلغاء تلقائي"],
    ["طلاب بلا هواتف ذكية", "كشك حجز بالكود والرقم القومي، وطباعة تذكرة"],
    ["قرارات بلا بيانات", "لوحات أداء يومية، تقارير Excel وPDF، وتوصيات تلقائية"],
    ["مخاطر الخصوصية", "الرقم القومي لا يُخزَّن، وشاشة العرض بلا أسماء، وسجل تدقيق لكل عملية حساسة"],
], caption="المشكلات والحلول")}

{h2("منهجية العمل ومراحل التنفيذ")}
<p>اتبعنا منهجية تطوير تدريجية (Incremental)، فقسّمنا العمل إلى مراحل صغيرة لكل منها «تعريف انتهاء» واضح واختبارات
تلقائية، ولا ننتقل لمرحلة قبل نجاح سابقتها. بدأنا بدراسة الأنظمة المشابهة، ثم بناء الخادم مرحلة بمرحلة، ثم مكونات
الذكاء الاصطناعي، وأخيرًا مطابقة كل ميزة في تصميم الواجهات باختبار مستقل.</p>
{svgfig(svg_phases(), "مراحل تنفيذ المشروع")}
</section>"""
    return s


def ch2():
    import re as _re
    pk = _re.findall(r'PackageReference Include="([^"]+)" Version="([^"]+)"', (REPO / "backend/src/Scq.Api/Scq.Api.csproj").read_text())
    py = _re.findall(r'"([A-Za-z0-9_.\-\[\]]+)==([0-9.]+)"', (REPO / "ai/pyproject.toml").read_text())
    use = {
        "Npgsql.EntityFrameworkCore.PostgreSQL": "الاتصال بـ PostgreSQL عبر EF Core", "Microsoft.EntityFrameworkCore.Sqlite": "قاعدة SQLite للتجربة والاختبارات",
        "Microsoft.EntityFrameworkCore.Design": "أدوات الترحيل (Migrations)", "Microsoft.EntityFrameworkCore.Proxies": "تحميل العلاقات تلقائيًا",
        "Microsoft.AspNetCore.Authentication.JwtBearer": "رموز الجلسات JWT", "BCrypt.Net-Next": "تشفير كلمات المرور",
        "ClosedXML": "قراءة كشوف Excel وتصدير التقارير", "QRCoder": "توليد رمز QR للتذكرة", "QuestPDF": "تقارير PDF عربية",
        "Swashbuckle.AspNetCore": "توثيق الـ API على /docs", "numpy": "العمليات الحسابية ومعالجة الصور", "scikit-learn": "تعلم الآلة والبحث النصي",
        "joblib": "حفظ الموديل المدرّب", "pillow": "فحص جودة الصور", "opencv-python-headless": "تجهيز صور المستندات قبل القراءة",
        "pytesseract": "قراءة النصوص (OCR)", "fastapi": "خدمة HTTP للذكاء الاصطناعي", "uvicorn[standard]": "تشغيل خدمة الذكاء الاصطناعي",
        "python-multipart": "استقبال الملفات في خدمة الذكاء الاصطناعي",
    }
    rows = [[f'<span dir="ltr">{n}</span>', f'<span dir="ltr">{v}</span>', ("C# — " if (n, v) in pk else "Python — ") + use.get(n, "")] for n, v in pk + py if n in use]
    s = chapter(2, "لغات البرمجة والتقنيات المستخدمة", "لماذا اخترنا كل تقنية، وفيمَ استخدمناها",
                ["لغة C#", "لغة Python", "لغة SQL وقاعدة PostgreSQL", "إطار ASP.NET Core", "أهم المكتبات", "أدوات التطوير والنشر"], ICON["code"])
    s += f"""<section class="flow">
<p class="lead">تم بناء النظام بثلاث لغات، كل لغة في المكان الذي تتفوق فيه: <b>C#</b> لمنطق الخادم، و<b>Python</b> للذكاء
الاصطناعي، و<b>SQL</b> لتخزين البيانات. ويتواصل الخادم مع خدمة الذكاء الاصطناعي عبر HTTP. وكان معيار الاختيار: الجودة،
والانتشار، والمجانية الكاملة.</p>
{h2("لغة البرمجة C#")}
<div class="tech"><div class="tech-logo fa">C#</div><div>
<p>لغة برمجة حديثة من Microsoft تعمل على منصة <b>.NET 8</b> المجانية مفتوحة المصدر، وتعمل على ويندوز ولينكس. تتميز بالأنواع
الصارمة (Strong Typing) التي تكشف الأخطاء قبل التشغيل، وبالسرعة العالية، وبأدوات تطوير ممتازة.</p>
<p><b>فائدتها في المشروع:</b> كتابة كل منطق النظام (الحجز والطابور والصلاحيات والطلبات والتقارير) بكود منظم وآمن، واستخدام
<b>LINQ</b> للاستعلام عن البيانات بكود C# بدل كتابة SQL يدويًا.</p></div></div>

{h2("لغة البرمجة Python")}
<div class="tech"><div class="tech-logo py">Py</div><div>
<p>اللغة الأكثر انتشارًا في علوم البيانات والذكاء الاصطناعي، بمكتبات جاهزة قوية مثل scikit-learn وOpenCV.</p>
<p><b>فائدتها في المشروع:</b> بناء مكونات الذكاء الاصطناعي الستة كخدمة مستقلة (FastAPI) يناديها الخادم؛ فإذا توقفت يكمل
الخادم عمله بقواعد بسيطة بدلًا منها.</p></div></div>

{h2("لغة SQL وقاعدة البيانات PostgreSQL")}
<div class="tech"><div class="tech-logo pg">SQL</div><div>
<p>PostgreSQL قاعدة بيانات علائقية مفتوحة المصدر، قوية وموثوقة، تُستخدم في أنظمة كبيرة حول العالم، وتدعم المعاملات
(Transactions) والقيود والفهارس الجزئية.</p>
<p><b>فائدتها في المشروع:</b> ضمان سلامة البيانات عند الحجز المتزامن؛ فمثلًا استخدمنا <b>فهرسًا فريدًا جزئيًا</b> يضمن على
مستوى القاعدة نفسها أن الطالب لا يملك أكثر من تذكرة نشطة واحدة، حتى لو أرسل طلبين في اللحظة نفسها. واستخدمنا
<b>Entity Framework Core</b> للتعامل معها من C#، وملفات <b>الترحيل (Migrations)</b> لإدارة تغييرات الجداول دون فقد البيانات.</p></div></div>

{h2("إطار العمل ASP.NET Core 8")}
<div class="tech"><div class="tech-logo pg">.NET</div><div>
<p>إطار Microsoft المجاني لبناء واجهات برمجة التطبيقات (APIs)، من أسرع أطر الخوادم في العالم. يتحقق تلقائيًا من صحة البيانات
المرسلة، ويدعم JWT وWebSocket وتحديد معدل الطلبات، ويولّد توثيقًا تفاعليًا للـ API على صفحة <span dir="ltr">/docs</span>.</p>
<p><b>فائدته في المشروع:</b> بناء نحو 100 نقطة اتصال، مع رسائل خطأ عربية واضحة، وتوثيق جاهز يعتمد عليه فريق الواجهات مباشرة،
وتحديثات لحظية لشاشة العرض والطالب عبر WebSocket.</p></div></div>

{h2("أهم المكتبات المستخدمة")}
{table(["المكتبة", "الإصدار", "استخدامها في المشروع"], rows, "small", "المكتبات وإصداراتها (من ملفي Scq.Api.csproj و ai/pyproject.toml)")}

{h2("أدوات التطوير والنشر")}
{cards([
    ("Docker و docker-compose", "تشغيل النظام كاملًا (قاعدة البيانات + خدمة الذكاء الاصطناعي + الخادم) بأمر واحد على أي سيرفر."),
    ("xUnit و pytest", "74 اختبارًا تلقائيًا: 56 للخادم بلغة C# (منها 20 تطابق شاشات التصميم) و18 للذكاء الاصطناعي بلغة Python."),
    ("Git", "إدارة إصدارات الكود والعمل الجماعي."),
    ("WebSocket", "قناة اتصال مفتوحة لتحديث الطابور وشاشة العرض لحظيًا دون إعادة تحميل."),
    ("SMTP", "إرسال الإشعارات ورابط استعادة كلمة المرور بالبريد عبر أي خدمة بريد مجانية."),
])}
{callout("لماذا كل شيء مجاني؟", "اخترنا عن قصد تقنيات مفتوحة المصدر وتشغيل الذكاء الاصطناعي محليًا على السيرفر، حتى تستطيع الكلية تشغيل النظام دون أي تكلفة اشتراك، ودون إرسال بيانات الطلاب لأي جهة خارجية.", "lime")}
</section>"""
    return s


SCREENS_STUDENT = [
    ("landing.jpg", "الصفحة الرئيسية للمنصة", "تعرض فكرة النظام ومزاياه، وعدد الشبابيك المتاحة ومتوسط الانتظار، وخطوات «من الحجز للخدمة في 3 خطوات».", "GET /catalog/summary"),
    ("login.jpg", "تسجيل الدخول", "دخول الطالب أو الموظف بالرقم القومي أو البريد الإلكتروني، مع «تذكر تسجيل دخولي» و«نسيت كلمة المرور».", "POST /auth/login"),
    ("reg_student.jpg", "إنشاء حساب طالب", "يتحقق النظام من الكود والرقم القومي والفرقة مقابل كشف الكلية الرسمي قبل إنشاء الحساب، مع تأكيد كلمة المرور والموافقة على الشروط.", "POST /auth/student/register"),
    ("reset.jpg", "تعيين كلمة مرور جديدة", "عبر رابط مؤقت يُرسل بالبريد ويصلح مرة واحدة، مع تسجيل الخروج من كل الأجهزة.", "POST /auth/password/reset"),
    ("step1.jpg", "الخطوة 1: تحديد الخدمة", "بطاقات الأقسام بحالتها (متاح، طابور سريع، كثافة مرتفعة)، والانتظار التقريبي، والرسوم، مع البحث والتصنيفات.", "GET /catalog/departments"),
    ("step1_dept.jpg", "خدمات قسم شؤون الطلاب", "خدمات القسم مقسّمة لتبويبات، ولكل خدمة الشبابيك التي تقدمها وعدد المنتظرين، و«تذكرة استفسار عام» إن لم يجد الطالب خدمته.", "GET /catalog/departments"),
    ("step2.jpg", "الخطوة 2: المستندات والشروط", "شروط قبول الطلب بتحقق رقمي تلقائي، والمستندات المطلوبة (إلزامي/حسب الحالة)، ورفعها مع فحص الجودة.", "GET /catalog/services/{id}/eligibility"),
    ("step3.jpg", "الخطوة 3: الموعد والشباك", "مؤشر الازدحام الحالي، واختيار اليوم والفترة (مع فترة موصى بها)، والشبابيك المتاحة، و«التوجيه الذكي لأسرع شباك».", "GET /catalog/services/{id}/slots"),
    ("step4.jpg", "الخطوة 4: التذكرة الذكية", "رقم التذكرة ورقمها المرجعي ورمز QR والوقت المتوقع كنطاق، مع «متابعة الدور الحية» وإرشادات الوصول.", "GET /tickets/{id}/live"),
    ("student_home.jpg", "بوابة الطالب", "الحجز النشط ونسبة التقدم في الطابور، و«تأكيد الوصول للصالة»، والمستندات المطلوب تجهيزها، وصندوق الشكاوى والمقترحات.", "POST /tickets/{id}/arrive"),
    ("student_profile.jpg", "الملف الشخصي للطالب", "البيانات الأكاديمية من الكشف، وتاريخ الميلاد والمحافظة مستخرجة من الرقم القومي دون تخزينه، وتفضيلات التنبيهات.", "GET /profile"),
]
SCREENS_STAFF = [
    ("reg_staff.jpg", "إنشاء حساب موظف", "يُفعَّل فورًا إن كان الموظف في كشف الكلية (مع مطابقة الكود الوظيفي)، وإلا يُرسل الطلب لاعتماد الأدمن.", "POST /auth/staff/register"),
    ("staff_home.jpg", "الرئيسية للموظف", "عدد المنتظرين والزيادة في آخر 15 دقيقة، ومتوسط الانتظار، والمنجز من المستهدف اليومي، والمعاملة الحالية، والإيقاف المؤقت.", "GET /stats/today"),
    ("queue.jpg", "إدارة الطابور المباشر", "استدعاء التالي أو «نداء فوري» لتذكرة بعينها، والتحويل لشباك آخر، والأولوية، وتسجيل الغياب بعدّاد مهلة، مع فلاتر وبحث.", "GET /counters/{id}/queue"),
    ("requests.jpg", "فحص وتدقيق الطلبات والمستندات", "بطاقات الوارد والمكتمل وقيد المراجعة، و«التدقيق الاستباقي الذكي» لأوراق أول 3 تذاكر، واعتماد المستندات وحالة السداد.", "GET /requests/upcoming"),
    ("performance.jpg", "أداء الشباك ومؤشرات الكفاءة", "المعاملات المنجزة، ومتوسط زمن المعاملة، ومعدل الالتزام بالنداء، ورضا الطلاب، والتوزيع بالساعة وأنواع الخدمات.", "GET /stats/today?counter_id="),
    ("daily.jpg", "إحصائية سريعة للأداء اليومي", "التذاكر المخدومة والمنتظرة، وتوزيع الإنجاز على الفترات، وأكثر الخدمات طلبًا، وتوصية النظام، وتصدير ملخص اليوم PDF.", "GET /stats/today/export.pdf"),
    ("support.jpg", "المساعدة والدعم الفني", "دليل الإجراءات السريعة، وإرسال بلاغ دعم فني يتعرّف تلقائيًا على الشباك مع تحديد الأولوية.", "POST /support/tickets"),
    ("staff_profile.jpg", "الملف الشخصي للموظف", "البيانات الوظيفية والشباك الحالي، وتفضيلات التنبيهات: صوت النداء، والتحويل، ووقت الذروة، وتقرير اليوم بالبريد.", "PATCH /profile"),
]


def screen_pages(items):
    out = []
    for img, title, desc, ep in items:
        out.append(f'<div class="screen">{h3(title)}<p>{desc} <span class="ep" dir="ltr">{ep}</span></p>{fig(img, title, h=150)}</div>')
    return "".join(out)


def ch3():
    s = chapter(3, "تحليل النظام والتصميم", "المعمارية، قاعدة البيانات، الأمان، وواجهات المستخدم",
                ["المعمارية العامة", "دورة حياة التذكرة ورحلة الطالب", "قاعدة البيانات", "واجهات برمجة التطبيقات",
                 "الأمان والخصوصية", "واجهات المستخدم (Frontend)"], ICON["design"])
    api = [
        ["المصادقة", "/auth/*", "تسجيل الطالب والموظف، الدخول، التجديد، الخروج، استعادة كلمة المرور"],
        ["الكتالوج", "/catalog/*", "الأقسام والخدمات، الازدحام، الشبابيك، الأيام والفترات، الشروط"],
        ["التذاكر", "/tickets/*، /kiosk/*", "الحجز، تذكرتي، المتابعة الحية، الوصول، الإلغاء، التأجيل، التقييم، QR"],
        ["الشبابيك", "/counters/*", "فتح/إغلاق/إيقاف مؤقت، استدعاء التالي، نداء فوري، قائمة الطابور"],
        ["الطلبات", "/requests/*، /documents/*", "الطلبات، رفع المستندات، المراجعة، السداد، التدقيق الاستباقي"],
        ["العرض", "/display/*، /ws/*", "شاشة الصالة وتحديثات لحظية بالـ WebSocket"],
        ["التقارير", "/stats/*", "لوحة اليوم، المؤشرات، أداء الموظفين، Excel وPDF"],
        ["الذكاء الاصطناعي", "/ai/*", "توقع الانتظار والزحام، المساعد، تدريب الموديل، تحليل التقييمات"],
        ["الإدارة", "/admin/*", "الأقسام والخدمات والشبابيك والمواعيد والإجازات، الكشوف، الاعتماد، سجل التدقيق"],
        ["البوابة", "/profile، /feedback، /support/*", "الملف الشخصي والتفضيلات، الشكاوى والمقترحات، الدعم الفني"],
    ]
    tables = [
        ["students", "كشف الطلاب الرسمي (مصدر التحقق)"], ["staff", "كشف الموظفين"], ["users", "الحسابات والأدوار والتفضيلات"],
        ["departments", "الأقسام وموقعها وكود الصالة"], ["services", "الخدمات والرسوم والشروط"], ["required_documents", "مستندات كل خدمة"],
        ["counters", "الشبابيك وحالتها والموظف الحالي"], ["counter_services", "ربط الشبابيك بالخدمات"], ["working_hours", "مواعيد العمل"],
        ["holidays", "الإجازات"], ["daily_sequences", "ترقيم التذاكر اليومي"], ["tickets", "التذاكر وحالتها وأوقاتها"],
        ["ticket_events", "سجل كل حدث على التذكرة"], ["service_requests", "الطلبات وحالتها وسدادها"], ["documents", "المستندات المرفوعة وجودتها"],
        ["notifications", "الإشعارات"], ["ratings", "التقييمات وتحليل مشاعرها"], ["feedback", "الشكاوى والمقترحات"],
        ["support_tickets", "بلاغات الدعم الفني"], ["password_resets", "روابط استعادة كلمة المرور"], ["audit_logs", "سجل التدقيق"],
    ]
    s += f"""<section class="flow">
{h2("المعمارية العامة للنظام")}
<p>يتبع النظام معمارية «خادم مركزي + واجهات متعددة»: كل الواجهات (تطبيق الطالب، لوحة الموظف، شاشة العرض، الكشك) تتواصل
مع خادم واحد عبر API موحّد، والخادم وحده هو من يتعامل مع قاعدة البيانات، مما يضمن تطبيق نفس القواعد والصلاحيات على الجميع.</p>
{svgfig(svg_arch(), "المعمارية العامة للنظام")}

{h2("دورة حياة التذكرة")}
<p>كل تذكرة تمر بحالات محددة، ولا ينتقل النظام بين حالتين إلا بقاعدة واضحة، وكل انتقال يُسجَّل في جدول الأحداث:</p>
{svgfig(svg_states(), "حالات التذكرة والانتقالات بينها")}
{cards([
    ("الترتيب", "أصحاب الأولوية أولًا، ثم الأسبق حجزًا. وصاحب الموعد المسبق يدخل الطابور قبل موعده بـ 10 دقائق."),
    ("مهلة الحضور", "بعد الاستدعاء أمام الطالب 3 دقائق؛ إن غاب يعود لآخر الطابور مرة واحدة، وفي الثانية تُلغى التذكرة تلقائيًا."),
    ("التحويل", "عند تحويل الطالب لخدمة أو شباك آخر يحتفظ بأقدميته فلا يُظلم بالعودة لآخر الطابور."),
    ("صلاحية اليوم", "التذكرة صالحة حتى نهاية دوام يومها، وما يتبقى يُغلق تلقائيًا بمهمة خلفية."),
])}

{h2("رحلة الطالب داخل النظام")}
{svgfig(svg_journey(), "رحلة الطالب من التسجيل حتى التقييم")}

{h2("تصميم قاعدة البيانات")}
<p>تتكون قاعدة البيانات من <b>20 جدولًا</b>. يوضح الشكل التالي الجداول الأساسية والعلاقات بينها:</p>
{svgfig(svg_erd(), "مخطط مبسّط لأهم جداول قاعدة البيانات وعلاقاتها")}
{table(["الجدول", "الوظيفة"], [[f'<span dir="ltr">{a}</span>', b] for a, b in tables], "small two", "جداول قاعدة البيانات")}

{h2("واجهات برمجة التطبيقات (API)")}
<p>يوفر الخادم أكثر من <b>100 نقطة اتصال</b> مقسمة إلى مجموعات، وكلها موثّقة تلقائيًا على صفحة <span dir="ltr">/docs</span>:</p>
{table(["المجموعة", "المسار", "الوظائف"], [[a, f'<span dir="ltr">{b}</span>', c] for a, b, c in api], "small", "مجموعات الـ API")}

{h2("الأمان وحماية الخصوصية")}
{cards([
    ("الرقم القومي لا يُخزَّن", "يُحفظ بصمة مشفّرة (SHA-256 + مفتاح سري) وآخر 4 أرقام فقط. نستخرج تاريخ الميلاد والمحافظة وقت الاستيراد ثم لا نحتفظ بالرقم."),
    ("كلمات المرور", "مشفّرة بـ bcrypt، وشرطها 8 أحرف على الأقل بها حرف ورقم."),
    ("الجلسات", "رموز JWT قصيرة العمر مع رمز تجديد، و«الخروج» أو تغيير كلمة المرور يبطل كل الجلسات فورًا."),
    ("محاولات التخمين", "قفل الحساب 15 دقيقة بعد 5 محاولات خاطئة، وتحديد عدد الطلبات للمسارات الحساسة."),
    ("الملفات المرفوعة", "يُفحص نوع الملف من محتواه الحقيقي لا من اسمه، والحد الأقصى 5MB، ولا يراه إلا صاحبه والموظف المختص."),
    ("الصلاحيات والتدقيق", "كل موظف يعمل في قسمه فقط، وكل عملية حساسة تُسجَّل في سجل التدقيق، وشاشة العرض بلا أي اسم."),
])}
</section>
<section class="page">
{h2("واجهات المستخدم (Frontend)")}
<div class="placeholder"><div class="ph-i">✎</div><div class="ph-t">يُستكمل هذا الجزء من مسؤولة الواجهات الأمامية</div>
<p>التصميم، الشاشات، والتقنيات المستخدمة في الواجهات. كل شاشة تتصل بالخادم عبر نقاط الاتصال الموضحة في جدول الـ API أعلاه.</p></div>
</section>"""
    return s


def ch4():
    s = chapter(4, "الذكاء الاصطناعي وأهم الأكواد", "ستة مكونات ذكية مجانية تعمل محليًا، وأهم أجزاء الكود، والاختبارات",
                ["توقع وقت الانتظار", "توقع الازدحام", "المساعد الذكي", "فحص وقراءة المستندات (OCR)", "تحليل التقييمات", "أهم الأكواد", "الاختبار والجودة"], ICON["ai"])
    s += f"""<section class="flow">
{h2("مكونات الذكاء الاصطناعي")}
<p>صممنا الذكاء الاصطناعي في المشروع ليكون <b>عمليًا وصادقًا ومجانيًا</b>: يعمل على سيرفر الكلية نفسه دون أي خدمة مدفوعة، ولا
تُرسل بيانات الطلاب لأي جهة خارجية، ولا يُستخدم أي موديل إلا إذا أثبت تفوقه على البديل البسيط.</p>
{table(["المكوّن", "ماذا يفعل", "الطريقة"], [
    ["AI-1 توقع الانتظار", "يتوقع دقائق انتظار الطالب", "Gradient Boosting يتعلم تصحيح القاعدة البسيطة"],
    ["AI-2 توقع الازدحام", "الزحام المتوقع لكل ساعة وعدد الشبابيك المقترح", "تحليل إحصائي لآخر 8 أسابيع"],
    ["AI-3 المساعد الذكي", "يجيب الطالب بالعربية والعامية عن الخدمات والمستندات", "بحث دلالي TF-IDF على الحروف"],
    ["AI-4 فحص المستندات", "يكشف الصورة المهزوزة أو المظلمة أو منخفضة الدقة", "معالجة صور (Laplacian) + OCR اختياري"],
    ["AI-5 تحليل التقييمات", "إيجابي/سلبي + موضوع الشكوى", "معجم عربي ومصري مع معالجة النفي"],
    ["AI-6 قراءة المستندات (OCR)", "يقرأ البطاقة والإيصال ويتحقق أن البطاقة تخص الطالب", "Tesseract + تجهيز صورة بـ OpenCV + مصنّف للأرقام العربية الهندية"],
], caption="مكونات الذكاء الاصطناعي")}

{h2("توقع وقت الانتظار (AI-1)")}
<p><b>الفكرة:</b> القاعدة البسيطة تحسب الانتظار = (عدد من أمامك × متوسط مدة الخدمة ÷ عدد الشبابيك المفتوحة). وهي جيدة لكنها
تتجاهل عوامل مثل ساعة اليوم واليوم في الأسبوع ونوع الخدمة. لذلك دربنا موديل <b>Gradient Boosting</b> يأخذ هذه العوامل
ويتعلم <b>تصحيح</b> القاعدة البسيطة بدل أن يبدأ من الصفر.</p>
<p><b>البيانات:</b> لا نستخدم أي بيانات شخصية؛ فقط عدد من أمامك، والشبابيك المفتوحة، ومتوسط الخدمة، والساعة، واليوم، والخدمة.
ولأن التذاكر الحقيقية تحتاج أسابيع من التشغيل، بنينا <b>محاكاة طابور</b> واقعية (شبابيك متعددة، أوقات ذروة، زحام بداية
الترم) لتوليد 20,794 تذكرة وهمية لتدريب واختبار خط العمل.</p>
{svgfig(bar_mae(), "مقارنة دقة توقع الانتظار على بيانات الاختبار")}
{callout("نتيجة صادقة", "النسخة الأولى من الموديل كانت أسوأ من القاعدة البسيطة (3.52 مقابل 3.14 دقيقة)، فرفضها النظام تلقائيًا. بعد تدريبه على مقياس الخطأ المطلق وإعطائه نتيجة القاعدة كمدخل تحسّن إلى 3.00 دقيقة، أي أفضل بحوالي 5%. والنظام لا يستخدم الموديل إلا إذا تفوّق فعليًا، ويُعاد تدريبه على التذاكر الحقيقية بضغطة زر.", "warn")}

{h2("توقع الازدحام وعدد الشبابيك (AI-2)")}
<p>يحسب النظام متوسط عدد الطلاب الذين يحجزون في كل ساعة من كل يوم خلال آخر 8 أسابيع، ومن متوسط مدة الخدمة يقترح عدد
الشبابيك اللازمة لكل ساعة (بنسبة تشغيل 85% حتى لا يعمل الموظف تحت ضغط كامل)، ويحدد ساعة الذروة، ويستبعد الإجازات.
ويستخدمه الطالب أيضًا ليعرف «أفضل وقت للحضور اليوم».</p>

{h2("المساعد الذكي للطالب (AI-3)")}
<p>يكتب الطالب سؤاله بالعربية أو بالعامية المصرية (مثل «محتاج ايه علشان اطلع اثبات قيد؟»)، فيوحّد النظام الكتابة (الهمزات
والتاء المربوطة والتشكيل)، ثم يبحث في كتالوج الخدمات والأسئلة الشائعة بطريقة <b>TF-IDF على مستوى الحروف</b> التي تتحمل
الأخطاء الإملائية. ويرد بالمستندات المطلوبة والمدة والانتظار الحالي. <b>ولا يخترع إجابة</b>: إن لم يجد تطابقًا كافيًا
يقترح خدمات قريبة ويحيل الطالب للموظف.</p>

{h2("فحص جودة المستندات (AI-4)")}
<p>بمجرد رفع صورة مستند يفحص النظام <b>الدقة</b> و<b>الإضاءة</b> و<b>الوضوح</b> (بقياس تباين مرشح Laplacian؛ الصورة المهزوزة
تباينها منخفض)، فيعرف الطالب فورًا أن صورته غير واضحة ويعيد تصويرها قبل أن يذهب للكلية. ويستخدم الموظف نفس النتائج في
«التدقيق الاستباقي» لأوراق أول 3 طلاب في الطابور. والقرار النهائي دائمًا للموظف.</p>

{h2("قراءة المستندات آليًا — OCR (AI-6)")}
<p><b>الهدف:</b> عندما يرفع الطالب صورة بطاقته أو إيصال السداد، يقرأ النظام المستند ويتحقق منه قبل أن يراه الموظف:
هل هي بطاقة فعلًا؟ هل الرقم القومي فيها هو رقم هذا الطالب؟ ما رقم العملية والمبلغ في الإيصال؟ وهل المبلغ يساوي رسوم الخدمة؟</p>
<p><b>الطريقة (مجانية ومحلية بالكامل):</b></p>
<ol class="goals">
<li><b>تجهيز الصورة بـ OpenCV:</b> اكتشاف حدود الورقة وتصحيح منظور التصوير المائل، وتعديل الميل بأعلى تباين لسطور النص، وتصحيح الإضاءة غير المتساوية، وإزالة التشويش.</li>
<li><b>قراءة النص بـ Tesseract</b> بموديلات tessdata_best للعربية والإنجليزية.</li>
<li><b>الأرقام العربية الهندية (٠١٢٣…)</b> نقطة ضعف معروفة في Tesseract؛ فدرّبنا مصنّفًا خاصًا (SVM) على 17 خطًا عربيًا مجانيًا مع تشويهات تحاكي صور الموبايل، يقسّم سطر الرقم إلى أرقام منفصلة ويصنّف كل رقم.</li>
<li><b>التحقق بالبصمة لا بالرقم:</b> نقارن الرقم المقروء ببصمة الطالب المخزّنة (hash)، ونجرّب البديل الثاني للأرقام غير المؤكدة. والرقم المقروء نفسه لا يُخزّن أبدًا.</li>
<li><b>PDF:</b> لو رقمي نقرأ طبقة النص مباشرة، ولو ممسوح نحوّله لصورة ثم نقرؤه.</li>
</ol>
{table(["مستوى الصورة", "نوع المستند", "مطابقة الرقم القومي", "رقم العملية", "المبلغ", "قبول بطاقة شخص آخر"], [
    ["واضحة", "100%", "100%", "100%", "100%", "0%"],
    ["تشويه خفيف", "100%", "100%", "100%", "100%", "0%"],
    ["صورة موبايل عادية", "100%", "100%", "100%", "100%", "0%"],
    ["سيئة جدًا (ميل 8° ودقة منخفضة)", "83%", "33%", "33%", "67%", "0%"],
], "small", "دقة القراءة الآلية على 48 مستندًا تجريبيًا (Tesseract وحده قبل التحسين: 50% للرقم القومي في الصور الواضحة و17% في صور الموبايل)")}
{callout("حدود صادقة", "المستندات في الاختبار تجريبية صممناها ببيانات وهمية ثم شوّهناها لتحاكي صور الموبايل، والمصنّف لم يرَ خطها أثناء التدريب. الدقة على صور حقيقية تحتاج قياسًا بعد التشغيل. والنتيجة مساعدة للموظف: «غير مطابق» أو «غير مقروء» يظهر له في التدقيق الاستباقي ولا يرفض المستند تلقائيًا، وقرار الموظف هو الأعلى.", "warn")}

{h2("تحليل تقييمات الطلاب (AI-5)")}
<p>يصنّف تعليقات التقييم والشكاوى إلى إيجابي/سلبي/محايد باستخدام معجم عربي ومصري، مع معالجة النفي («مش كويس» سلبي،
و«مش وحش» إيجابي)، ويستخرج موضوع التعليق (الانتظار، الموظف، التطبيق، المستندات)، فتعرف الإدارة أكثر ما يشتكي منه الطلاب.</p>
</section>
<section class="flow">
{h2("أهم الأكواد")}
<p>نعرض فيما يلي أهم أجزاء الكود كما هي في المشروع (مقتطعة آليًا من ملفات المشروع الفعلية):</p>
{code("backend/src/Scq.Api/Services/QueueService.cs", "Book", "حجز تذكرة (فوري أو بموعد مسبق)",
      "تتحقق الدالة من إتاحة الخدمة وشروطها، وأن الطالب لا يملك تذكرة نشطة، وأن القسم مفتوح أو أن الفترة متاحة، ثم تولّد رقم التذكرة اليومي (A-001) ورمز QR، وتحسب الانتظار المتوقع، وتربط التذكرة بمستندات الطالب المرفوعة مسبقًا، وترسل الإشعار.")}
{code("backend/src/Scq.Api/Services/QueueService.cs", "CallNext", "استدعاء الطالب التالي",
      "قبل الاستدعاء تنهي مهلات الحضور المنتهية، ثم تختار أول طالب مسموح لهذا الشباك باستدعائه (الأولوية ثم الأسبقية، مع احترام اختيار الطالب لشباك معين وموعده المسبق).")}
{code("backend/src/Scq.Api/Services/QueueService.cs", "Absent", "التعامل مع الطالب الغائب",
      "أول غياب: يعود الطالب لآخر الطابور مع إشعار «هذه آخر فرصة». الغياب الثاني: تُلغى التذكرة لعدم الحضور.")}
{code("backend/src/Scq.Api/Services/QueueService.cs", "Slots", "فترات الحجز المسبق",
      "تقسّم مواعيد العمل إلى فترات (30 دقيقة)، وتخصص نصف طاقة الشبابيك فقط للمواعيد المسبقة والنصف الآخر للحضور الفوري، وتقترح أقل فترة ازدحامًا.")}
{code("ai/scq_ai/wait_model.py", "train", "تدريب موديل توقع الانتظار",
      "تقسيم زمني للبيانات (ندرّب على الماضي ونختبر على الأحدث)، ثم مقارنة الموديل بالقاعدة البسيطة، ولا يُحفظ الموديل إلا إذا كان أفضل.")}
{code("ai/scq_ai/assistant.py", "answer", "المساعد الذكي",
      "يبني فهرس بحث من الخدمات والأسئلة الشائعة، ويحسب التشابه مع سؤال الطالب، ويرد فقط عند ثقة كافية.")}
{code("ai/scq_ai/doc_quality.py", "check_image", "فحص جودة صورة المستند",
      "يقيس الأبعاد ومتوسط الإضاءة وتباين مرشح Laplacian لاكتشاف الصور المهزوزة.")}
{code("ai/scq_ai/ocr.py", "verify_nid", "التحقق من أن البطاقة تخص الطالب (OCR)",
      "يبحث عن الرقم القومي في النص المقروء، ثم يقرأ سطور الأرقام بالمصنّف المخصص، ويقارن كل احتمال ببصمة الطالب (hash) مع تجربة البديل الثاني للأرقام غير المؤكدة؛ ويرجع مطابق/غير مطابق/غير مقروء دون تخزين الرقم.")}
{code("backend/src/Scq.Api/Services/Importer.cs", "ImportStudents", "استيراد كشوف الطلاب",
      "يقرأ كشف Excel من شؤون الطلاب، ويتخطى الأرقام القومية غير الصالحة، ويخزّن بصمة الرقم القومي فقط مع تاريخ الميلاد والمحافظة.")}
</section>
<section class="flow">
{h2("الاختبار وضمان الجودة")}
<p>كتبنا <b>74 اختبارًا تلقائيًا</b> تنجح جميعها: <b>56</b> للخادم بلغة C# (xUnit، بأمر <span dir="ltr">dotnet test</span>)،
و<b>18</b> للذكاء الاصطناعي بلغة Python (pytest):</p>
{table(["مجموعة الاختبارات", "العدد", "ماذا تختبر"], [
    ["المصادقة والصلاحيات", "7", "التسجيل، الدخول، القفل، الخروج، استعادة كلمة المرور، منع الطالب من لوحة الإدارة"],
    ["الطابور", "12", "الترقيم، تذكرة واحدة نشطة، المواعيد والإجازات، الاستدعاء، الأولوية، الغياب، التحويل، الكشك، WebSocket"],
    ["الإدارة والطلبات والتقارير", "7", "الكتالوج، استيراد الكشوف، تعطيل الحسابات، المستندات ومراجعتها، المؤشرات وExcel، عمل النظام بدون خدمة AI"],
    ["مطابقة الشاشات", "20", "اختبار لكل شاشة من التصميم، وكل سطر فيه يختبر ميزة ظاهرة في الشاشة"],
    ["دليل مستندات الخدمات", "3", "كتالوج الـ 36 خدمة، البيانات داخل الطلب، المستندات المشروطة والاعتمادات"],
    ["تكامل C# مع Python", "7", "المساعد، المشاعر، توقع الزحام، جودة الصورة، قراءة البطاقة والإيصال (OCR) عبر الخدمة الحقيقية"],
    ["الذكاء الاصطناعي (Python)", "18", "تفوّق الموديل، المساعد، المشاعر، الزحام، OCR على مستندات مصوّرة بالموبايل، خدمة HTTP"],
], caption="الاختبارات التلقائية")}
{cards([
    ("تجربة على بيانات حقيقية", "استوردنا كشوف الفرق الأربع من شؤون الطلاب: 1242 طالبًا (514 / 332 / 231 / 165)، واكتشف النظام سجلًا واحدًا برقم قومي غير صالح وتخطّاه."),
    ("تجربة على سيرفر فعلي", "شغّلنا الخادم وجربنا الرحلة كاملة بطالب حقيقي: تسجيل، حجز، استدعاء، خدمة بمسح QR، تقييم، وتقرير PDF."),
])}
</section>"""
    return s


def ch5():
    s = chapter(5, "الأعمال المشابهة والخاتمة", "مقارنة بالأنظمة العالمية والمصرية، والملخص، والتوصيات",
                ["مراجعة الأعمال المشابهة", "جدول المقارنة", "ملخص المشروع", "التحديات", "الخاتمة والتوصيات", "المراجع"], ICON["book"])
    rel = [
        ("Qless (أمريكا)", "منصة طوابير افتراضية ومواعيد مخصصة للجامعات (القبول، المساعدات المالية، التسجيل)، مستخدمة في جامعات مثل أوتاوا وهيوستن.",
         "تجمع الحضور والمواعيد، وتنبيهات للطالب.", "مدفوعة، بالإنجليزية، وغير مصممة لإجراءات شؤون الطلاب المصرية ولا تتحقق من كشوف الكلية."),
        ("Wavetec (جامعة ولفرهامبتون)", "طابور افتراضي عبر رمز QR وواتساب مع أكشاك لطباعة التذاكر وتحليلات لحظية.",
         "مهلة دقيقتين للحضور وإلا يعود الطالب لآخر الطابور، وكشك لمن لا يملك هاتفًا.", "تكلفة عالية، وتعتمد على واتساب المدفوع، ولا تدعم المستندات المسبقة."),
        ("Qtrac (جامعة نيو ساوث ويلز)", "نظام طوابير ومواعيد مخصص لمكاتب دعم الطلاب والبطاقات.", "مواعيد وطابور معًا.", "حل تجاري مخصص لجامعة واحدة."),
        ("NextMe و Qminder", "قوائم انتظار للخدمات الطلابية والعيادات، وتسجيل حضور بـ QR.", "سهلة وتعتمد على الموبايل.", "مدفوعة وعامة، بلا شروط أو مستندات أو كشوف."),
        ("Qmatic (عبر Meditec في مصر)", "نظام طوابير عالمي يُستخدم في البنوك والمستشفيات والجهات الحكومية.", "متين ومنتشر، وأدوار للموظفين والشبابيك.", "مكلف وموجّه للبنوك والمستشفيات، لا لإجراءات الجامعة."),
        ("جامعة المنصورة — حجز تذاكر العيادات", "حجز إلكتروني لتذاكر العيادات الخارجية بمستشفيات الجامعة.", "تجربة حجز رقمي داخل الجامعة نفسها.", "خاص بالخدمات الطبية، لا بشؤون الطلاب."),
        ("بوابات الطلاب المصرية (المنصورة، العاصمة، حلوان، أسوان)", "بوابات إلكترونية للنتائج والمصروفات والسكن وتسجيل المقررات.", "تقلل بعض الإجراءات الورقية.", "لا تنظّم الحضور الفعلي للشبابيك ولا تحتوي على طابور."),
        ("جامعة بنها الأهلية / جامعة طنطا", "حجز موعد لخدمة طلابية وطباعة تذكرة (بنها)، وحجز وجبات المدن الجامعية (طنطا).", "الأقرب لفكرتنا من حيث الحجز المسبق.", "بلا طابور لحظي أو متابعة أو مستندات مسبقة أو ذكاء اصطناعي."),
    ]
    relhtml = "".join(f'<div class="rel"><div class="rel-t">{t}</div><p><b>الوصف:</b> {d}</p><p><b>المميزات:</b> {p}</p>'
                      f'<p><b>القصور مقارنة بمشروعنا:</b> {c}</p></div>' for t, d, p, c in rel)
    Y, N, P = '<span class="y">✓</span>', '<span class="n">✗</span>', '<span class="p">جزئي</span>'
    cmp_rows = [
        ["حجز الدور عن بُعد", Y, Y, P, N, Y],
        ["متابعة لحظية وتنبيه بالدور", Y, Y, N, N, Y],
        ["حجز بموعد مسبق", Y, P, Y, N, Y],
        ["مستندات وشروط مسبقة", N, N, N, P, Y],
        ["تحقق من كشف الكلية الرسمي", N, N, N, Y, Y],
        ["كشك لمن لا يملك هاتفًا", P, Y, N, N, Y],
        ["تقارير وأداء الموظفين", Y, Y, N, N, Y],
        ["ذكاء اصطناعي", P, P, N, N, Y],
        ["واجهة عربية كاملة", N, N, Y, Y, Y],
        ["مجاني بالكامل", N, N, Y, Y, Y],
    ]
    s += f"""<section class="flow">
{h2("مراجعة الأعمال المشابهة")}
<p>قمنا بدراسة عدد من الأنظمة العالمية والمصرية في مجال إدارة الطوابير والخدمات الطلابية، لتحديد نقاط القوة والقصور
وتحديد ما يضيفه مشروعنا:</p>
{relhtml}
{h2("جدول المقارنة")}
{table(["الميزة", "Qless / Qtrac", "Wavetec / Qmatic", "حجز المنصورة / بنها", "البوابات المصرية", "مشروعنا"], cmp_rows, "cmp", "مقارنة مشروعنا بالأنظمة المشابهة")}
{callout("الخلاصة", "لم نجد نظامًا مصريًا لإدارة طوابير شؤون الطلاب، والحلول العالمية مدفوعة وغير مخصصة للإجراءات العربية. مشروعنا يجمع الطابور والمواعيد والمستندات والتحقق من كشوف الكلية والذكاء الاصطناعي في منصة عربية مجانية.", "lime")}

{h2("ملخص المشروع")}
<div class="stats">
<div><b>100+</b><span>نقطة اتصال API</span></div><div><b>21</b><span>جدولًا في قاعدة البيانات</span></div>
<div><b>6</b><span>مكونات ذكاء اصطناعي</span></div><div><b>56</b><span>اختبارًا تلقائيًا ناجحًا</span></div>
<div><b>20</b><span>اختبار مطابقة للشاشات</span></div><div><b>1242</b><span>طالبًا في تجربة الاستيراد</span></div>
</div>
<p>قدّمنا منظومة متكاملة تنقل طابور شؤون الطلاب إلى هاتف الطالب: يختار خدمته، ويعرف شروطها ومستنداتها ويرفعها مسبقًا، ويحجز
فورًا أو بموعد، ويتابع دوره لحظيًا. ويعمل الموظف من لوحة منظمة، وتتابع الإدارة الأداء بالأرقام. وكل ذلك بتقنيات مجانية،
مع حماية كاملة لبيانات الطلاب، وذكاء اصطناعي عملي يُقاس أثره ولا يُستخدم إلا إذا أثبت فائدته.</p>

{h2("التحديات التي واجهتنا")}
{table(["التحدي", "كيف تعاملنا معه"], [
    ["عدم توفر تذاكر حقيقية لتدريب الموديل", "بنينا محاكاة طابور واقعية، ووضعنا شرطًا ألا يُستخدم الموديل إلا إذا تفوّق على القاعدة البسيطة."],
    ["حساسية الرقم القومي", "تخزين بصمة مشفّرة فقط، واستخراج تاريخ الميلاد والمحافظة وقت الاستيراد."],
    ["الحجز المتزامن لنفس الطالب", "قيد فريد جزئي في قاعدة البيانات يمنع أكثر من تذكرة نشطة."],
    ["أسماء الفرق ضاعت عند رفع الكشوف", "استنتجنا الفرقة من سنة الميلاد في الرقم القومي ثم أكدناها مع شؤون الطلاب."],
    ["الخدمات المدفوعة (SMS وبوابات الدفع)", "استبدلناها بإشعارات التطبيق والبريد وتسجيل السداد من الموظف."],
    ["الكتابة العربية في التقارير", "استخدمنا مكتبة تشكيل الحروف (HarfBuzz) لتوليد PDF عربي صحيح."],
    ["Tesseract يخطئ في الأرقام العربية الهندية", "درّبنا مصنّفًا خاصًا للأرقام على 17 خطًا، ورفع مطابقة الرقم القومي في صور الموبايل من 17% إلى 100% (على بيانات تجريبية)."],
], caption="التحديات والحلول")}

{h2("الخاتمة والتوصيات")}
<p>بحمد الله وتوفيقه تم إنجاز هذا المشروع الذي نرجو أن يكون خطوة عملية في التحول الرقمي داخل كليتنا، وأن يوفّر على الطلاب
والموظفين وقتًا وجهدًا كانا يضيعان في الطوابير.</p>
<h3>العمل المستقبلي</h3>
<ul class="ticks">
<li>تشغيل تجريبي في إدارة شؤون الطلاب، ثم إعادة تدريب موديل توقع الانتظار على التذاكر الحقيقية.</li>
<li>تطبيق موبايل بإشعارات فورية (Push Notifications).</li>
<li>ربط بوابة دفع إلكتروني (فوري / ميزة) وخدمة رسائل SMS عند توفر الميزانية.</li>
<li>رفع المستندات من الموبايل بمسح رمز QR من شاشة الكمبيوتر.</li>
<li>التوسع لباقي كليات الجامعة بنفس المنظومة، مع لوحة مركزية للجامعة.</li>
<li>مساعد ذكي متقدم بنموذج لغوي يعمل محليًا مع الحفاظ على عدم اختراع الإجابات.</li>
</ul>

{h2("المراجع")}
<ol class="refs" dir="ltr">
<li>ASP.NET Core 8 Documentation — https://learn.microsoft.com/aspnet/core</li>
<li>Entity Framework Core Documentation — https://learn.microsoft.com/ef/core</li>
<li>FastAPI Documentation — https://fastapi.tiangolo.com</li>
<li>PostgreSQL 16 Documentation — https://www.postgresql.org/docs/16/</li>
<li>scikit-learn User Guide: Gradient Boosting & TF-IDF — https://scikit-learn.org/stable/user_guide.html</li>
<li>Pillow (PIL) Documentation — https://pillow.readthedocs.io</li>
<li>QuestPDF Documentation — https://www.questpdf.com</li>
<li>RFC 7519: JSON Web Token (JWT) — https://www.rfc-editor.org/rfc/rfc7519</li>
<li>Qless — Queue Management for Higher Education — https://qless.com/industry/higher-education</li>
<li>Wavetec — University of Wolverhampton Case Study — https://www.wavetec.com/?p=82752</li>
<li>Qtrac — Education Queue Management — https://qtrac.com/education/</li>
<li>University of Ottawa — Line virtually anywhere with QLess — https://www.uottawa.ca/about-us/news-all/line-virtually-anywhere-qless</li>
<li>University of Houston — QLess for Coog Services — https://www.uh.edu/af/news/press-releases/releases-articles/2020-press-releases/qless-coog-services.php</li>
<li>Qminder — Student Enrollment Queuing — https://www.qminder.com/student-enrollment-queuing/</li>
<li>Qmatic Partner Directory — Meditec (Egypt) — https://www.qmatic.com/partner-directory/meditec</li>
<li>Mansoura University — Electronic Booking of Clinic Tickets — https://ophc.mans.edu.eg</li>
<li>Al-Dostor — Capital University electronic student-affairs system — https://www.dostor.org/5424639</li>
<li>Al-Dostor — Helwan University automated services — https://www.dostor.org/5285198</li>
<li>Al-Ahram Gate — Tanta University meal booking system — https://gate.ahram.org.eg/News/5661679.aspx</li>
<li>Ain Shams University — Staff Portal User Manual — https://www.asu.edu.eg/employees/en/userManual</li>
</ol>
</section>
<section class="full backcover"><div class="cv-shape s1"></div><div class="cv-shape s2"></div>
<div class="bc-in"><div class="cv-logo big">{LOGO}</div><div class="bc-t">{C.TITLE_AR_2}</div>
<div class="bc-s">دورك في الكلية، بقى أذكى وأسهل.</div><div class="bc-f">{C.COLLEGE} — {C.UNIVERSITY} • {C.YEAR}</div></div></section>"""
    return s


SCREENS_UNUSED = (SCREENS_STUDENT, SCREENS_STAFF)  # محفوظة لو احتاجتها مسؤولة الواجهات

CSS = (ROOT / "book.css").read_text(encoding="utf-8")


def assemble(pages=None):
    TOC.clear(); FIGS.clear()
    for k in _n:
        _n[k] = 0
    f = front()
    body = ch1() + ch2() + ch3() + ch4() + ch5()
    toc = toc_pages(pages)
    pyg = FMT.get_style_defs(".listing pre")
    return f"""<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>{C.TITLE_AR}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@500;700;800;900&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Amiri:wght@400;700&family=Reem+Kufi:wght@600;700&family=JetBrains+Mono:wght@400;600&display=block" rel="stylesheet">
<style>{CSS}\n{pyg}</style></head><body>{f}{toc}{body}</body></html>"""


def render(html_path, pdf_path):
    js = f"""const {{chromium}}=require('playwright');(async()=>{{const b=await chromium.launch();const p=await b.newPage();
await p.goto('file://{html_path}',{{waitUntil:'networkidle'}});await p.evaluate(()=>document.fonts.ready);
await p.pdf({{path:'{pdf_path}',preferCSSPageSize:true,printBackground:true}});await b.close();}})();"""
    subprocess.run(["node", "-e", js], check=True, cwd="/tmp")


def page_map(pdf):
    n = int(re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", pdf], capture_output=True, text=True).stdout).group(1))
    m = {}
    for i in range(1, n + 1):
        t = subprocess.run(["pdftotext", "-f", str(i), "-l", str(i), pdf, "-"], capture_output=True, text=True).stdout
        for k in re.findall(r"ZZ([a-z0-9]+)ZZ", t):
            m.setdefault(k, i)
    return m, n


if __name__ == "__main__":
    out_html, out_pdf = ROOT / "book.html", ROOT / "book.pdf"
    out_html.write_text(assemble(), encoding="utf-8")
    render(out_html, out_pdf)
    pages, n = page_map(str(out_pdf))
    out_html.write_text(assemble(pages), encoding="utf-8")
    render(out_html, out_pdf)
    pages2, n = page_map(str(out_pdf))
    missing = [i for _, i, _ in TOC if i not in pages2]
    print(f"pages={n} toc_entries={len(TOC)} figures={len(FIGS)} stable={pages == pages2} missing={missing}")
