// School / education-centre portal API.
// Multi-tenancy: shared schema, single DB. Every tenant-scoped query
// filters school_id = req.user.school_id (see src/scope.js). Cross-tenant
// reads return 404; 403 means "in your school, but not allowed for you".
const express = require('express');
const path = require('path');
const { db, transaction, transactionImmediate } = require('./db');
const auth = require('./auth');
const scope = require('./scope');
const { seed } = require('./seed');
const { buildAttendancePdf, buildGradesPdf, buildFeesPdf } = require('./reportsPdf');

const app = express();
app.use(express.json());
// Serve the frontend files (styles.css, app.js, manage.js). Without this
// the pages load unstyled and the login button does nothing: / and /manage
// only send the HTML, the browser then asks for /styles.css etc. and gets
// 404. This was the real reason the portal looked unstyled when opened.
app.use(express.static(path.join(__dirname, '..', 'public')));

const PORT = process.env.PORT || 3000;

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function nowStr() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

// Fee display status: stored status is pending/partial/paid; a fee that
// is past due and not fully paid reads as 'overdue' (computed, not stored).
function feeView(f) {
  if (!f) return f;
  const out = { ...f };
  if (out.status !== 'paid' && out.due_date < todayStr()) out.status = 'overdue';
  return out;
}

function notify(schoolId, userId, type, refId, scheduledFor, channel = 'in_app') {
  db.prepare(
    'INSERT INTO notifications (school_id, user_id, type, ref_id, scheduled_for, status, channel) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(schoolId, userId, type, refId, scheduledFor, 'pending', channel);
}

// Parents of a class's students (user ids), for homework/exam notices.
function parentsOfClass(classId, schoolId) {
  return db.prepare(
    `SELECT DISTINCT ps.parent_user_id AS id FROM parent_students ps
     JOIN students s ON s.id = ps.student_id
     WHERE s.class_id = ? AND s.school_id = ?`
  ).all(classId, schoolId).map((r) => r.id);
}

// ---------- health ----------
app.get('/api/health', (req, res) => res.json({ ok: true }));

// ---------- auth ----------
app.post('/api/auth/login', (req, res) => {
  const { username, password, school_id } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'username and password required' });
  let users = db.prepare('SELECT * FROM users WHERE username = ? AND is_active = 1').all(username);
  if (school_id) users = users.filter((u) => u.school_id === Number(school_id));
  if (users.length === 0) return res.status(401).json({ error: 'invalid credentials' });
  if (users.length > 1) {
    return res.status(400).json({ error: 'username exists in more than one school — pass school_id' });
  }
  const user = users[0];
  if (!auth.verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'invalid credentials' });
  }
  const token = auth.createSession(user.id);
  const school = db.prepare('SELECT name FROM schools WHERE id = ?').get(user.school_id);
  res.json({
    token,
    user: { id: user.id, name: user.name, username: user.username, role: user.role, school_id: user.school_id },
    school: { id: user.school_id, name: school.name },
  });
});

app.post('/api/auth/logout', auth.authMiddleware, (req, res) => {
  const token = (req.headers.authorization || '').slice(7);
  auth.deleteSession(token);
  res.json({ ok: true });
});

// ---------- classes & students ----------
app.get('/api/classes', auth.authMiddleware, (req, res) => {
  const ids = scope.visibleClassIds(req.user);
  const classes = ids.length
    ? db.prepare(`SELECT * FROM classes WHERE school_id = ? AND id IN (${ids.map(() => '?').join(',')}) ORDER BY id`)
        .all(req.user.school_id, ...ids)
    : [];
  res.json({ classes });
});

app.get('/api/students', auth.authMiddleware, (req, res) => {
  const ids = scope.visibleStudentIds(req.user);
  let students = [];
  if (ids.length) {
    const q = ids.map(() => '?').join(',');
    students = db.prepare(
      `SELECT s.*, c.name AS class_name FROM students s JOIN classes c ON c.id = s.class_id
       WHERE s.school_id = ? AND s.id IN (${q}) ORDER BY s.class_id, s.id`
    ).all(req.user.school_id, ...ids);
  }
  if (req.query.class_id) {
    students = students.filter((s) => s.class_id === Number(req.query.class_id));
  }
  res.json({ students });
});

app.get('/api/students/:id', auth.authMiddleware, (req, res) => {
  const st = scope.scopedRow('students', req.params.id, req.user.school_id);
  if (!st) return res.status(404).json({ error: 'student not found' });
  if (!scope.visibleStudentIds(req.user).includes(st.id)) {
    return res.status(403).json({ error: 'forbidden: not your student' });
  }
  res.json({ student: st });
});

