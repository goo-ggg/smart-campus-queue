"""مشترك لحزمة C#: تحويل مراجع Python القديمة لملفات/دوال C#، واستخراج دالة C# بأرقام سطورها."""
import ast
import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]   # جذر المشروع
API = "backend/src/Scq.Api/"

# ملف Python القديم ← ملف C# (أو ملف Python في ai/)
FILE = {
    "app/main.py": API + "Program.cs", "app/db.py": API + "Data/AppDbContext.cs", "app/config.py": API + "Common/ScqOptions.cs",
    "app/models.py": API + "Data/Entities.cs", "app/nid.py": API + "Common/Nid.cs", "app/realtime.py": API + "Services/Realtime.cs",
    "app/security.py": API + "Security/SecurityService.cs", "app/schemas.py": API + "Dtos/Dtos.cs",
    "app/timeutil.py": API + "Common/Clock.cs", "app/errors.py": API + "Common/AppError.cs", "app/deps.py": API + "Program.cs",
    "app/ratelimit.py": API + "Program.cs", "app/audit.py": API + "Services/Audit.cs",
    "app/routers/auth.py": API + "Controllers/AuthController.cs", "app/routers/admin.py": API + "Controllers/AdminController.cs",
    "app/routers/catalog.py": API + "Controllers/CatalogController.cs", "app/routers/common.py": API + "Controllers/Views.cs",
    "app/routers/counters.py": API + "Controllers/CountersController.cs", "app/routers/display.py": API + "Controllers/DisplayController.cs",
    "app/routers/portal.py": API + "Controllers/PortalController.cs", "app/routers/requests.py": API + "Controllers/RequestsController.cs",
    "app/routers/tickets.py": API + "Controllers/TicketsController.cs", "app/routers/misc.py": API + "Controllers/MiscController.cs",
    "app/services/importer.py": API + "Services/Importer.cs", "app/services/notify.py": API + "Services/Notifier.cs",
    "app/services/queue.py": API + "Services/QueueService.cs", "app/services/stats.py": API + "Services/StatsService.cs",
    "scripts/seed_catalog.py": API + "Cli/Commands.cs",
    "tests/test_screens.py": "backend/tests/Scq.Tests/ScreensTests.cs", "tests/test_queue.py": "backend/tests/Scq.Tests/QueueTests.cs",
    "tests/conftest.py": "backend/tests/Scq.Tests/TestEnv.cs",
}
# (ملف قديم، دالة قديمة) ← (ملف جديد، دالة/كلاس جديد) لو اتغير الاسم أو المكان
FUNC = {
    ("app/main.py", "app"): (API + "Program.cs", None), ("app/main.py", "_sweep_once"): (API + "Services/Sweeper.cs", "SweepOnce"),
    ("app/models.py", "hash_nid"): (API + "Security/SecurityService.cs", "HashNid"),
    ("app/schemas.py", "StudentRegister"): (API + "Dtos/Dtos.cs", "StudentRegisterIn"),
    ("app/schemas.py", "_Passwords"): (API + "Dtos/Dtos.cs", "PasswordsIn"),
    ("app/routers/catalog.py", "_service"): (None, "ServiceView"), ("app/routers/catalog.py", "service_days"): (None, "Days"),
    ("app/routers/common.py", "ticket_out"): (None, "Ticket"), ("app/routers/counters.py", "counter_queue"): (None, "Queue"),
    ("app/routers/portal.py", "profile"): (None, "Profile"), ("app/routers/requests.py", "review_document"): (None, "Review"),
    ("app/routers/requests.py", "list_requests"): (None, "List"), ("app/routers/tickets.py", "qr_png"): (None, "Qr"),
    ("app/routers/tickets.py", "kiosk_book"): (None, "Kiosk"), ("app/routers/admin.py", "set_user_active"): (None, "SetActive"),
    ("app/routers/admin.py", "_apply_counter"): (None, "CreateCounter"),
    ("app/services/queue.py", "eligibility"): (None, "CheckEligibility"), ("app/services/queue.py", "estimate"): (None, "EstimateWait"),
    ("app/services/queue.py", "_call"): (None, "Call"), ("app/services/notify.py", "dispatch"): (None, "Dispatcher"),
    ("app/services/stats.py", "today_dashboard"): (None, "Today"), ("app/routers/misc.py", "export"): (None, "Export"),
    ("scripts/seed_catalog.py", None): (API + "Cli/Commands.cs", "SeedCatalog"),
    ("tests/test_queue.py", "test_absent_requeue_then_no_show"): (None, "Absent_requeues_to_end_once"),
    ("tests/test_queue.py", "test_websocket_display_receives_call"): (None, "Websocket_display_receives_call"),
}


def pascal(n):
    return "".join(w[:1].upper() + w[1:] for w in n.strip("_").split("_"))


