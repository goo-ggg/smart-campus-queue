using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Scq.Api.Data;
using System.Security.Cryptography;

namespace Scq.Api.Services;

/// <summary>قلب النظام: الحجز (فوري أو بموعد)، الترتيب، الاستدعاء، مهلة الحضور، التحويل، المتابعة الحية.</summary>
public class QueueService(AppDbContext db, Notifier notify, IAiClient ai, IOptions<ScqOptions> opt)
{
    readonly ScqOptions o = opt.Value;
    const int EarlyCallMinutes = 10;   // صاحب الموعد يدخل الطابور قبل موعده بـ 10 دقائق
    static readonly (TimeOnly, TimeOnly)[] DefaultHours = { (new TimeOnly(9, 0), new TimeOnly(14, 0)) };
    static readonly string[] NotEnrolled = { "منقطع", "مفصول", "محول منها", "مستنفد", "موقوف" };

    public static DateOnly Today => Clock.Today;

    public void LogEvent(Ticket t, string action, User? actor = null, string? note = null) =>
        db.TicketEvents.Add(new TicketEvent { TicketId = t.Id, Action = action, ActorId = actor?.Id, Note = note });

    // ------------------------------------------------------------------ المواعيد
    public static IEnumerable<(TimeOnly opens, TimeOnly closes)> HoursFor(Department d, int weekday) =>
        d.Hours.Count == 0 ? DefaultHours : d.Hours.Where(h => h.Weekday == weekday).Select(h => (h.Opens, h.Closes));

    /// <summary>القسم مفتوح الآن؟ (لا مواعيد مسجّلة = مفتوح دائمًا للتجربة)</summary>
    public bool DepartmentOpen(Department d, DateTime? localNow = null)
    {
        var now = localNow ?? Clock.LocalNow;
        var day = DateOnly.FromDateTime(now);
        if (db.Holidays.Any(h => h.Day == day)) return false;
        if (d.Hours.Count == 0) return true;
        var t = TimeOnly.FromDateTime(now);
        return HoursFor(d, Clock.Weekday(day)).Any(h => h.opens <= t && t < h.closes);
    }

    /// <summary>صلاحية التذكرة: حتى نهاية مواعيد القسم في يومها.</summary>
    public static TimeOnly ClosingTime(Department d, DateOnly day) =>
        d.Hours.Count == 0 ? new TimeOnly(23, 59) : HoursFor(d, Clock.Weekday(day)).Select(h => h.closes).DefaultIfEmpty(new TimeOnly(23, 59)).Max();

    // ------------------------------------------------------------------ الشروط
    public record EligibilityItem(string Label, string Status);
    public record Eligibility(bool Eligible, List<EligibilityItem> Conditions);

    public static Eligibility CheckEligibility(Student st, Service s)
    {
        var items = new List<EligibilityItem>();
        var ok = true;
        foreach (var c in s.Conditions ?? new())
        {
            bool passed;
            if (c.Type == "enrolled") passed = !NotEnrolled.Any(w => (st.EnrollmentStatus ?? "").Contains(w));
            else if (c.Type == "years") passed = (c.Years ?? new()).Contains(st.AcademicYear);
            else { items.Add(new(c.Label, "manual")); continue; }   // يتحقق منه الموظف
            items.Add(new(c.Label, passed ? "verified" : "failed"));
            ok &= passed;
        }
        return new(ok, items);
    }

    public static void RequireEligible(Student st, Service s)
    {
        var e = CheckEligibility(st, s);
        if (!e.Eligible)
            throw new AppError(409, "لا تنطبق عليك شروط الخدمة: " + string.Join("، ", e.Conditions.Where(i => i.Status == "failed").Select(i => i.Label)));
    }

    // ------------------------------------------------------------------ الطابور
    public List<Ticket> QueueFor(IEnumerable<int> serviceIds, DateOnly? day = null)
    {
        var ids = serviceIds.ToList();
        var d = day ?? Today;
        if (ids.Count == 0) return new();
        return db.Tickets.Where(t => t.Day == d && t.Status == TicketStatus.Waiting && ids.Contains(t.ServiceId))
            .OrderByDescending(t => t.Priority).ThenBy(t => t.QueueKey).ThenBy(t => t.Id).ToList();
    }

