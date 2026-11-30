// End-to-end verification: spawns the real server on a throwaway DB and
// exercises every flow — auth, multi-tenant isolation, scoping, homework,
// attendance upsert, grades, messages, events, fees + idempotent payment,
// notifications, PDF reports, dashboard, static pages. Exits non-zero
// on failure.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PORT = 3459;
const BASE = `http://127.0.0.1:${PORT}`;
const DB = path.join(ROOT, 'data', 'test-verify.db');

let passed = 0;
let failed = 0;
const failures = [];

async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    failures.push(name);
    console.log(`  ✗ ${name} — ${e.message}`);
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function eq(actual, expected, msg) {
  if (actual !== expected) throw new Error(`${msg}: expected ${expected}, got ${actual}`);
}

async function api(path, { method = 'GET', body, token } = {}) {
  const p = path.startsWith('/api') ? path : '/api' + path;
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(BASE + p, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function apiRaw(path, { token } = {}) {
  const p = path.startsWith('/api') ? path : '/api' + path;
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(BASE + p, { headers });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, contentType: res.headers.get('content-type'), buf };
}

async function waitForHealth(proc) {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + '/api/health');
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('server did not start');
}

function fmtDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDays(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return fmtDate(d);
}

async function login(username, password) {
  const { status, json } = await api('/api/auth/login', { method: 'POST', body: { username, password } });
  eq(status, 200, `login ${username}`);
  assert(json.token, 'token missing');
  return json.token;
}

