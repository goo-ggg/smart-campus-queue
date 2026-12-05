const { chromium } = require('playwright');
const B = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const API = process.env.E2E_API || 'http://127.0.0.1:8000';
// تجهيز: الطالبة تحجز تذكرة فورية (بدون موعد) علشان تظهر في طابور الشباك مهما كان الوقت
async function seedInstantTicket() {
  const j = (path, body, tok) => fetch(API + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json().catch(() => null));
  const { access_token: tok } = await j('/auth/login', { identifier: '30503131285319', password: 'Passw0rd1' });
  const cur = await j('/tickets/current', null, tok);
  if (cur?.id) await j(`/tickets/${cur.id}/cancel`, {}, tok);
  await j('/tickets', { service_id: 1 }, tok);
  return (await j('/auth/me', null, tok)).full_name.split(' ').slice(0, 2).join(' ');
}
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const NAME = await seedInstantTicket();
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  const shot = (n) => p.screenshot({ path: `/tmp/scq-e2e-${n}.png` });
  await p.goto(B + '/employee/login');
  await p.fill('.login-control input >> nth=0', '28110079925735'); await p.fill('input[type=password]', 'Passw0rd1'); await p.click('.login-submit');
  await p.waitForURL('**/employee/home', { timeout: 10000 }).catch(() => {});
  ok(p.url().includes('/employee/home'), 'دخول الموظف'); await shot('10-emp-home');
  await p.goto(B + '/employee/queue'); await p.waitForSelector('.employee-queue-table__row', { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(1000); await shot('11-queue');
  const rows = await p.locator('.employee-queue-table__row').count(); ok(rows >= 1, `الطابور يعرض التذاكر الحقيقية (${rows})`);
  const txt = await p.locator('.employee-queue-table').innerText(); ok(/SA-\d{3}/.test(txt) && txt.includes(NAME), 'اسم الطالبة ورقم تذكرتها ظاهرين');
  await p.locator('.employee-queue-page__call').click(); await p.waitForTimeout(2000); await shot('12-called');
  const cur = await p.locator('.employee-queue-current').innerText(); ok(/SA-\d{3}/.test(cur) && cur.includes(NAME), 'نداء التذكرة التالية يعرضها كتذكرة حالية');
  await p.locator('.employee-queue-current__actions .is-primary').click(); await p.waitForTimeout(2000); await shot('13-finished');
  const cur2 = await p.locator('.employee-queue-current').innerText(); ok(!cur2.includes(NAME), 'إنهاء المعاملة يفضّي الشباك');
  await b.close();
})();