    /// <summary>من يمكن لهذا الشباك استدعاؤه الآن: خدماته، ومن لم يختر شباكًا آخر، وأصحاب المواعيد عند اقترابها.</summary>
    public List<Ticket> CallableFor(Counter c)
    {
        var limit = Clock.UtcNow.AddMinutes(EarlyCallMinutes);
        return QueueFor(c.Services.Select(s => s.Id))
            .Where(t => (t.PreferredCounterId == null || t.PreferredCounterId == c.Id) && (t.ScheduledFor == null || t.ScheduledFor <= limit)).ToList();
    }

    public int Position(Ticket t)
    {
        if (t.Status != TicketStatus.Waiting) return 0;
        var q = QueueFor(new[] { t.ServiceId }, t.Day);
        var i = q.FindIndex(x => x.Id == t.Id);
        return i < 0 ? q.Count : i;
    }

    public int OpenCounters(int serviceId) =>
        db.Counters.Count(c => c.IsOpen && !c.IsPaused && c.Services.Any(s => s.Id == serviceId));

    public record Estimate(int Ahead, int OpenCounters, double Minutes, int[] Range, string Method);

    /// <summary>القاعدة: من أمامك × متوسط المدة ÷ الشبابيك. ولو خدمة الـ AI عندها موديل معتمد نستخدم توقعه.</summary>
    public async Task<Estimate> EstimateWait(Service s, int ahead, bool singleCounter = false)
    {
        var oc = singleCounter ? 1 : OpenCounters(s.Id);
        var rule = ahead * s.AvgMinutes / (double)Math.Max(1, oc);
        var ml = singleCounter ? null : await ai.PredictWait(s.Id, s.AvgMinutes, ahead, oc, Clock.LocalNow);
        var m = Math.Round(ml ?? rule, 1);
        return new(ahead, oc, m, new[] { (int)Math.Floor(m * 0.8), (int)Math.Ceiling(m * 1.2) }, ml.HasValue ? "ml" : "rule");
    }

    public record CounterInfo(int Id, string Name, string Status, string? Operator, int Waiting, int AvgWaitMinutes, bool Recommended);

    /// <summary>الشبابيك المتاحة للخدمة + التوجيه الذكي لأسرع شباك.</summary>
    public List<CounterInfo> CountersForService(Service s)
    {
        var shared = QueueFor(new[] { s.Id }).Count(t => t.PreferredCounterId == null);
        var cs = db.Counters.Where(c => c.Services.Any(x => x.Id == s.Id)).OrderBy(c => c.Id).ToList();
        var active = cs.Where(c => c.IsOpen && !c.IsPaused).ToList();
        var rows = cs.Select(c =>
        {
            var mine = db.Tickets.Count(t => t.Day == Today && t.Status == TicketStatus.Waiting && t.PreferredCounterId == c.Id);
            var status = !c.IsOpen ? "closed" : c.IsPaused ? "paused" : CurrentOf(c) != null ? "busy" : "available";
            var waiting = mine + (active.Contains(c) && active.Count > 0 ? shared / (double)active.Count : 0);
            return new CounterInfo(c.Id, c.Name, status, c.Operator?.FullName, (int)Math.Round(waiting),
                (int)Math.Round(waiting * s.AvgMinutes), false);
        }).ToList();
        var usable = rows.Where(r => r.Status is "available" or "busy").ToList();
        if (usable.Count == 0) return rows;
        var best = usable.OrderBy(r => r.AvgWaitMinutes).ThenBy(r => r.Status != "available").First();
        return rows.Select(r => r == best ? r with { Recommended = true } : r).ToList();
    }

    public record Slot(string Start, string End, int Capacity, int Booked, bool Available, bool Recommended);

