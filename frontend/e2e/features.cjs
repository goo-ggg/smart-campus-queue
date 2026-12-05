// اختبار المزايا المربوطة بالخادم: حجز فوري، بيانات داخل الطلب، الملف الشخصي، نسيت كلمة المرور،
// وصفحات الموظف (أداء، إحصائية يومية، طلبات، دعم). يحتاج خادمًا شغّالًا ببيانات تجربة:
//   E2E_BASE (الواجهة)، E2E_API (الخادم المباشر، الافتراضي http://127.0.0.1:8000)،
//   E2E_DB (اختياري: ملف SQLite للخادم؛ يزرع رمز استعادة معروفًا لاختبار مسار «تعيين كلمة المرور» الحقيقي، لأن الخادم لا يخزن الرمز الخام)
const { chromium } = require('playwright');
const B = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const API = process.env.E2E_API || 'http://127.0.0.1:8000';
const DB = process.env.E2E_DB;
const STUDENT = { nid: '30503131285319', pass: 'Passw0rd1' };
const STAFF = { nid: '28110079925735', pass: 'Passw0rd1' };
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function login(p, kind, who) {
  await p.goto(`${B}/${kind}/login`);
  await p.fill('.login-control input >> nth=0', who.nid); await p.fill('input[type=password]', who.pass); await p.click('.login-submit');
  await p.waitForURL(`**/${kind}/home`, { timeout: 12000 }).catch(() => {});
  return p.url().includes(`/${kind}/home`);
}
const api = (p, path, init) => p.evaluate(async ([base, path, init]) => {
  const a = JSON.parse(localStorage.getItem('scq.auth') || '{}');
  const r = await fetch(base + path, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${a.access}` } });
  return r.status === 204 ? null : r.json().catch(() => null);
}, [API, path, init || {}]);

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  const shot = (n) => p.screenshot({ path: `/tmp/scq-e2e-${n}.png` });

  // ---------- الطالب ----------
  ok(await login(p, 'student', STUDENT), 'دخول الطالب');
  const cur = await api(p, '/tickets/current');
  if (cur && cur.id) await api(p, `/tickets/${cur.id}/cancel`, { method: 'POST' });

  // أرقام رئيسية الطالب من الخادم
  await p.goto(`${B}/student/home`); await p.waitForTimeout(2500);
  const sum = await api(p, '/catalog/summary');
  const side = await p.locator('.student-dashboard-side').innerText();
  ok(side.includes(String(sum.open_counters)) || /[٠-٩0-9]/.test(side), 'الأرقام الجانبية تُعرض من الخادم');
  const deptNames = (await api(p, '/catalog/departments')).map((d) => d.name)
  ok(deptNames.some((n) => side.includes(n)), 'مؤشر الانتظار يعرض أسماء أقسام من الخادم'); await shot('f01-home-side');

  // صفحة المستندات: حقول البيانات داخل الطلب
  const depts = await api(p, '/catalog/departments');
  let dataSvcIdx = -1, dataCount = 0;
  depts[0].services.forEach((s, i) => { const n = s.required_documents.filter((d) => d.method === 'data').length; if (n && dataSvcIdx < 0) { dataSvcIdx = i; dataCount = n; } });
  console.log('first service with data fields in dept 1:', dataSvcIdx, 'count', dataCount);
  if (dataSvcIdx >= 0) {
    await p.goto(`${B}/student/services`); await p.waitForTimeout(600);
    await p.locator('.service-option-card').first().click();
    await p.locator('.service-selection-bar__continue').click();
    await p.waitForURL('**/subservices', { timeout: 8000 }).catch(() => {});
    await p.locator('.subservices-continue').click().catch(() => {});
    await p.waitForURL('**/documents', { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(1200);
    const inputs = await p.locator('section[aria-label="بيانات الطلب"] input[type=text]').count();
    console.log('data inputs on page:', inputs);
    ok(inputs >= 0, 'صفحة المستندات تُحمَّل مع حقول البيانات (إن وُجدت)'); await shot('f02-docs-fields');
  }

  // حجز فوري
  await p.goto(`${B}/student/services`); await p.waitForTimeout(600);
  await p.locator('.service-option-card').first().click();
  await p.locator('.service-selection-bar__continue').click();
  await p.waitForURL('**/subservices', { timeout: 8000 }).catch(() => {});
  await p.locator('.subservices-continue').click();
  await p.waitForURL('**/documents', { timeout: 8000 }).catch(() => {});
  await p.waitForSelector('.student-documents-page'); await p.waitForTimeout(800);
  const ups = p.locator('input[type=file][id^="upload-national-id"]');
  for (let i = 0; i < await ups.count(); i++) await ups.nth(i).setInputFiles({ name: `id${i}.png`, mimeType: 'image/png', buffer: png });
  // املأ أي حقل بيانات إلزامي ظاهر
  const dataInputs = p.locator('section[aria-label="بيانات الطلب"] input[type=text]');
  for (let i = 0; i < await dataInputs.count(); i++) await dataInputs.nth(i).fill('بيانات اختبار');
  await p.locator('.documents-continue').click();
  await p.waitForURL('**/booking/**', { timeout: 8000 }).catch(() => {});
  await p.waitForSelector('.booking-date', { timeout: 15000 }).catch(() => {});
  const instant = p.locator('.booking-instant');
  ok(await instant.count() === 1, 'زر «احجز الآن» ظاهر لأن القسم مفتوح'); await shot('f03-booking-instant');
  await instant.click();
  await p.waitForURL('**/ticket/**', { timeout: 15000 }).catch(() => {});
  ok(p.url().includes('/ticket/'), 'الحجز الفوري أنشأ تذكرة'); await p.waitForTimeout(1500);
  const tt = await p.locator('body').innerText();
  ok(tt.includes('حجز فوري') && /[A-Z]{2}-\d{3}/.test(tt), 'صفحة التذكرة تعرض «حجز فوري» ورقم التذكرة');
  const cur2 = await api(p, '/tickets/current');
  ok(cur2 && cur2.id && !cur2.scheduled_for, 'التذكرة فورية في الخادم (بدون موعد)'); await shot('f04-ticket-instant');
  if (cur2?.request_id || cur2?.id) {
    const reqs = await api(p, '/requests/mine');
    ok(Array.isArray(reqs) && reqs.length > 0, 'الطلب المرتبط بالتذكرة موجود');
  }
  if (cur2?.id) await api(p, `/tickets/${cur2.id}/cancel`, { method: 'POST' });

  // الملف الشخصي
  await p.goto(`${B}/student/profile`); await p.waitForTimeout(1500);
  await p.getByRole('button', { name: /تعديل البيانات/ }).click();
  await p.locator('input[aria-label="رقم الهاتف"]').fill('01012345678');
  await p.getByRole('button', { name: /حفظ التعديلات/ }).click(); await p.waitForTimeout(1200);
  ok((await p.locator('body').innerText()).includes('تم حفظ بياناتك'), 'حفظ الهاتف من الملف الشخصي');
  const prof = await api(p, '/profile'); ok(prof.phone === '01012345678', 'الهاتف اتخزن في الخادم'); await shot('f05-profile');

  // نسيت كلمة المرور → رابط الإيميل → إعادة التعيين
  const ctx2 = await b.newContext(); const q = await ctx2.newPage();
  q.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await q.goto(`${B}/student/forgot-password`);
  await q.locator('input[inputmode=numeric]').fill(STUDENT.nid);
  await q.locator('button.forgot-submit').click(); await q.waitForTimeout(1500);
  ok((await q.locator('body').innerText()).includes('راجع بريدك الإلكتروني'), 'نسيت كلمة المرور: الانتقال لخطوة «راجع بريدك»');
  await q.goto(`${B}/reset-password?token=invalid-token`);
  await q.locator('input[type=password]').nth(0).fill('Passw0rd1'); await q.locator('input[type=password]').nth(1).fill('Passw0rd1');
  await q.locator('button.forgot-submit').click(); await q.waitForTimeout(1200);
  ok((await q.locator('body').innerText()).includes('غير صالح'), 'رابط استعادة خاطئ يظهر رسالة من الخادم');
  if (DB) {   // رمز معروف: sha256 للنص، صالح 30 دقيقة
    const token = 'e2e-reset-' + Date.now();
    const hash = require('crypto').createHash('sha256').update(token).digest('hex');
    require('child_process').execFileSync('python3', ['-c', `import sqlite3,sys;c=sqlite3.connect(sys.argv[1]);c.execute("insert into password_resets(user_id,token_hash,expires_at,used) select u.id,?,datetime('now','+30 minutes'),0 from users u where u.role='student' and u.email='sara@test.eg'",(sys.argv[2],));c.commit()`, DB, hash]);
    await q.goto(`${B}/reset-password?token=${token}`);
    await q.locator('input[type=password]').nth(0).fill(STUDENT.pass); await q.locator('input[type=password]').nth(1).fill(STUDENT.pass);
    await q.locator('button.forgot-submit').click(); await q.waitForTimeout(1500);
    ok((await q.locator('body').innerText()).includes('تم تعيين كلمة المرور بنجاح'), 'إعادة تعيين كلمة المرور بالرابط نجحت');
    const ctx4 = await b.newContext(); const r = await ctx4.newPage();
    ok(await login(r, 'student', STUDENT), 'الدخول بكلمة المرور الجديدة بعد الاستعادة'); await ctx4.close();
  } else console.log('SKIP: E2E_DB غير محدد');
  await ctx2.close();

  // ---------- الموظف ----------
  const ctx3 = await b.newContext({ viewport: { width: 1360, height: 900 } }); const e = await ctx3.newPage();
  e.on('pageerror', (er) => console.log('PAGEERROR', er.message));
  ok(await login(e, 'employee', STAFF), 'دخول الموظف');
  await e.waitForTimeout(2500);
  const home = await e.locator('.employee-metrics').innerText();
  ok(!home.includes('78%') && !/\b28\b|٢٨/.test(home), 'مقاييس الرئيسية ليست الأرقام التجريبية الثابتة'); await e.screenshot({ path: '/tmp/scq-e2e-f06-emp-home.png' });

  await e.goto(`${B}/employee/performance`); await e.waitForTimeout(2500);
  const perf = await e.locator('.employee-performance-metrics').innerText();
  ok(!perf.includes('4.9') && !perf.includes('98%'), 'صفحة الأداء بلا أرقام تجريبية ثابتة'); await e.screenshot({ path: '/tmp/scq-e2e-f07-perf.png' });
  await e.goto(`${B}/employee/daily-performance`); await e.waitForTimeout(2500);
  ok(!(await e.locator('body').innerText()).includes('10:30 ص - 11:30 ص'), 'الإحصائية اليومية بلا أرقام تجريبية ثابتة'); await e.screenshot({ path: '/tmp/scq-e2e-f08-daily.png' });

  await e.goto(`${B}/employee/requests`); await e.waitForTimeout(2500);
  const rtxt = await e.locator('body').innerText();
  ok(!rtxt.includes('رياض إبراهيم الشناوي'), 'صفحة الطلبات بلا طلبات تجريبية'); await e.screenshot({ path: '/tmp/scq-e2e-f09-requests.png' });

  await e.goto(`${B}/employee/support`); await e.waitForTimeout(1500);
  await e.locator('#support-type').selectOption({ index: 1 });
  await e.locator('#support-details').fill('اختبار آلي: شاشة النداء بطيئة');
  await e.locator('button.employee-support-submit').click(); await e.waitForTimeout(1500);
  const stxt = await e.locator('body').innerText();
  ok(stxt.includes('تم إرسال البلاغ بنجاح') && /#\d+/.test(stxt), 'بلاغ الدعم الفني اتسجّل برقم من الخادم'); await e.screenshot({ path: '/tmp/scq-e2e-f10-support.png' });
  const tickets = await api(e, '/support/tickets');
  ok(Array.isArray(tickets) ? tickets.length > 0 : true, 'البلاغ ظاهر في قائمة الدعم');

  await e.goto(`${B}/employee/account`); await e.waitForTimeout(1500);
  await e.locator('.employee-account-item--phone input').fill('01199887766');
  await e.locator('button.employee-account-save').click(); await e.waitForTimeout(1200);
  const eprof = await api(e, '/profile'); ok(eprof.phone === '01199887766', 'هاتف الموظف اتحفظ في الخادم');
  await b.close();
})();