// ---------- homework ----------
app.post('/api/homework', auth.authMiddleware, auth.requirePerm('homework.create'), (req, res) => {
  const { class_id, title, description, due_date } = req.body || {};
  if (!class_id || !title || !due_date) return res.status(400).json({ error: 'class_id, title and due_date required' });
  // Action endpoints answer 403 when the teacher does not teach the
  // class (even a class in another school): the teacher is forbidden
  // from acting on it. 404 is only for a class that does not exist at
  // all. Reads of another school's records still return 404 (see
  // scope.js) so existence never leaks through a read.
  const cls = db.prepare('SELECT * FROM classes WHERE id = ?').get(class_id);
  if (!cls) return res.status(404).json({ error: 'class not found' });
  if (req.user.role === 'teacher' && !scope.teacherTeachesClass(req.user.id, class_id, req.user.school_id)) {
    return res.status(403).json({ error: 'forbidden: you do not teach this class' });
  }
  const hw = db.prepare(
    'INSERT INTO homework (school_id, class_id, teacher_id, title, description, due_date) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(req.user.school_id, class_id, req.user.id, title, description || '', due_date);
  // Notify the class's parents that homework is due.
  for (const parentId of parentsOfClass(class_id, req.user.school_id)) {
    notify(req.user.school_id, parentId, 'homework_due', hw.lastInsertRowid, due_date + 'T09:00:00');
  }
  res.status(201).json({ homework: { id: hw.lastInsertRowid, class_id, title, due_date } });
});

app.get('/api/homework', auth.authMiddleware, (req, res) => {
  const classIds = scope.visibleClassIds(req.user);
  let rows = [];
  if (classIds.length) {
    const q = classIds.map(() => '?').join(',');
    let sql = `SELECT h.*, c.name AS class_name, u.name AS teacher_name FROM homework h
               JOIN classes c ON c.id = h.class_id JOIN users u ON u.id = h.teacher_id
               WHERE h.school_id = ? AND h.class_id IN (${q})`;
    const params = [req.user.school_id, ...classIds];
    if (req.query.class_id) {
      sql += ' AND h.class_id = ?';
      params.push(Number(req.query.class_id));
    }
    rows = db.prepare(sql + ' ORDER BY h.due_date, h.id').all(...params);
  }
  // Attach each caller's submission state (parent: own children; teacher/admin: all).
  const hwIds = rows.map((r) => r.id);
  let subs = [];
  if (hwIds.length) {
    const q = hwIds.map(() => '?').join(',');
    subs = db.prepare(
      `SELECT hs.*, s.name AS student_name FROM homework_submissions hs
       JOIN students s ON s.id = hs.student_id WHERE hs.homework_id IN (${q})`
    ).all(...hwIds);
  }
  const visibleStudents = scope.visibleStudentIds(req.user);
  for (const r of rows) {
    r.submissions = subs
      .filter((s) => s.homework_id === r.id && (req.user.role !== 'parent' || visibleStudents.includes(s.student_id)));
  }
  res.json({ homework: rows });
});

// A parent submits homework for one of their own children. Re-submitting
// updates the same row (one submission per homework per student).
app.post('/api/homework/:id/submit', auth.authMiddleware, auth.requirePerm('homework.submit'), (req, res) => {
  const { student_id, content } = req.body || {};
  if (!student_id || content === undefined) return res.status(400).json({ error: 'student_id and content required' });
  const hw = scope.scopedRow('homework', req.params.id, req.user.school_id);
  if (!hw) return res.status(404).json({ error: 'homework not found' });
  if (!scope.parentOwnsStudent(req.user.id, student_id, req.user.school_id)) {
    return res.status(403).json({ error: 'forbidden: not your child' });
  }
  const st = scope.scopedRow('students', student_id, req.user.school_id);
  if (st.class_id !== hw.class_id) {
    return res.status(403).json({ error: 'forbidden: student is not in this homework class' });
  }
  const status = todayStr() > hw.due_date ? 'late' : 'submitted';
  const row = db.prepare(
    `INSERT INTO homework_submissions (homework_id, student_id, submitted_by, content, status)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(homework_id, student_id) DO UPDATE SET content = excluded.content,
       status = excluded.status, submitted_at = strftime('%Y-%m-%d %H:%M:%f', 'now')`
  ).run(hw.id, student_id, req.user.id, content, status);
  const sub = db.prepare(
    'SELECT * FROM homework_submissions WHERE homework_id = ? AND student_id = ?'
  ).get(hw.id, student_id);
  res.status(201).json({ submission: sub });
});

// Teacher adds feedback/score to a submission for their class.
app.post('/api/homework/submissions/:id/feedback', auth.authMiddleware, auth.requirePerm('grades.manage'), (req, res) => {
  const { feedback, score } = req.body || {};
  const sub = db.prepare(
    `SELECT hs.*, h.class_id, h.school_id FROM homework_submissions hs
     JOIN homework h ON h.id = hs.homework_id WHERE hs.id = ?`
  ).get(req.params.id);
  if (!sub || sub.school_id !== req.user.school_id) return res.status(404).json({ error: 'submission not found' });
  if (req.user.role === 'teacher' && !scope.teacherTeachesClass(req.user.id, sub.class_id, req.user.school_id)) {
    return res.status(403).json({ error: 'forbidden: not your class' });
  }
  db.prepare('UPDATE homework_submissions SET feedback = ?, score = ? WHERE id = ?')
    .run(feedback || '', score === undefined ? null : score, sub.id);
  res.json({ submission: db.prepare('SELECT * FROM homework_submissions WHERE id = ?').get(sub.id) });
});

// ---------- attendance ----------
app.post('/api/attendance', auth.authMiddleware, auth.requirePerm('attendance.record'), (req, res) => {
  const { class_id, date, records } = req.body || {};
  if (!class_id || !date || !Array.isArray(records) || !records.length) {
    return res.status(400).json({ error: 'class_id, date and records[] required' });
  }
  // Same 403 rule as homework creation: a teacher may not record
  // attendance for a class they do not teach, even in another school.
  const cls = db.prepare('SELECT * FROM classes WHERE id = ?').get(class_id);
  if (!cls) return res.status(404).json({ error: 'class not found' });
  if (req.user.role === 'teacher' && !scope.teacherTeachesClass(req.user.id, class_id, req.user.school_id)) {
    return res.status(403).json({ error: 'forbidden: you do not teach this class' });
  }
  const valid = new Set(['present', 'absent', 'late', 'excused']);
  const results = [];
  transaction(() => {
    for (const r of records) {
      if (!valid.has(r.status)) throw Object.assign(new Error(`invalid status ${r.status}`), { statusCode: 400 });
      const st = scope.scopedRow('students', r.student_id, req.user.school_id);
      if (!st || st.class_id !== Number(class_id)) {
        throw Object.assign(new Error(`student ${r.student_id} is not in this class`), { statusCode: 400 });
      }
      // Upsert on the UNIQUE(class_id, student_id, date) key: re-recording
      // the same day updates the row instead of duplicating it.
      const before = db.prepare(
        'SELECT id FROM attendance WHERE class_id = ? AND student_id = ? AND date = ?'
      ).get(class_id, r.student_id, date);
      db.prepare(
        `INSERT INTO attendance (school_id, class_id, student_id, date, status, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(class_id, student_id, date) DO UPDATE SET status = excluded.status,
           recorded_by = excluded.recorded_by, recorded_at = strftime('%Y-%m-%d %H:%M:%f', 'now')`
      ).run(req.user.school_id, class_id, r.student_id, date, r.status, req.user.id);
      results.push({ student_id: r.student_id, status: r.status, result: before ? 'updated' : 'created' });
    }
  });
  res.json({ results });
});

app.get('/api/attendance', auth.authMiddleware, (req, res) => {
  const { class_id, date } = req.query;
  if (!class_id || !date) return res.status(400).json({ error: 'class_id and date required' });
  const cls = scope.scopedRow('classes', class_id, req.user.school_id);
  if (!cls) return res.status(404).json({ error: 'class not found' });
  const visible = scope.visibleStudentIds(req.user);
  let rows = db.prepare(
    `SELECT a.*, s.name AS student_name FROM attendance a JOIN students s ON s.id = a.student_id
     WHERE a.school_id = ? AND a.class_id = ? AND a.date = ? ORDER BY s.name`
  ).all(req.user.school_id, class_id, date);
  if (req.user.role === 'parent') rows = rows.filter((r) => visible.includes(r.student_id));
  if (req.user.role === 'teacher' && !scope.teacherTeachesClass(req.user.id, class_id, req.user.school_id)) {
    return res.status(403).json({ error: 'forbidden: not your class' });
  }
  res.json({ attendance: rows });
});

// ---------- grades ----------
app.post('/api/grades', auth.authMiddleware, auth.requirePerm('grades.manage'), (req, res) => {
  const { student_id, subject, exam_name, term, score, max_score } = req.body || {};
  if (!student_id || !subject || !exam_name || score === undefined || max_score === undefined) {
    return res.status(400).json({ error: 'student_id, subject, exam_name, score, max_score required' });
  }
  if (Number(score) < 0 || Number(score) > Number(max_score)) {
    return res.status(400).json({ error: 'score must be between 0 and max_score' });
  }
  const st = scope.scopedRow('students', student_id, req.user.school_id);
  if (!st) return res.status(404).json({ error: 'student not found' });
  if (req.user.role === 'teacher' && !scope.teacherTeachesClass(req.user.id, st.class_id, req.user.school_id)) {
    return res.status(403).json({ error: 'forbidden: student is not in your class' });
  }
  const g = db.prepare(
    'INSERT INTO grades (school_id, student_id, subject, exam_name, term, score, max_score, recorded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(req.user.school_id, student_id, subject, exam_name, term || '', score, max_score, req.user.id);
  // Notify the student's parents that a grade was published.
  const parents = db.prepare(
    'SELECT parent_user_id FROM parent_students WHERE student_id = ?'
  ).all(student_id);
  for (const p of parents) notify(req.user.school_id, p.parent_user_id, 'grade_published', g.lastInsertRowid, nowStr());
  res.status(201).json({ grade: db.prepare('SELECT * FROM grades WHERE id = ?').get(g.lastInsertRowid) });
});

app.get('/api/grades', auth.authMiddleware, auth.requirePerm('grades.view'), (req, res) => {
  const { student_id } = req.query;
  if (!student_id) return res.status(400).json({ error: 'student_id required' });
  const st = scope.scopedRow('students', student_id, req.user.school_id);
  if (!st) return res.status(404).json({ error: 'student not found' });
  if (!scope.visibleStudentIds(req.user).includes(st.id)) {
    return res.status(403).json({ error: 'forbidden: not your student' });
  }
  const grades = db.prepare(
    `SELECT g.*, u.name AS recorded_by_name FROM grades g JOIN users u ON u.id = g.recorded_by
     WHERE g.school_id = ? AND g.student_id = ? ORDER BY g.recorded_at DESC`
  ).all(req.user.school_id, student_id);
  res.json({ grades });
});

// ---------- messages ----------
app.post('/api/messages', auth.authMiddleware, auth.requirePerm('messages.send'), (req, res) => {
  const { audience, target_class_id, target_student_id, title, body } = req.body || {};
  if (!audience || !title) return res.status(400).json({ error: 'audience and title required' });
  if (!['class', 'school', 'student'].includes(audience)) return res.status(400).json({ error: 'invalid audience' });
  if (audience === 'class') {
    const cls = scope.scopedRow('classes', target_class_id, req.user.school_id);
    if (!cls) return res.status(404).json({ error: 'class not found' });
    if (req.user.role === 'teacher' && !scope.teacherTeachesClass(req.user.id, target_class_id, req.user.school_id)) {
      return res.status(403).json({ error: 'forbidden: not your class' });
    }
  }
  if (audience === 'student') {
    const st = scope.scopedRow('students', target_student_id, req.user.school_id);
    if (!st) return res.status(404).json({ error: 'student not found' });
    if (req.user.role === 'teacher' && !scope.teacherTeachesClass(req.user.id, st.class_id, req.user.school_id)) {
      return res.status(403).json({ error: 'forbidden: student is not in your class' });
    }
  }
  const m = db.prepare(
    'INSERT INTO messages (school_id, sender_id, audience, target_class_id, target_student_id, title, body) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(req.user.school_id, req.user.id, audience, target_class_id || null, target_student_id || null, title, body || '');
  res.status(201).json({ message: db.prepare('SELECT * FROM messages WHERE id = ?').get(m.lastInsertRowid) });
});

// Feed scoped to the caller: school-wide + their classes' messages +
// messages targeted at their children. Never another class's messages.
app.get('/api/messages', auth.authMiddleware, auth.requirePerm('messages.view'), (req, res) => {
  const classIds = scope.visibleClassIds(req.user);
  const studentIds = scope.visibleStudentIds(req.user);
  const all = db.prepare(
    `SELECT m.*, u.name AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id
     WHERE m.school_id = ? ORDER BY m.created_at DESC, m.id DESC`
  ).all(req.user.school_id);
  const mine = all.filter((m) => {
    if (m.audience === 'school') return true;
    if (m.audience === 'class') return classIds.includes(m.target_class_id);
    return studentIds.includes(m.target_student_id);
  });
  const readIds = new Set(
    db.prepare('SELECT message_id FROM message_reads WHERE user_id = ?').all(req.user.id).map((r) => r.message_id)
  );
  res.json({ messages: mine.map((m) => ({ ...m, read: readIds.has(m.id) })) });
});

app.post('/api/messages/:id/read', auth.authMiddleware, auth.requirePerm('messages.view'), (req, res) => {
  const m = scope.scopedRow('messages', req.params.id, req.user.school_id);
  if (!m) return res.status(404).json({ error: 'message not found' });
  const classIds = scope.visibleClassIds(req.user);
  const studentIds = scope.visibleStudentIds(req.user);
  const visible = m.audience === 'school'
    || (m.audience === 'class' && classIds.includes(m.target_class_id))
    || (m.audience === 'student' && studentIds.includes(m.target_student_id));
  if (!visible) return res.status(404).json({ error: 'message not found' });
  db.prepare('INSERT OR IGNORE INTO message_reads (message_id, user_id) VALUES (?, ?)')
    .run(m.id, req.user.id);
  res.json({ ok: true });
});

// ---------- events ----------
app.post('/api/events', auth.authMiddleware, auth.requirePerm('events.manage'), (req, res) => {
  const { title, description, event_date, type, class_id } = req.body || {};
  if (!title || !event_date || !type) return res.status(400).json({ error: 'title, event_date and type required' });
  if (!['event', 'exam'].includes(type)) return res.status(400).json({ error: 'invalid type' });
  if (class_id) {
    const cls = scope.scopedRow('classes', class_id, req.user.school_id);
    if (!cls) return res.status(404).json({ error: 'class not found' });
    if (req.user.role === 'teacher' && !scope.teacherTeachesClass(req.user.id, class_id, req.user.school_id)) {
      return res.status(403).json({ error: 'forbidden: not your class' });
    }
  }
  const ev = db.prepare(
    'INSERT INTO events (school_id, title, description, event_date, type, class_id) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(req.user.school_id, title, description || '', event_date, type, class_id || null);
  // Exams: remind the class's parents the day before.
  if (type === 'exam' && class_id) {
    const d = new Date(event_date.slice(0, 10) + 'T00:00:00');
    d.setDate(d.getDate() - 1);
    const dayBefore = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T09:00:00`;
    for (const parentId of parentsOfClass(class_id, req.user.school_id)) {
      notify(req.user.school_id, parentId, 'exam_reminder', ev.lastInsertRowid, dayBefore);
    }
  }
  res.status(201).json({ event: db.prepare('SELECT * FROM events WHERE id = ?').get(ev.lastInsertRowid) });
});

app.get('/api/events', auth.authMiddleware, (req, res) => {
  const { from, to } = req.query;
  const classIds = scope.visibleClassIds(req.user);
  let events = db.prepare(
    `SELECT e.*, c.name AS class_name FROM events e LEFT JOIN classes c ON c.id = e.class_id
     WHERE e.school_id = ? ORDER BY e.event_date, e.id`
  ).all(req.user.school_id);
  events = events.filter((e) => !e.class_id || classIds.includes(e.class_id));
  if (from) events = events.filter((e) => e.event_date.slice(0, 10) >= from);
  if (to) events = events.filter((e) => e.event_date.slice(0, 10) <= to);
  res.json({ events });
});

app.get('/api/events/upcoming', auth.authMiddleware, (req, res) => {
  const classIds = scope.visibleClassIds(req.user);
  const from = todayStr();
  const to = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  let events = db.prepare(
    `SELECT e.*, c.name AS class_name FROM events e LEFT JOIN classes c ON c.id = e.class_id
     WHERE e.school_id = ? AND substr(e.event_date, 1, 10) BETWEEN ? AND ?
     ORDER BY e.event_date, e.id`
  ).all(req.user.school_id, from, to);
  events = events.filter((e) => !e.class_id || classIds.includes(e.class_id));
  res.json({ events });
});

// ---------- fees & payments (ledger only — no real gateway) ----------
app.get('/api/fees', auth.authMiddleware, auth.requirePerm('fees.view'), (req, res) => {
  const { student_id } = req.query;
  let fees;
  if (req.user.role === 'parent') {
    const ids = scope.visibleStudentIds(req.user);
    if (!ids.length) return res.json({ fees: [] });
    const q = ids.map(() => '?').join(',');
    fees = db.prepare(
      `SELECT f.*, s.name AS student_name FROM fees f JOIN students s ON s.id = f.student_id
       WHERE f.school_id = ? AND f.student_id IN (${q}) ORDER BY f.due_date, f.id`
    ).all(req.user.school_id, ...ids);
  } else {
    fees = db.prepare(
      `SELECT f.*, s.name AS student_name FROM fees f JOIN students s ON s.id = f.student_id
       WHERE f.school_id = ? ORDER BY f.due_date, f.id`
    ).all(req.user.school_id);
  }
  if (student_id) fees = fees.filter((f) => f.student_id === Number(student_id));
  res.json({ fees: fees.map(feeView) });
});

// Parent pays a fee for their own child. Partial payments allowed; a
// retry with the same idempotency key returns the original payment.
app.post('/api/fees/:id/pay', auth.authMiddleware, auth.requirePerm('fees.pay'), (req, res) => {
  const { method, amount_cents, idempotency_key } = req.body || {};
  if (!method || !amount_cents || !idempotency_key) {
    return res.status(400).json({ error: 'method, amount_cents and idempotency_key required' });
  }
  if (!['wallet', 'card', 'cash'].includes(method)) return res.status(400).json({ error: 'invalid method' });
  if (Number(amount_cents) <= 0) return res.status(400).json({ error: 'amount must be positive' });
  const fee = scope.scopedRow('fees', req.params.id, req.user.school_id);
  if (!fee) return res.status(404).json({ error: 'fee not found' });
  if (req.user.role === 'parent' && !scope.parentOwnsStudent(req.user.id, fee.student_id, req.user.school_id)) {
    return res.status(403).json({ error: 'forbidden: not your child' });
  }
  const result = transactionImmediate(() => {
    const existing = db.prepare('SELECT * FROM payments WHERE idempotency_key = ?').get(idempotency_key);
    if (existing) return { payment: existing, deduped: true };
    const current = db.prepare('SELECT * FROM fees WHERE id = ?').get(fee.id);
    if (current.status === 'paid') throw Object.assign(new Error('fee already paid'), { statusCode: 400 });
    if (Number(amount_cents) + current.paid_cents > current.amount_cents) {
      throw Object.assign(new Error('amount exceeds remaining balance'), { statusCode: 400 });
    }
    const p = db.prepare(
      "INSERT INTO payments (fee_id, amount_cents, method, status, idempotency_key, paid_at) VALUES (?, ?, ?, 'paid', ?, ?)"
    ).run(fee.id, amount_cents, method, idempotency_key, nowStr());
    const newPaid = current.paid_cents + Number(amount_cents);
    const newStatus = newPaid >= current.amount_cents ? 'paid' : 'partial';
    db.prepare('UPDATE fees SET paid_cents = ?, status = ? WHERE id = ?').run(newPaid, newStatus, fee.id);
    return { payment: db.prepare('SELECT * FROM payments WHERE id = ?').get(p.lastInsertRowid), deduped: false };
  });
  res.status(201).json({ ...result, fee: feeView(db.prepare('SELECT * FROM fees WHERE id = ?').get(fee.id)) });
});

// ---------- notifications ----------
app.post('/api/notifications/run-due', auth.authMiddleware, auth.requirePerm('events.manage'), (req, res) => {
  const due = db.prepare(
    "SELECT * FROM notifications WHERE school_id = ? AND status = 'pending' AND scheduled_for <= ?"
  ).all(req.user.school_id, nowStr());
  for (const n of due) {
    // Stub provider: no real SMS/WhatsApp is ever sent. in_app is
    // delivered inside the portal; sms/whatsapp are only logged.
    const note = n.channel === 'in_app'
      ? 'delivered in-app'
      : 'stub: logged, no real SMS sent';
    db.prepare("UPDATE notifications SET status = 'sent', sent_at = ?, provider_note = ? WHERE id = ?")
      .run(nowStr(), note, n.id);
  }
  res.json({ sent: due.length });
});

app.get('/api/notifications/mine', auth.authMiddleware, (req, res) => {
  const rows = db.prepare(
    "SELECT * FROM notifications WHERE school_id = ? AND user_id = ? ORDER BY scheduled_for DESC, id DESC"
  ).all(req.user.school_id, req.user.id);
  res.json({ notifications: rows });
});

// ---------- dashboard ----------
app.get('/api/reports/dashboard', auth.authMiddleware, auth.requirePerm('reports.view'), (req, res) => {
  const today = todayStr();
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  if (req.user.role === 'admin') {
    const students = db.prepare('SELECT COUNT(*) AS n FROM students WHERE school_id = ?').get(req.user.school_id).n;
    const teachers = db.prepare("SELECT COUNT(*) AS n FROM users WHERE school_id = ? AND role = 'teacher'").get(req.user.school_id).n;
    const classes = db.prepare('SELECT COUNT(*) AS n FROM classes WHERE school_id = ?').get(req.user.school_id).n;
    const att = db.prepare(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN status IN ('present','late') THEN 1 ELSE 0 END) AS attended
       FROM attendance WHERE school_id = ? AND date = ?`
    ).get(req.user.school_id, today);
    const pendingFees = db.prepare(
      "SELECT COALESCE(SUM(amount_cents - paid_cents), 0) AS total FROM fees WHERE school_id = ? AND status != 'paid'"
    ).get(req.user.school_id).total;
    const upcoming = db.prepare(
      'SELECT COUNT(*) AS n FROM events WHERE school_id = ? AND substr(event_date, 1, 10) BETWEEN ? AND ?'
    ).get(req.user.school_id, today, nextWeek).n;
    const openHw = db.prepare(
      'SELECT COUNT(*) AS n FROM homework WHERE school_id = ? AND due_date >= ?'
    ).get(req.user.school_id, today).n;
    return res.json({
      role: 'admin', students, teachers, classes,
      attendance_today: { total: att.total, attended: att.attended || 0 },
      pending_fees_cents: pendingFees, upcoming_events: upcoming, open_homework: openHw,
    });
  }
  if (req.user.role === 'teacher') {
    const classIds = scope.teacherClassIds(req.user.id, req.user.school_id);
    const recorded = classIds.length
      ? db.prepare(`SELECT COUNT(*) AS n FROM attendance WHERE school_id = ? AND date = ? AND class_id IN (${classIds.map(() => '?').join(',')})`)
          .get(req.user.school_id, today, ...classIds).n
      : 0;
    const ungraded = classIds.length
      ? db.prepare(
          `SELECT COUNT(*) AS n FROM homework_submissions hs JOIN homework h ON h.id = hs.homework_id
           WHERE h.school_id = ? AND h.class_id IN (${classIds.map(() => '?').join(',')}) AND hs.score IS NULL`
        ).get(req.user.school_id, ...classIds).n
      : 0;
    const upcoming = db.prepare(
      `SELECT COUNT(*) AS n FROM events WHERE school_id = ? AND substr(event_date, 1, 10) BETWEEN ? AND ?
       AND (class_id IS NULL OR class_id IN (${classIds.length ? classIds.map(() => '?').join(',') : 'NULL'}))`
    ).get(req.user.school_id, today, nextWeek, ...classIds).n;
    return res.json({
      role: 'teacher', classes: classIds.length, attendance_recorded_today: recorded,
      ungraded_submissions: ungraded, upcoming_events: upcoming,
    });
  }
  // parent
  const childIds = scope.visibleStudentIds(req.user);
  const pendingFees = childIds.length
    ? db.prepare(
        `SELECT COALESCE(SUM(amount_cents - paid_cents), 0) AS total FROM fees
         WHERE school_id = ? AND student_id IN (${childIds.map(() => '?').join(',')}) AND status != 'paid'`
      ).get(req.user.school_id, ...childIds).total
    : 0;
  const unsubmitted = childIds.length
    ? db.prepare(
        `SELECT COUNT(*) AS n FROM homework h
         WHERE h.school_id = ? AND h.due_date >= ?
         AND h.class_id IN (SELECT class_id FROM students WHERE id IN (${childIds.map(() => '?').join(',')}))
         AND NOT EXISTS (SELECT 1 FROM homework_submissions hs WHERE hs.homework_id = h.id AND hs.student_id IN (${childIds.map(() => '?').join(',')}))`
      ).get(req.user.school_id, today, ...childIds, ...childIds).n
    : 0;
  const upcoming = db.prepare(
    'SELECT COUNT(*) AS n FROM events WHERE school_id = ? AND substr(event_date, 1, 10) BETWEEN ? AND ?'
  ).get(req.user.school_id, today, nextWeek).n;
  res.json({
    role: 'parent', children: childIds.length, pending_fees_cents: pendingFees,
    unsubmitted_homework: unsubmitted, upcoming_events: upcoming,
  });
});

// ---------- PDF reports ----------
app.get('/api/reports/attendance.pdf', auth.authMiddleware, auth.requirePerm('reports.view'), async (req, res, next) => {
  try {
    const { class_id, from, to } = req.query;
    if (!class_id || !from || !to) return res.status(400).json({ error: 'class_id, from and to required' });
    const cls = scope.scopedRow('classes', class_id, req.user.school_id);
    if (!cls) return res.status(404).json({ error: 'class not found' });
    if (req.user.role === 'teacher' && !scope.teacherTeachesClass(req.user.id, class_id, req.user.school_id)) {
      return res.status(403).json({ error: 'forbidden: not your class' });
    }
    if (req.user.role === 'parent') return res.status(403).json({ error: 'forbidden: parents use the dashboard' });
    const rows = db.prepare(
      `SELECT a.date, a.status, s.name AS student FROM attendance a JOIN students s ON s.id = a.student_id
       WHERE a.school_id = ? AND a.class_id = ? AND a.date BETWEEN ? AND ? ORDER BY a.date, s.name`
    ).all(req.user.school_id, class_id, from, to);
    const school = db.prepare('SELECT * FROM schools WHERE id = ?').get(req.user.school_id);
    const pdf = await buildAttendancePdf({ school, className: cls.name, from, to, rows });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="attendance-${class_id}.pdf"`);
    res.send(pdf);
  } catch (e) { next(e); }
});

app.get('/api/reports/grades.pdf', auth.authMiddleware, auth.requirePerm('reports.view'), async (req, res, next) => {
  try {
    const { student_id } = req.query;
    if (!student_id) return res.status(400).json({ error: 'student_id required' });
    const st = scope.scopedRow('students', student_id, req.user.school_id);
    if (!st) return res.status(404).json({ error: 'student not found' });
    if (!scope.visibleStudentIds(req.user).includes(st.id)) {
      return res.status(403).json({ error: 'forbidden: not your student' });
    }
    const grades = db.prepare(
      'SELECT * FROM grades WHERE school_id = ? AND student_id = ? ORDER BY recorded_at DESC'
    ).all(req.user.school_id, student_id);
    const school = db.prepare('SELECT * FROM schools WHERE id = ?').get(req.user.school_id);
    const cls = db.prepare('SELECT name FROM classes WHERE id = ?').get(st.class_id);
    const pdf = await buildGradesPdf({ school, student: { ...st, class_name: cls ? cls.name : '' }, grades });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="grades-${student_id}.pdf"`);
    res.send(pdf);
  } catch (e) { next(e); }
});

app.get('/api/reports/fees.pdf', auth.authMiddleware, auth.requirePerm('reports.view'), async (req, res, next) => {
  try {
    const { student_id } = req.query;
    if (!student_id) return res.status(400).json({ error: 'student_id required' });
    const st = scope.scopedRow('students', student_id, req.user.school_id);
    if (!st) return res.status(404).json({ error: 'student not found' });
    if (req.user.role === 'parent' && !scope.parentOwnsStudent(req.user.id, student_id, req.user.school_id)) {
      return res.status(403).json({ error: 'forbidden: not your child' });
    }
    if (req.user.role === 'teacher') return res.status(403).json({ error: 'forbidden: fees are not for teachers' });
    const fees = db.prepare(
      'SELECT * FROM fees WHERE school_id = ? AND student_id = ? ORDER BY due_date, id'
    ).all(req.user.school_id, student_id).map(feeView);
    const school = db.prepare('SELECT * FROM schools WHERE id = ?').get(req.user.school_id);
    const cls = db.prepare('SELECT name FROM classes WHERE id = ?').get(st.class_id);
    const pdf = await buildFeesPdf({ school, student: { ...st, class_name: cls ? cls.name : '' }, fees });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="fees-${student_id}.pdf"`);
    res.send(pdf);
  } catch (e) { next(e); }
});

// ---------- static pages ----------
app.get('/', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));
app.get('/manage', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'manage.html')));

// ---------- errors ----------
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.statusCode || 500).json({ error: err.message || 'internal error' });
});

// ---------- start ----------
const summary = seed();
if (require.main === module) {
  app.listen(PORT, () => {
    if (summary) {
      console.log(`Seeded 2 schools, 3 classes, 8 students, 9 users, 3 homework items.`);
    }
    console.log(`School portal running on http://localhost:${PORT} — manage: /manage`);
  });
}

module.exports = { app };
