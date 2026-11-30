// Seed data (runs once, when the schools table is empty). Dates are
// relative to today so the demo always works: attendance is today,
// one homework is already overdue (to exercise late submissions), one
// fee is already past due (to exercise the overdue display).
const { db, transaction } = require('./db');
const { hashPassword } = require('./auth');

function fmtDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDays(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return fmtDate(d);
}
function today() { return fmtDate(new Date()); }

const PERMISSIONS = [
  ['homework.create', 'إنشاء واجب'], ['homework.submit', 'تسليم واجب'],
  ['attendance.record', 'تسجيل حضور'], ['grades.manage', 'إدخال درجات'],
  ['grades.view', 'عرض درجات'], ['messages.send', 'إرسال رسالة'],
  ['messages.view', 'عرض الرسائل'], ['events.manage', 'إدارة الفعاليات'],
  ['fees.manage', 'إدارة المصروفات'], ['fees.view', 'عرض المصروفات'],
  ['fees.pay', 'دفع المصروفات'], ['reports.view', 'عرض التقارير'],
];
const ROLE_PERMS = {
  admin: PERMISSIONS.map(([c]) => c),
  teacher: ['homework.create', 'attendance.record', 'grades.manage', 'grades.view',
    'messages.send', 'messages.view', 'events.manage', 'reports.view'],
  parent: ['homework.submit', 'grades.view', 'messages.view', 'fees.view', 'fees.pay', 'reports.view'],
};