    /// <summary>فترات الحجز المسبق (نصف الطاقة فقط للمواعيد، والباقي للحضور الفوري).</summary>
    public List<Slot> Slots(Service s, DateOnly day)
    {
        var d = s.Department;
        if (!d.IsActive || db.Holidays.Any(h => h.Day == day)) return new();
        var n = Math.Max(1, db.Counters.Count(c => c.Services.Any(x => x.Id == s.Id)));
        var cap = Math.Max(1, (int)(n * o.SlotMinutes / (double)s.AvgMinutes * 0.5));
        var booked = db.Tickets.Where(t => t.ServiceId == s.Id && t.Day == day && t.ScheduledFor != null && t.Status != TicketStatus.Cancelled)
            .AsEnumerable().GroupBy(t => t.ScheduledFor!.Value).ToDictionary(g => g.Key, g => g.Count());
        var now = Clock.LocalNow;
        var outp = new List<Slot>();
        foreach (var (opens, closes) in HoursFor(d, Clock.Weekday(day)))
        {
            for (var st = day.ToDateTime(opens); st.AddMinutes(o.SlotMinutes) <= day.ToDateTime(closes); st = st.AddMinutes(o.SlotMinutes))
            {
                if (st <= now.AddMinutes(5)) continue;
                var b = booked.GetValueOrDefault(Clock.ToUtc(day, TimeOnly.FromDateTime(st)));
                outp.Add(new(st.ToString("HH:mm"), st.AddMinutes(o.SlotMinutes).ToString("HH:mm"), cap, b, b < cap, false));
            }
        }
        var free = outp.Where(x => x.Available).ToList();
        if (free.Count == 0) return outp;
        var rec = free.OrderBy(x => x.Booked).First();   // أقل فترة ازدحامًا
        return outp.Select(x => x == rec ? x with { Recommended = true } : x).ToList();
    }

    /// <summary>عداد يومي ذرّي لكل خدمة (A-001, A-002...): التحديث والقراءة في أمر SQL واحد فلا يأخذ طالبان نفس الرقم.</summary>
    int NextSeq(Service s, DateOnly day)
    {
        for (var i = 0; i < 3; i++)
        {
            var seq = db.Database.SqlQueryRaw<int>(
                "UPDATE daily_sequences SET last = last + 1 WHERE service_id = {0} AND day = {1} RETURNING last AS \"Value\"",
                s.Id, day).AsEnumerable().ToList();
            if (seq.Count == 1) return seq[0];
            try
            {
                db.Database.ExecuteSqlRaw("INSERT INTO daily_sequences (service_id, day, last) VALUES ({0}, {1}, 1)", s.Id, day);
                return 1;
            }
            catch (Exception) { /* سباق: طلب آخر أنشأ العداد الآن — نعيد المحاولة */ }
        }
        throw new AppError(503, "ضغط على النظام، حاول مرة أخرى");
    }

    public int ExpirePastDays(int? studentId = null)
    {
        var q = db.Tickets.Where(t => t.Day < Today && TicketStates.Active.Contains(t.Status));
        if (studentId.HasValue) q = q.Where(t => t.StudentId == studentId);
        var list = q.ToList();
        foreach (var t in list)
        {
            t.Status = TicketStatus.Cancelled; t.FinishedAt = Clock.UtcNow;
            LogEvent(t, "expired");
        }
        return list.Count;
    }