def convert(f, name):
    """مرجع Python قديم ← (مسار في المستودع، اسم الدالة)."""
    if f.startswith("app/ai/"):
        return "ai/scq_ai/" + f[7:], name
    if f == "tests/test_screens.py" and name:
        n = re.match(r"test_s(\d\d)", name).group(1)
        src = (REPO / FILE[f]).read_text(encoding="utf-8")
        return FILE[f], re.search(r"Task (S" + n + r"_\w+)\(", src).group(1)
    if (f, name) in FUNC:
        nf, nn = FUNC[(f, name)]
        return nf or FILE[f], nn
    return FILE[f], (pascal(name) if name else None)


def short(p):
    return p.replace(API, "")


def label(s):
    """'app/routers/auth.py → login' ← 'Controllers/AuthController.cs → Login'"""
    if s.strip() in ("—", ""):
        return s
    f, _, n = (x.strip() for x in s.partition("→"))
    if f not in FILE and not f.startswith("app/ai/"):
        return s
    nf, nn = convert(f, n or None)
    return short(nf) + (f" → {nn}" if nn else "")


TEXT = [  # استبدالات في النصوص الشرحية
    ("main.py", "Program.cs"), ("db.py", "AppDbContext.cs"), ("config.py", "ScqOptions.cs"), ("models.py", "Entities.cs"),
    ("security.py", "SecurityService.cs"), ("schemas.py", "Dtos.cs"), ("importer.py", "Importer.cs"), ("queue.py", "QueueService.cs"),
    ("stats.py", "StatsService.cs"), ("notify.py", "Notifier.cs"), ("realtime.py", "Realtime.cs"), ("nid.py", "Nid.cs"),
    ("auth.py", "AuthController.cs"), ("admin.py", "AdminController.cs"), ("catalog.py", "CatalogController.cs"),
    ("common.py", "Views.cs"), ("counters.py", "CountersController.cs"), ("display.py", "DisplayController.cs"),
    ("portal.py", "PortalController.cs"), ("requests.py", "RequestsController.cs"), ("tickets.py", "TicketsController.cs"),
    ("misc.py", "MiscController.cs"), ("ai_bridge.py", "AiClient.cs"), ("fpdf2", "QuestPDF"), ("openpyxl", "ClosedXML"),
    ("FastAPI", "ASP.NET Core"), ("SQLAlchemy", "EF Core"), ("routers", "Controllers"), ("router", "Controller"),
    ("with_for_update", "UPDATE … RETURNING"), ("savepoint", "INSERT احتياطي"), ("pytest", "xUnit"),
]


def text(s):
    for a, b in TEXT:
        s = s.replace(a, b)
    return s


# ------------------------------------------------------------ استخراج كود
_KW = {"return", "await", "throw", "var", "if", "else", "new", "yield", "using", "foreach", "for", "while", "case", "switch", "catch"}


def _decl(line, name):
    m = re.match(r"^\s*(.*?)\b" + re.escape(name) + r"\s*[\(<]", line)
    if m:
        pre = m.group(1)
        mod = re.search(r"\b(public|private|protected|internal|static|override)\b", pre)
        if "=" not in pre and "." not in pre and pre.strip() and pre.split()[0] not in _KW and (mod or not line.rstrip().endswith(");")):
            return True
    return bool(re.match(r"^\s*(?:\[.*\]\s*)?(?:public |internal |private |protected )?(?:abstract |sealed |static |partial )*"
                         r"(?:class|record|interface)\s+" + re.escape(name) + r"\b", line))


def cs_extract(src, name):
    lines = src.splitlines()
    i = next(k for k, l in enumerate(lines) if _decl(l, name))
    s = i
    while s > 0 and lines[s - 1].strip().startswith(("[", "///")):
        s -= 1
    depth = paren = 0
    opened = arrow = False
    for k in range(i, len(lines)):
        l = lines[k]
        l = re.sub(r'"(?:\\.|[^"\\])*"', '""', l.split("//")[0] if "//" in l and '"' not in l else l)
        for j, ch in enumerate(l):
            if ch == "=" and l[j:j + 2] == "=>" and depth == 0 and paren == 0 and not opened:
                arrow = True
            elif ch == "(":
                paren += 1
            elif ch == ")":
                paren -= 1
            elif ch == "{":
                depth += 1
                opened = opened or not arrow
            elif ch == "}":
                depth -= 1
                if depth == 0 and opened and not arrow:
                    return s + 1, k + 1
            elif ch == ";" and depth == 0 and paren == 0 and (arrow or not opened):
                return s + 1, k + 1
    raise KeyError(name)


def extract(rel, name):
    """(النص، أول سطر، آخر سطر) لملف C# أو Python أو أي ملف كامل."""
    src = (REPO / rel).read_text(encoding="utf-8")
    if name is None:
        return src.rstrip("\n"), 1, len(src.splitlines())
    if rel.endswith(".py"):
        for n in ast.walk(ast.parse(src)):
            if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and n.name == name:
                a = n.decorator_list[0].lineno if n.decorator_list else n.lineno
                return "\n".join(src.splitlines()[a - 1:n.end_lineno]), a, n.end_lineno
        raise KeyError(f"{rel}:{name}")
    a, b = cs_extract(src, name)
    return "\n".join(src.splitlines()[a - 1:b]), a, b