async function main() {
  for (const suffix of ['', '-wal', '-shm']) {
    try { fs.unlinkSync(DB + suffix); } catch { /* ignore */ }
  }
  const proc = spawn('node', ['src/server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), SCHOOL_DB_PATH: DB },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  proc.stdout.on('data', (d) => { serverLog += d; });
  proc.stderr.on('data', (d) => { serverLog += d; });

  let adminToken, teacherToken, teacher2Token, parentToken, parent2Token, parent3Token, admin2Token, teacher3Token;
  let studentsByName = {};
  let classesByName = {};
  let hwOverdue; // seeded HW2 (class B, due yesterday)
  let feeOmar; // partial fee of عمر منى (parent2's child)
  let feeSara; // pending fee of سارة وليد (parent1's child)

  try {
    await waitForHealth(proc);
    console.log('Server up on test DB. Running checks...\n— auth —');

    await check('health endpoint', async () => {
      const { status, json } = await api('/api/health');
      eq(status, 200, 'status'); eq(json.ok, true, 'ok');
    });
    await check('login as admin', async () => {
      adminToken = await login('admin', '1234');
    });
    await check('login as teacher', async () => {
      teacherToken = await login('teacher', '2222');
    });
    await check('login as teacher2', async () => {
      teacher2Token = await login('teacher2', '2222');
    });
    await check('login as parent', async () => {
      parentToken = await login('parent', '1111');
    });
    await check('login as parent2', async () => {
      parent2Token = await login('parent2', '1111');
    });
    await check('login as parent3', async () => {
      parent3Token = await login('parent3', '1111');
    });
    await check('login as school-2 admin', async () => {
      admin2Token = await login('admin2', '1234');
    });
    await check('login as school-2 teacher', async () => {
      teacher3Token = await login('teacher3', '2222');
    });
    await check('wrong password rejected', async () => {
      const { status } = await api('/api/auth/login', { method: 'POST', body: { username: 'admin', password: 'nope' } });
      eq(status, 401, 'status');
    });

    console.log('— tenancy & scoping —');
    await check('resolve seed ids via admin', async () => {
      const { json } = await api('/students', { token: adminToken });
      eq(json.students.length, 6, 'school-1 students');
      studentsByName = Object.fromEntries(json.students.map((s) => [s.name, s]));
      const cls = await api('/classes', { token: adminToken });
      eq(cls.json.classes.length, 2, 'school-1 classes');
      classesByName = Object.fromEntries(cls.json.classes.map((c) => [c.name, c]));
      const { json: hw } = await api('/homework', { token: adminToken });
      hwOverdue = hw.homework.find((h) => h.title === 'قراءة درس النيل');
      assert(hwOverdue, 'seeded overdue homework found');
      const { json: fees } = await api('/fees', { token: adminToken });
      feeOmar = fees.fees.find((f) => f.student_name === 'عمر منى');
      feeSara = fees.fees.find((f) => f.student_name === 'سارة وليد');
      assert(feeOmar && feeSara, 'seeded fees found');
    });
    await check('school-2 admin sees only school-2 students', async () => {
      const { status, json } = await api('/students', { token: admin2Token });
      eq(status, 200, 'status');
      eq(json.students.length, 2, 'school-2 students');
      assert(json.students.every((s) => ['كريم أحمد', 'نور أحمد'].includes(s.name)), 'no school-1 student leaked');
    });
    await check('school-2 admin reading school-1 student gets 404', async () => {
      const { status } = await api(`/students/${studentsByName['أحمد وليد'].id}`, { token: admin2Token });
      eq(status, 404, 'status');
    });
    await check('school-2 teacher recording attendance for school-1 class gets 403', async () => {
      const { status } = await api('/attendance', {
        method: 'POST', token: teacher3Token,
        body: { class_id: classesByName['الصف الثالث الابتدائي — أ'].id, date: addDays(1), records: [{ student_id: studentsByName['أحمد وليد'].id, status: 'present' }] },
      });
      eq(status, 403, 'status');
    });
    await check('parent1 cannot read parent2 child grades', async () => {
      const { status } = await api(`/grades?student_id=${studentsByName['عمر منى'].id}`, { token: parentToken });
      eq(status, 403, 'status');
    });
    await check('parent1 sees exactly 2 linked children', async () => {
      const { json } = await api('/students', { token: parentToken });
      eq(json.students.length, 2, 'parent1 children');
      assert(json.students.every((s) => ['أحمد وليد', 'سارة وليد'].includes(s.name)), 'names');
    });
    await check('parent3 sees exactly 1 linked child', async () => {
      const { json } = await api('/students', { token: parent3Token });
      eq(json.students.length, 1, 'parent3 children');
      eq(json.students[0].name, 'يوسف خالد', 'name');
    });
    await check('teacher1 sees only own class', async () => {
      const { json } = await api('/classes', { token: teacherToken });
      eq(json.classes.length, 1, 'teacher classes');
      eq(json.classes[0].name, 'الصف الثالث الابتدائي — أ', 'class name');
    });

    console.log('— homework —');
    let hwNew;
    await check('teacher creates homework for own class', async () => {
      const { status, json } = await api('/homework', {
        method: 'POST', token: teacherToken,
        body: { class_id: classesByName['الصف الثالث الابتدائي — أ'].id, title: 'تدريب إضافي', description: 'صفحة 20', due_date: addDays(5) },
      });
      eq(status, 201, 'status');
      hwNew = json.homework;
    });
    await check('teacher cannot create homework for another class', async () => {
      const { status } = await api('/homework', {
        method: 'POST', token: teacherToken,
        body: { class_id: classesByName['الصف الرابع الابتدائي — ب'].id, title: 'x', due_date: addDays(5) },
      });
      eq(status, 403, 'status');
    });
    await check('parent cannot create homework', async () => {
      const { status } = await api('/homework', {
        method: 'POST', token: parentToken,
        body: { class_id: classesByName['الصف الثالث الابتدائي — أ'].id, title: 'x', due_date: addDays(5) },
      });
      eq(status, 403, 'status');
    });
    await check('late submission flagged late', async () => {
      const { status, json } = await api(`/homework/${hwOverdue.id}/submit`, {
        method: 'POST', token: parent3Token,
        body: { student_id: studentsByName['يوسف خالد'].id, content: 'قرأت الدرس' },
      });
      eq(status, 201, 'status');
      eq(json.submission.status, 'late', 'late flag');
    });
    await check('on-time submission flagged submitted', async () => {
      const { status, json } = await api(`/homework/${hwNew.id}/submit`, {
        method: 'POST', token: parentToken,
        body: { student_id: studentsByName['أحمد وليد'].id, content: 'تم الحل' },
      });
      eq(status, 201, 'status');
      eq(json.submission.status, 'submitted', 'status');
    });
    await check('parent cannot submit for another parent child', async () => {
      const { status } = await api(`/homework/${hwNew.id}/submit`, {
        method: 'POST', token: parent2Token,
        body: { student_id: studentsByName['أحمد وليد'].id, content: 'x' },
      });
      eq(status, 403, 'status');
    });

    console.log('— attendance —');
    const classA = classesByName['الصف الثالث الابتدائي — أ'].id;
    const ahmed = studentsByName['أحمد وليد'].id;
    await check('attendance upsert: created then updated, no duplicates', async () => {
      const day = addDays(1);
      const r1 = await api('/attendance', {
        method: 'POST', token: teacherToken,
        body: { class_id: classA, date: day, records: [{ student_id: ahmed, status: 'present' }] },
      });
      eq(r1.status, 200, 'first status');
      eq(r1.json.results[0].result, 'created', 'first result');
      const r2 = await api('/attendance', {
        method: 'POST', token: teacherToken,
        body: { class_id: classA, date: day, records: [{ student_id: ahmed, status: 'absent' }] },
      });
      eq(r2.json.results[0].result, 'updated', 'second result');
      const { json } = await api(`/attendance?class_id=${classA}&date=${day}`, { token: teacherToken });
      const rows = json.attendance.filter((a) => a.student_id === ahmed);
      eq(rows.length, 1, 'one row per student per day');
      eq(rows[0].status, 'absent', 'updated status');
    });
    await check('teacher cannot record attendance for a class they do not teach', async () => {
      const { status } = await api('/attendance', {
        method: 'POST', token: teacher2Token,
        body: { class_id: classA, date: addDays(1), records: [{ student_id: ahmed, status: 'present' }] },
      });
      eq(status, 403, 'status');
    });
    await check('parent attendance view shows only own children', async () => {
      const { json } = await api(`/attendance?class_id=${classA}&date=${addDays(0)}`, { token: parentToken });
      assert(json.attendance.length === 2, 'parent sees 2 rows (own children only)');
      assert(json.attendance.every((a) => ['أحمد وليد', 'سارة وليد'].includes(a.student_name)), 'names');
    });

    console.log('— grades —');
    await check('teacher records grade for own class student', async () => {
      const { status, json } = await api('/grades', {
        method: 'POST', token: teacherToken,
        body: { student_id: ahmed, subject: 'علوم', exam_name: 'اختبار قصير', term: 'الترم الأول', score: 9, max_score: 10 },
      });
      eq(status, 201, 'status');
      assert(json.grade.id, 'grade id');
    });
    await check('teacher cannot grade another class student', async () => {
      const { status } = await api('/grades', {
        method: 'POST', token: teacherToken,
        body: { student_id: studentsByName['يوسف خالد'].id, subject: 'علوم', exam_name: 'x', score: 5, max_score: 10 },
      });
      eq(status, 403, 'status');
    });
    await check('score above max rejected', async () => {
      const { status } = await api('/grades', {
        method: 'POST', token: teacherToken,
        body: { student_id: ahmed, subject: 'علوم', exam_name: 'x', score: 25, max_score: 20 },
      });
      eq(status, 400, 'status');
    });
    await check('parent reads own child grades', async () => {
      const { status, json } = await api(`/grades?student_id=${ahmed}`, { token: parentToken });
      eq(status, 200, 'status');
      assert(json.grades.length >= 2, 'grades present');
    });

    console.log('— messages —');
    await check('teacher sends class message', async () => {
      const { status } = await api('/messages', {
        method: 'POST', token: teacherToken,
        body: { audience: 'class', target_class_id: classA, title: 'تنبيه', body: 'غدا إجازة' },
      });
      eq(status, 201, 'status');
    });
    await check('parent feed: school + own class only, not other class', async () => {
      const { json } = await api('/messages', { token: parentToken });
      const titles = json.messages.map((m) => m.title);
      assert(titles.includes('اجتماع أولياء الأمور'), 'school message visible');
      assert(titles.includes('واجب إضافي في الرياضيات'), 'own class message visible');
      assert(!titles.includes('موعد امتحان اللغة العربية'), 'other class message hidden');
    });
    await check('mark message as read', async () => {
      const { json } = await api('/messages', { token: parentToken });
      const unread = json.messages.find((m) => !m.read);
      assert(unread, 'an unread message exists');
      const { status } = await api(`/messages/${unread.id}/read`, { method: 'POST', token: parentToken });
      eq(status, 200, 'status');
      const after = await api('/messages', { token: parentToken });
      eq(after.json.messages.find((m) => m.id === unread.id).read, true, 'read flag');
    });

    console.log('— events —');
    await check('teacher creates exam for own class', async () => {
      const { status, json } = await api('/events', {
        method: 'POST', token: teacherToken,
        body: { title: 'امتحان علوم', event_date: addDays(6), type: 'exam', class_id: classA },
      });
      eq(status, 201, 'status');
      assert(json.event.id, 'event id');
    });
    await check('parent sees upcoming events', async () => {
      const { json } = await api('/events/upcoming', { token: parentToken });
      assert(json.events.length >= 2, 'upcoming events');
      assert(json.events.some((e) => e.title === 'رحلة علمية إلى المتحف المصري'), 'school event visible');
    });

    console.log('— fees —');
    await check('parent sees only own children fees', async () => {
      const { json } = await api('/fees', { token: parentToken });
      assert(json.fees.length === 2, 'parent1 fees (2 children)');
      assert(json.fees.every((f) => ['أحمد وليد', 'سارة وليد'].includes(f.student_name)), 'names');
    });
    await check('partial payment updates paid_cents and status, idempotent retry', async () => {
      const key = 'verify-pay-sara-1';
      const r1 = await api(`/fees/${feeSara.id}/pay`, {
        method: 'POST', token: parentToken,
        body: { method: 'wallet', amount_cents: 150000, idempotency_key: key },
      });
      eq(r1.status, 201, 'first pay status');
      eq(r1.json.fee.paid_cents, 150000, 'paid_cents');
      eq(r1.json.fee.status, 'partial', 'status partial');
      const r2 = await api(`/fees/${feeSara.id}/pay`, {
        method: 'POST', token: parentToken,
        body: { method: 'wallet', amount_cents: 150000, idempotency_key: key },
      });
      eq(r2.status, 201, 'retry status');
      eq(r2.json.deduped, true, 'deduped');
      eq(r2.json.payment.id, r1.json.payment.id, 'same payment');
      const after = await api(`/fees?student_id=${studentsByName['سارة وليد'].id}`, { token: parentToken });
      eq(after.json.fees[0].paid_cents, 150000, 'no double charge');
    });
    await check('overpayment rejected', async () => {
      const { status } = await api(`/fees/${feeSara.id}/pay`, {
        method: 'POST', token: parentToken,
        body: { method: 'wallet', amount_cents: 99999999, idempotency_key: 'verify-overpay' },
      });
      eq(status, 400, 'status');
    });
    await check('parent cannot pay another parent child fee', async () => {
      const { status } = await api(`/fees/${feeOmar.id}/pay`, {
        method: 'POST', token: parentToken,
        body: { method: 'wallet', amount_cents: 1000, idempotency_key: 'verify-cross' },
      });
      eq(status, 403, 'status');
    });
    await check('teacher cannot pay fees', async () => {
      const { status } = await api(`/fees/${feeSara.id}/pay`, {
        method: 'POST', token: teacherToken,
        body: { method: 'wallet', amount_cents: 1000, idempotency_key: 'verify-teacher-pay' },
      });
      eq(status, 403, 'status');
    });

    console.log('— notifications —');
    await check('run-due marks due reminder sent', async () => {
      const before = await api('/notifications/mine', { token: parentToken });
      const dueBefore = before.json.notifications.filter((n) => n.status === 'sent').length;
      const { status, json } = await api('/notifications/run-due', { method: 'POST', token: adminToken });
      eq(status, 200, 'status');
      assert(json.sent >= 1, 'at least one due notification sent');
      const after = await api('/notifications/mine', { token: parentToken });
      assert(after.json.notifications.filter((n) => n.status === 'sent').length > dueBefore, 'more sent after run');
    });

    console.log('— reports & dashboard —');
    async function checkPdf(name, url, token) {
      await check(name, async () => {
        const { status, contentType, buf } = await apiRaw(url, { token });
        eq(status, 200, 'status');
        assert((contentType || '').includes('application/pdf'), `content-type ${contentType}`);
        assert(buf.slice(0, 4).toString() === '%PDF', 'PDF magic');
        assert(buf.length > 1024, `size ${buf.length}`);
      });
    }
    const today = addDays(0);
    await checkPdf('attendance PDF returns valid PDF', `/api/reports/attendance.pdf?class_id=${classA}&from=${today}&to=${today}`, adminToken);
    await checkPdf('grades PDF returns valid PDF', `/api/reports/grades.pdf?student_id=${ahmed}`, adminToken);
    await checkPdf('fees PDF returns valid PDF', `/api/reports/fees.pdf?student_id=${ahmed}`, adminToken);
    await check('parent cannot get attendance PDF', async () => {
      const { status } = await apiRaw(`/api/reports/attendance.pdf?class_id=${classA}&from=${today}&to=${today}`, { token: parentToken });
      eq(status, 403, 'status');
    });
    await check('admin dashboard counts', async () => {
      const { json } = await api('/reports/dashboard', { token: adminToken });
      eq(json.students, 6, 'students');
      eq(json.teachers, 2, 'teachers');
      eq(json.classes, 2, 'classes');
      assert(json.pending_fees_cents > 0, 'pending fees');
    });
    await check('parent dashboard counts', async () => {
      const { json } = await api('/reports/dashboard', { token: parentToken });
      eq(json.children, 2, 'children');
      assert(json.pending_fees_cents > 0, 'pending fees');
    });

    console.log('— pages & logout —');
    await check('static pages serve HTML', async () => {
      const r1 = await fetch(BASE + '/');
      assert(r1.headers.get('content-type').includes('text/html'), 'index html');
      const r2 = await fetch(BASE + '/manage');
      assert(r2.headers.get('content-type').includes('text/html'), 'manage html');
    });
    await check('logout invalidates the token', async () => {
      const { status } = await api('/auth/logout', { method: 'POST', token: parentToken });
      eq(status, 200, 'logout status');
      const after = await api('/students', { token: parentToken });
      eq(after.status, 401, 'token dead after logout');
    });
  } finally {
    proc.kill();
  }

  console.log(`\n${passed} passed, ${failed} failed.`);
  if (failed) {
    console.log('Failed checks:', failures.join(', '));
    console.log('--- server log ---');
    console.log(serverLog.slice(-3000));
    process.exit(1);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