    // ------------------------------------------------------------------ الحجز
    public async Task<Ticket> Book(Student student, int serviceId, bool priority = false, string source = "app",
        int? counterId = null, DateOnly? slotDate = null, string? slotTime = null)
    {
        var s = db.Services.Find(serviceId);
        if (s == null || !s.IsActive || !s.Department.IsActive) throw new AppError(404, "الخدمة غير متاحة");
        RequireEligible(student, s);
        ExpirePastDays(student.Id);
        db.SaveChanges();
        if (db.Tickets.Any(t => t.StudentId == student.Id && TicketStates.Active.Contains(t.Status)))
            throw new AppError(409, "لديك تذكرة نشطة بالفعل");

        DateTime? scheduled = null;
        DateOnly d;
        if (slotTime != null)
        {
            d = slotDate ?? Today;
            if (d < Today || d > Today.AddDays(14)) throw new AppError(422, "تاريخ الموعد غير متاح");
            var slot = Slots(s, d).FirstOrDefault(x => x.Start == slotTime);
            if (slot == null || !slot.Available) throw new AppError(409, "الفترة المختارة غير متاحة، اختر فترة أخرى");
            scheduled = Clock.ToUtc(d, TimeOnly.Parse(slotTime));
        }
        else
        {
            d = Today;
            if (!DepartmentOpen(s.Department)) throw new AppError(409, "القسم مغلق الآن (خارج مواعيد العمل أو إجازة)");
        }

        if (counterId.HasValue)
        {
            var c = db.Counters.Find(counterId.Value);
            if (c == null || !c.Services.Any(x => x.Id == s.Id)) throw new AppError(422, "هذا الشباك لا يقدّم الخدمة");
            if (!c.IsOpen) throw new AppError(409, "هذا الشباك مغلق الآن");
        }

        if (s.DailyLimit.HasValue && db.Tickets.Count(t => t.ServiceId == s.Id && t.Day == d && t.Status != TicketStatus.Cancelled) >= s.DailyLimit)
            throw new AppError(409, "اكتمل الحد اليومي لهذه الخدمة، جرّب يومًا آخر");

        var q = QueueFor(new[] { s.Id }, d);
        var ahead = priority ? q.Count(x => x.Priority) : q.Count;
        var est = await EstimateWait(s, ahead, counterId.HasValue);
        var seq = NextSeq(s, d);
        var now = Clock.UtcNow;
        var req = db.ServiceRequests.Where(r => r.StudentId == student.Id && r.ServiceId == s.Id &&
                (r.Status == RequestStatus.Submitted || r.Status == RequestStatus.UnderReview ||
                 r.Status == RequestStatus.NeedsChanges || r.Status == RequestStatus.Ready))
            .OrderByDescending(r => r.Id).FirstOrDefault();
        var t = new Ticket
        {
            Number = $"{s.Prefix}-{seq:D3}", Seq = seq, Day = d, StudentId = student.Id, Student = student, ServiceId = s.Id, Service = s,
            Priority = priority, Source = source, QrToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(12)).ToLowerInvariant(),
            QueueKey = scheduled ?? now, ScheduledFor = scheduled, PreferredCounterId = counterId, CreatedAt = now,
            AheadAtBooking = scheduled.HasValue ? null : ahead, OpenCountersAtBooking = est.OpenCounters,
            PredictedWaitMin = scheduled.HasValue ? null : est.Minutes,
            RequestId = req?.Id,   // ربط التذكرة بالمستندات المرفوعة مسبقًا
        };
        db.Tickets.Add(t);
        try { db.SaveChanges(); }
        catch (DbUpdateException)
        {
            db.ChangeTracker.Clear();
            throw new AppError(409, "لديك تذكرة نشطة بالفعل");   // الفهرس الفريد منع حجزًا مزدوجًا متزامنًا
        }
        LogEvent(t, "booked", note: source);
        var msg = scheduled.HasValue
            ? $"تذكرتك {t.Number} لخدمة {s.Name} بموعد {Clock.ToLocal(scheduled.Value):yyyy-MM-dd HH:mm}."
            : $"تذكرتك {t.Number} لخدمة {s.Name}. أمامك {ahead}، والانتظار المتوقع {est.Minutes:0} دقيقة.";
        notify.NotifyStudent(student, "تم حجز دورك", msg, "booked");
        PeakAlert(s.Department);
        notify.PushDept(s.DepartmentId);
        return t;
    }

    void PeakAlert(Department d)
    {
        var waiting = QueueFor(d.Services.Select(x => x.Id)).Count;
        if (waiting != o.PeakAlertThreshold + 1) return;
        foreach (var c in d.Counters.Where(c => c.IsOpen && c.Operator != null && c.Operator.Pref("peak_alert")))
            notify.Notify(c.Operator, "تنبيه وقت الذروة", $"عدد المنتظرين في {d.Name} تجاوز {o.PeakAlertThreshold}.", "peak");
    }

    public void Cancel(Ticket t, User? actor = null)
    {
        if (t.Status is not (TicketStatus.Waiting or TicketStatus.Called)) throw new AppError(409, "لا يمكن إلغاء هذه التذكرة");
        t.Status = TicketStatus.Cancelled; t.FinishedAt = Clock.UtcNow;
        LogEvent(t, "cancelled", actor);
        notify.PushDept(t.Service.DepartmentId);
    }

    public void Postpone(Ticket t, User? actor = null)
    {
        if (t.Status != TicketStatus.Waiting) throw new AppError(409, "التأجيل متاح فقط أثناء الانتظار");
        if (t.ScheduledFor != null) throw new AppError(409, "التذكرة بموعد مسبق: ألغِها واحجز موعدًا آخر");
        if (t.RequeueCount >= o.MaxRequeues) throw new AppError(409, "استخدمت التأجيل المسموح به");
        t.QueueKey = Clock.UtcNow; t.RequeueCount++; t.NearNotified = false;
        LogEvent(t, "postponed", actor);
        notify.PushDept(t.Service.DepartmentId);
    }

    /// <summary>«تأكيد الوصول للصالة» — بمسح كود الصالة إن كان مفعّلًا.</summary>
    public void Arrive(Ticket t, string? code, User? actor = null)
    {
        if (t.Status is not (TicketStatus.Waiting or TicketStatus.Called)) throw new AppError(409, "التذكرة غير نشطة");
        if (t.Day != Today) throw new AppError(409, "موعد التذكرة ليس اليوم");
        var expected = t.Service.Department.CheckinCode;
        if (!string.IsNullOrEmpty(expected) && code != expected) throw new AppError(400, "امسح كود QR الموجود في صالة الانتظار");
        t.ArrivedAt = Clock.UtcNow;
        LogEvent(t, "arrived", actor);
    }

    // ------------------------------------------------------------------ الشباك
    public static bool CanUseDepartment(User u, int deptId) => Roles.IsManager(u.Role) || u.DepartmentId == deptId;

    public void OpenCounter(Counter c, User u)
    {
        if (!CanUseDepartment(u, c.DepartmentId)) throw new AppError(403, "هذا الشباك يتبع قسمًا آخر");
        if (c.IsOpen && c.OperatorId != null && c.OperatorId != u.Id) throw new AppError(409, "الشباك مفتوح مع موظف آخر");
        var other = db.Counters.FirstOrDefault(x => x.OperatorId == u.Id && x.Id != c.Id && x.IsOpen);
        if (other != null) throw new AppError(409, $"أنت تعمل بالفعل على {other.Name}");
        c.IsOpen = true; c.IsPaused = false; c.OperatorId = u.Id;
        notify.PushDept(c.DepartmentId);
    }

    public void CloseCounter(Counter c, User u)
    {
        if (c.OperatorId != u.Id && !Roles.IsManager(u.Role)) throw new AppError(403, "لا تملك إغلاق هذا الشباك");
        if (CurrentOf(c) != null) throw new AppError(409, "أنهِ التذكرة الحالية قبل إغلاق الشباك");
        c.IsOpen = false; c.IsPaused = false; c.OperatorId = null;
        notify.PushDept(c.DepartmentId);
    }

    /// <summary>إيقاف مؤقت: الشباك يظل باسم الموظف لكن لا يستدعي ولا يُحسب في وقت الانتظار.</summary>
    public void SetPaused(Counter c, User u, bool paused)
    {
        CheckOperator(c, u, allowPaused: true);
        c.IsPaused = paused;
        notify.PushDept(c.DepartmentId);
    }

    static void CheckOperator(Counter c, User u, bool allowPaused = false)
    {
        if (!c.IsOpen || c.OperatorId != u.Id) throw new AppError(403, "هذا الشباك غير مفتوح باسمك");
        if (c.IsPaused && !allowPaused) throw new AppError(409, "الشباك في إيقاف مؤقت");
    }

    public Ticket? CurrentOf(Counter c) =>
        db.Tickets.FirstOrDefault(t => t.CounterId == c.Id && (t.Status == TicketStatus.Called || t.Status == TicketStatus.Serving));

    void Absent(Ticket t, User? actor)
    {
        var dept = t.Service.DepartmentId;
        if (t.RequeueCount < o.MaxRequeues)
        {
            t.Status = TicketStatus.Waiting; t.RequeueCount++;
            t.QueueKey = Clock.UtcNow; t.CounterId = null; t.CalledAt = null; t.NearNotified = false;
            LogEvent(t, "requeued", actor);
            notify.NotifyStudent(t.Student, "فاتك الدور", $"تم نقل تذكرتك {t.Number} لآخر الطابور. هذه آخر فرصة.", "requeued");
        }
        else
        {
            t.Status = TicketStatus.NoShow; t.FinishedAt = Clock.UtcNow;
            LogEvent(t, "no_show", actor);
            notify.NotifyStudent(t.Student, "تم إلغاء التذكرة", $"التذكرة {t.Number} أُلغيت لعدم الحضور.", "no_show");
        }
        notify.PushDept(dept);
    }

    public List<Ticket> ExpireCalled(int deptId)
    {
        var limit = Clock.UtcNow.AddMinutes(-o.GraceMinutes);
        var ts = db.Tickets.Where(t => t.Status == TicketStatus.Called && t.CalledAt < limit && t.Counter!.DepartmentId == deptId).ToList();
        foreach (var t in ts) Absent(t, null);
        return ts;
    }

    void Near(IEnumerable<int> serviceIds)
    {
        var n = o.NearTurnPosition;
        foreach (var sid in serviceIds)
            foreach (var t in QueueFor(new[] { sid }).Take(n).Where(t => !t.NearNotified && t.ScheduledFor == null))
            {
                t.NearNotified = true;
                notify.NotifyStudent(t.Student, "دورك قرّب", $"تذكرتك {t.Number}: باقي أقل من {n} أشخاص، اقترب من المكتب.", "near");
            }
    }

    Ticket Call(Counter c, User u, Ticket t)
    {
        t.Status = TicketStatus.Called; t.CounterId = c.Id; t.Counter = c; t.CalledAt = Clock.UtcNow;
        t.CallCount++;
        LogEvent(t, "called", u, c.Name);
        notify.NotifyStudent(t.Student, "حان دورك",
            $"توجه إلى {c.Name} الآن — التذكرة {t.Number}. مهلة الحضور {o.GraceMinutes} دقائق.", "called");
        db.SaveChanges();
        Near(c.Services.Select(s => s.Id));
        notify.PushDept(c.DepartmentId);
        notify.Announce(c.DepartmentId, t.Number, c.Name);   // إعلان على شاشة العرض
        return t;
    }

    void BeforeCall(Counter c, User u)
    {
        CheckOperator(c, u);
        var cur = CurrentOf(c);
        if (cur != null) throw new AppError(409, $"أنهِ التذكرة الحالية {cur.Number} أولًا");
        ExpireCalled(c.DepartmentId);
        db.SaveChanges();
        if (c.Services.Count == 0) throw new AppError(409, "لا توجد خدمات مرتبطة بهذا الشباك");
    }

    public Ticket? CallNext(Counter c, User u)
    {
        BeforeCall(c, u);
        var q = CallableFor(c);
        return q.Count > 0 ? Call(c, u, q[0]) : null;
    }

    /// <summary>«نداء فوري» لتذكرة بعينها خارج الترتيب — يُسجَّل في السجل.</summary>
    public Ticket CallTicket(Counter c, User u, int ticketId)
    {
        BeforeCall(c, u);
        var t = db.Tickets.Find(ticketId);
        if (t == null || t.Status != TicketStatus.Waiting || t.Day != Today || !c.Services.Any(s => s.Id == t.ServiceId))
            throw new AppError(409, "لا يمكن استدعاء هذه التذكرة من هذا الشباك");
        return Call(c, u, t);
    }

    static void Own(Ticket t, User u)
    {
        if (t.Counter == null || t.Counter.OperatorId != u.Id) throw new AppError(403, "التذكرة ليست على شباكك");
    }

    public void Serve(Ticket t, User u, string? qrToken = null)
    {
        Own(t, u);
        if (t.Status != TicketStatus.Called) throw new AppError(409, "التذكرة ليست في حالة استدعاء");
        if (qrToken != null && qrToken != t.QrToken) throw new AppError(400, "رمز QR لا يطابق التذكرة");
        t.Status = TicketStatus.Serving; t.ServingAt = Clock.UtcNow; t.CheckedInAt = Clock.UtcNow;
        LogEvent(t, "serving", u);
        notify.PushDept(t.Service.DepartmentId);
    }

    public void Finish(Ticket t, User u, string? note = null)
    {
        Own(t, u);
        if (t.Status != TicketStatus.Serving) throw new AppError(409, "ابدأ الخدمة أولًا");
        t.Status = TicketStatus.Done; t.FinishedAt = Clock.UtcNow; t.ServedBy = u.Id;
        LogEvent(t, "done", u, note);
        notify.NotifyStudent(t.Student, "تمت الخدمة", $"شكرًا! قيّم خدمتك للتذكرة {t.Number}.", "done");
        notify.PushDept(t.Service.DepartmentId);
    }

    public void MarkAbsent(Ticket t, User u)
    {
        Own(t, u);
        if (t.Status != TicketStatus.Called) throw new AppError(409, "يمكن تسجيل الغياب فقط بعد الاستدعاء");
        Absent(t, u);
    }

    public void Recall(Ticket t, User u)
    {
        Own(t, u);
        if (t.Status != TicketStatus.Called) throw new AppError(409, "التذكرة ليست في حالة استدعاء");
        t.CalledAt = Clock.UtcNow; t.CallCount++;
        LogEvent(t, "recalled", u);
        notify.NotifyStudent(t.Student, "تذكير: حان دورك", $"توجه إلى {t.Counter!.Name} — {t.Number}.", "called");
        notify.PushDept(t.Service.DepartmentId);
        notify.Announce(t.Service.DepartmentId, t.Number, t.Counter.Name);
    }

    /// <summary>تحويل لخدمة أخرى أو شباك آخر مع الاحتفاظ بأقدمية الطالب (نفس QueueKey).</summary>
    public void Transfer(Ticket t, User u, int? serviceId, int? counterId)
    {
        Own(t, u);
        if (t.Status is not (TicketStatus.Called or TicketStatus.Serving)) throw new AppError(409, "لا يمكن تحويل هذه التذكرة");
        var nw = serviceId.HasValue ? db.Services.Find(serviceId.Value) : t.Service;
        if (nw == null || !nw.IsActive) throw new AppError(404, "الخدمة غير متاحة");
        Counter? target = null;
        if (counterId.HasValue)
        {
            target = db.Counters.Find(counterId.Value);
            if (target == null || !target.Services.Any(s => s.Id == nw.Id) || target.Id == t.CounterId)
                throw new AppError(422, "الشباك المحدد لا يقدّم هذه الخدمة");
        }
        var oldDept = t.Service.DepartmentId;
        t.ServiceId = nw.Id; t.Service = nw; t.Status = TicketStatus.Waiting; t.PreferredCounterId = target?.Id;
        t.PreferredCounter = target; t.CounterId = null; t.Counter = null; t.CalledAt = null; t.ServingAt = null; t.NearNotified = false;
        LogEvent(t, "transferred", u, target?.Name ?? nw.Name);
        var where = target?.Name ?? $"خدمة {nw.Name}";
        notify.NotifyStudent(t.Student, "تم تحويل تذكرتك", $"تذكرتك {t.Number} حُوّلت إلى {where} بنفس أولويتك.", "transferred");
        var receivers = target != null ? new List<Counter> { target } : nw.Department.Counters.Where(c => c.Services.Any(s => s.Id == nw.Id)).ToList();
        foreach (var c in receivers.Where(c => c.IsOpen && c.Operator != null && c.OperatorId != u.Id && c.Operator.Pref("transfer_alert")))
            notify.Notify(c.Operator, "تذكرة محوّلة إليك", $"التذكرة {t.Number} حُوّلت إلى شباكك.", "transfer");
        notify.PushDept(oldDept);
        notify.PushDept(nw.DepartmentId);
    }

    // ------------------------------------------------------------------ المتابعة الحية
    public async Task<object> Live(Ticket t)
    {
        var dept = t.Service.Department;
        var serving = dept.Counters.Select(c => (c, cur: CurrentOf(c))).Where(x => x.cur != null)
            .Select(x => new { counter = x.c.Name, number = x.cur!.Number, status = x.cur.Status }).ToList();
        var q = QueueFor(new[] { t.ServiceId }, t.Day);
        var pos = Position(t);
        var est = await EstimateWait(t.Service, pos, t.PreferredCounterId != null);
        var baseN = Math.Max(Math.Max(t.AheadAtBooking ?? 0, pos), 1);
        var counter = t.Counter ?? t.PreferredCounter;
        return new
        {
            number = t.Number, status = t.Status, position = pos,
            progress_percent = t.Status != TicketStatus.Waiting ? 100 : (int)Math.Round(100 * (1 - pos / (double)baseN)),
            now_serving = serving,
            next_number = q.FirstOrDefault()?.Number,
            previous_number = t.Status == TicketStatus.Waiting && pos > 0 ? q[pos - 1].Number : null,
            estimated_minutes = t.Status == TicketStatus.Waiting ? est.Minutes : 0, estimated_range = est.Range,
            counter = counter?.Name, valid_until = ClosingTime(dept, t.Day).ToString("HH:mm"),
        };
    }
}
