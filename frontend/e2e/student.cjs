const { chromium } = require('playwright');
const B = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  const shot = (n) => p.screenshot({ path: `/tmp/scq-e2e-${n}.png` });
  // 1) تسجيل طالب
  await p.goto(B + '/student/account');
  const f = p.locator('form.registration-form');
  const inputs = f.locator('input:not([type=checkbox])');
  const vals = ['سارة محمود علي إبراهيم', 'T9001', '30503131285319', 'sara@test.eg'];
  for (let i = 0; i < 4; i++) await inputs.nth(i).fill(vals[i]);
  await f.locator('select').nth(0).selectOption({ index: 1 }); await f.locator('select').nth(1).selectOption({ index: 1 });
  await inputs.nth(4).fill('Passw0rd1'); await inputs.nth(5).fill('Passw0rd1');
  await f.locator('.registration-policy input').check();
  await f.locator('button[type=submit]').click();
  await p.waitForURL('**/student/home', { timeout: 10000 }).catch(() => {});
  ok(p.url().includes('/student/home'), 'تسجيل طالب جديد ينقل لصفحة الطالب'); await shot('01-home');
  // تسجيل مكرر
  // 2) خروج ثم دخول
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await p.goto(B + '/student/login');
  await p.fill('.login-control input >> nth=0', '30503131285319'); await p.fill('input[type=password]', 'WrongPass1');
  await p.click('.login-submit'); await p.waitForTimeout(800);
  ok(await p.locator('.login-notice').count() > 0, 'كلمة مرور خاطئة تظهر رسالة خطأ'); await shot('02-login-fail');
  await p.fill('input[type=password]', 'Passw0rd1'); await p.click('.login-submit');
  await p.waitForURL('**/student/home', { timeout: 10000 }).catch(() => {});
  ok(p.url().includes('/student/home'), 'تسجيل دخول الطالب');
  // 3) الخدمات
  await p.goto(B + '/student/services'); await p.waitForTimeout(800);
  ok((await p.locator('.service-option-card').count()) === 6, 'ستة أقسام في الخدمات'); await shot('03-services');
  await p.locator('.service-option-card').first().click();
  await p.getByRole('button', { name: /متابعة|التالي|اختيار/ }).last().click().catch(async () => { await p.locator('.service-selection-bar__continue').click(); });
  await p.waitForURL('**/subservices', { timeout: 8000 }).catch(() => {});
  ok(p.url().includes('/subservices'), 'صفحة المعاملات'); await shot('04-subservices');
  await p.locator('.subservices-continue').click();
  await p.waitForURL('**/documents', { timeout: 8000 }).catch(() => {});
  ok(p.url().includes('/documents'), 'صفحة المستندات');
  // 4) رفع البطاقة (وجهين)
  await p.waitForSelector('.student-documents-page'); await p.waitForTimeout(500);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const ups = p.locator('input[type=file][id^="upload-national-id"]');
  console.log('upload inputs:', await ups.count());
  for (let i = 0; i < await ups.count(); i++) await ups.nth(i).setInputFiles({ name: `id${i}.png`, mimeType: 'image/png', buffer: png });
  const dataInputs = p.locator('section[aria-label="بيانات الطلب"] input[type=text]');
  for (let i = 0; i < await dataInputs.count(); i++) await dataInputs.nth(i).fill('بيانات اختبار');
  await p.waitForTimeout(300); await shot('05-docs');
  await p.locator('.documents-continue').click();
  await p.waitForURL('**/booking/**', { timeout: 8000 }).catch(() => {});
  ok(p.url().includes('/booking/'), 'صفحة الموعد والشباك');
  await p.waitForSelector('.booking-date', { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(500); await shot('06-booking');
  ok((await p.locator('.booking-date').count()) > 0, 'مواعيد حقيقية من الخادم');
  await p.locator('.booking-date:not(.is-unavailable)').first().click(); await p.waitForTimeout(300);
  const t = p.locator('.booking-time:not([disabled]):not(.is-unavailable)'); console.log('slots:', await t.count());
  await t.first().click(); await p.waitForTimeout(300);
  await shot('07-booking-selected');
  await p.locator('.booking-continue').click();
  await p.waitForURL('**/ticket/**', { timeout: 15000 }).catch(() => {});
  ok(p.url().includes('/ticket/'), 'تم الحجز وظهرت التذكرة'); await p.waitForTimeout(1500); await shot('08-ticket');
  const body = await p.locator('body').innerText(); console.log('ticket text has SCQ-ref:', /SCQ-\d{4}-\d{5}/.test(body), '| number:', (body.match(/[A-Z]{2}-\d{3}/) || [])[0]);
  // 5) الرئيسية فيها التذكرة
  await p.goto(B + '/student/home'); await p.waitForTimeout(2000); await shot('09-home-ticket');
  const hb = await p.locator('body').innerText(); ok(/[A-Z]{2}-\d{3}/.test(hb), 'الرئيسية تعرض رقم التذكرة الحقيقي');
  await b.close();
})();