function seed() {
  if (db.prepare('SELECT COUNT(*) AS n FROM schools').get().n > 0) return null;

  const summary = {};
  transaction(() => {
    for (const [code, desc] of PERMISSIONS) {
      db.prepare('INSERT INTO permissions (code, description) VALUES (?, ?)').run(code, desc);
    }
    for (const [role, codes] of Object.entries(ROLE_PERMS)) {
      for (const code of codes) {
        db.prepare('INSERT INTO role_permissions (role, permission_code) VALUES (?, ?)').run(role, code);
      }
    }

    const user = (schoolId, name, username, password, role) => db.prepare(
      'INSERT INTO users (school_id, name, username, password_hash, role) VALUES (?, ?, ?, ?, ?)'
    ).run(schoolId, name, username, hashPassword(password), role).lastInsertRowid;

    // ---- School 1: مدرسة النور الابتدائية ----
    const s1 = db.prepare("INSERT INTO schools (name, address, phone) VALUES ('مدرسة النور الابتدائية', 'المعادي، القاهرة', '01012345678')").run().lastInsertRowid;
    const admin1 = user(s1, 'مدير المدرسة', 'admin', '1234', 'admin');
    const t1 = user(s1, 'أ. سارة أحمد', 'teacher', '2222', 'teacher');
    const t2 = user(s1, 'أ. محمد علي', 'teacher2', '2222', 'teacher');
    const p1 = user(s1, 'وليد حسن', 'parent', '1111', 'parent');
    const p2 = user(s1, 'منى عبد الله', 'parent2', '1111', 'parent');
    const p3 = user(s1, 'خالد سعيد', 'parent3', '1111', 'parent');

    const classA = db.prepare(
      "INSERT INTO classes (school_id, name, grade_level, teacher_id) VALUES (?, 'الصف الثالث الابتدائي — أ', 'الثالث الابتدائي', ?)"
    ).run(s1, t1).lastInsertRowid;
    const classB = db.prepare(
      "INSERT INTO classes (school_id, name, grade_level, teacher_id) VALUES (?, 'الصف الرابع الابتدائي — ب', 'الرابع الابتدائي', ?)"
    ).run(s1, t2).lastInsertRowid;
    db.prepare('INSERT INTO teacher_classes (teacher_id, class_id, subject) VALUES (?, ?, ?)').run(t1, classA, 'رياضيات');
    db.prepare('INSERT INTO teacher_classes (teacher_id, class_id, subject) VALUES (?, ?, ?)').run(t2, classB, 'لغة عربية');

    const student = (classId, name, phone) => db.prepare(
      'INSERT INTO students (school_id, class_id, name, guardian_phone) VALUES (?, ?, ?, ?)'
    ).run(s1, classId, name, phone).lastInsertRowid;
    const stAhmed = student(classA, 'أحمد وليد', '01011111111');
    const stSara = student(classA, 'سارة وليد', '01011111111');
    const stOmar = student(classA, 'عمر منى', '01022222222');
    const stLaila = student(classB, 'ليلى منى', '01022222222');
    const stYoussef = student(classB, 'يوسف خالد', '01033333333');
    const stMariam = student(classB, 'مريم أحمد', '01044444444'); // no parent account yet
    const link = (parent, studentId) => db.prepare(
      'INSERT INTO parent_students (parent_user_id, student_id) VALUES (?, ?)'
    ).run(parent, studentId);
    link(p1, stAhmed); link(p1, stSara);
    link(p2, stOmar); link(p2, stLaila);
    link(p3, stYoussef);

    const hw1 = db.prepare(
      "INSERT INTO homework (school_id, class_id, teacher_id, title, description, due_date) VALUES (?, ?, ?, 'تدريبات رياضيات', 'حل التدريبات من صفحة 12 إلى 15', ?)"
    ).run(s1, classA, t1, addDays(3)).lastInsertRowid;
    const hw2 = db.prepare(
      "INSERT INTO homework (school_id, class_id, teacher_id, title, description, due_date) VALUES (?, ?, ?, 'قراءة درس النيل', 'قراءة الدرس وكتابة ملخص من 5 أسطر', ?)"
    ).run(s1, classB, t2, addDays(-1)).lastInsertRowid;
    db.prepare(
      "INSERT INTO homework_submissions (homework_id, student_id, submitted_by, content, status) VALUES (?, ?, ?, 'تم حل التدريبات', 'submitted')"
    ).run(hw1, stAhmed, p1);

    const att = (classId, studentId, status, by) => db.prepare(
      'INSERT INTO attendance (school_id, class_id, student_id, date, status, recorded_by) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(s1, classId, studentId, today(), status, by);
    att(classA, stAhmed, 'present', t1);
    att(classA, stSara, 'present', t1);
    att(classA, stOmar, 'late', t1);

    const grade = (studentId, subject, exam, term, score, max, by) => db.prepare(
      'INSERT INTO grades (school_id, student_id, subject, exam_name, term, score, max_score, recorded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(s1, studentId, subject, exam, term, score, max, by).lastInsertRowid;
    const g1 = grade(stAhmed, 'رياضيات', 'اختبار شهري', 'الترم الأول', 18, 20, t1);
    grade(stSara, 'رياضيات', 'اختبار شهري', 'الترم الأول', 15, 20, t1);

    const ev1 = db.prepare(
      "INSERT INTO events (school_id, title, description, event_date, type) VALUES (?, 'رحلة علمية إلى المتحف المصري', 'رحلة لجميع الصفوف', ?, 'event')"
    ).run(s1, addDays(5)).lastInsertRowid;
    const exam1 = db.prepare(
      "INSERT INTO events (school_id, title, description, event_date, type, class_id) VALUES (?, 'امتحان رياضيات', 'امتحان الشهر للصف الثالث', ?, 'exam', ?)"
    ).run(s1, addDays(7), classA).lastInsertRowid;

    const fee = (studentId, title, amount, paid, status, due) => db.prepare(
      'INSERT INTO fees (school_id, student_id, title, amount_cents, paid_cents, due_date, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(s1, studentId, title, amount, paid, due, status).lastInsertRowid;
    const feeAhmed = fee(stAhmed, 'مصروفات الترم الأول', 500000, 500000, 'paid', addDays(30));
    const feeSara = fee(stSara, 'مصروفات الترم الأول', 500000, 0, 'pending', addDays(30));
    const feeOmar = fee(stOmar, 'مصروفات الترم الأول', 500000, 200000, 'partial', addDays(-1));
    db.prepare(
      "INSERT INTO payments (fee_id, amount_cents, method, status, idempotency_key, paid_at) VALUES (?, 500000, 'wallet', 'paid', 'seed-pay-ahmed', ?)"
    ).run(feeAhmed, new Date().toISOString().slice(0, 19).replace('T', ' '));
    db.prepare(
      "INSERT INTO payments (fee_id, amount_cents, method, status, idempotency_key, paid_at) VALUES (?, 200000, 'cash', 'paid', 'seed-pay-omar', ?)"
    ).run(feeOmar, new Date().toISOString().slice(0, 19).replace('T', ' '));

    const msg = (sender, audience, targetClass, targetStudent, title, body) => db.prepare(
      'INSERT INTO messages (school_id, sender_id, audience, target_class_id, target_student_id, title, body) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(s1, sender, audience, targetClass, targetStudent, title, body).lastInsertRowid;
    msg(admin1, 'school', null, null, 'اجتماع أولياء الأمور', 'اجتماع أولياء الأمور يوم الخميس القادم الساعة 6 مساء');
    msg(t1, 'class', classA, null, 'واجب إضافي في الرياضيات', 'يرجى مراجعة جدول الضرب قبل يوم الأحد');
    msg(t2, 'class', classB, null, 'موعد امتحان اللغة العربية', 'امتحان اللغة العربية يوم الثلاثاء القادم');

    // One due notification (for the run-due check) + one future one.
    db.prepare(
      "INSERT INTO notifications (school_id, user_id, type, ref_id, scheduled_for, status, channel) VALUES (?, ?, 'grade_published', ?, ?, 'pending', 'in_app')"
    ).run(s1, p1, g1, addDays(-1) + 'T09:00:00');
    db.prepare(
      "INSERT INTO notifications (school_id, user_id, type, ref_id, scheduled_for, status, channel) VALUES (?, ?, 'exam_reminder', ?, ?, 'pending', 'in_app')"
    ).run(s1, p1, exam1, addDays(6) + 'T09:00:00');

    // ---- School 2: سنتر التفوق التعليمي ----
    const s2 = db.prepare("INSERT INTO schools (name, address, phone) VALUES ('سنتر التفوق التعليمي', 'مدينة نصر، القاهرة', '01098765432')").run().lastInsertRowid;
    const admin2 = user(s2, 'مدير السنتر', 'admin2', '1234', 'admin');
    const t3 = user(s2, 'أ. هاني محمود', 'teacher3', '2222', 'teacher');
    const p4 = user(s2, 'أحمد سالم', 'parent4', '1111', 'parent');
    const classC = db.prepare(
      "INSERT INTO classes (school_id, name, grade_level, teacher_id) VALUES (?, 'مجموعة الرياضيات — مسائي', 'إعدادي', ?)"
    ).run(s2, t3).lastInsertRowid;
    db.prepare('INSERT INTO teacher_classes (teacher_id, class_id, subject) VALUES (?, ?, ?)').run(t3, classC, 'رياضيات');
    const stKarim = db.prepare(
      'INSERT INTO students (school_id, class_id, name, guardian_phone) VALUES (?, ?, ?, ?)'
    ).run(s2, classC, 'كريم أحمد', '01055555555').lastInsertRowid;
    const stNoor = db.prepare(
      'INSERT INTO students (school_id, class_id, name, guardian_phone) VALUES (?, ?, ?, ?)'
    ).run(s2, classC, 'نور أحمد', '01055555555').lastInsertRowid;
    link(p4, stKarim); link(p4, stNoor);
    db.prepare(
      "INSERT INTO homework (school_id, class_id, teacher_id, title, description, due_date) VALUES (?, ?, ?, 'مراجعة الجبر', 'مراجعة الفصل الأول', ?)"
    ).run(s2, classC, t3, addDays(2));

    summary.schools = 2;
    summary.school1 = { classes: 2, students: 6, users: 6 };
    summary.school2 = { classes: 1, students: 2, users: 3 };
    summary.homeworkSeed = { hw1, hw2, feeSara, feeOmar };
  });

  return summary;
}

if (require.main === module) {
  const s = seed();
  console.log(s ? 'Seeded: ' + JSON.stringify(s) : 'Already seeded.');
}

module.exports = { seed };
