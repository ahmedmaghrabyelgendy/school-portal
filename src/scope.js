// Multi-tenancy helpers. Shared schema, single DB: every tenant-scoped
// table carries school_id, and EVERY query on those tables filters
// school_id = req.user.school_id. These helpers are the single place
// that rule lives, so no endpoint can forget it.
//
// Cross-tenant reads return 404 (never 403 with a leak — a 403 would
// confirm another school's record exists). 403 is reserved for "the
// record is in your school, but your role/relation does not allow this".
const { db } = require('./db');

// Load a row by id from a tenant-scoped table. Returns the row, or null
// when it does not exist IN THE CALLER'S SCHOOL (same answer either way
// — the caller can never tell which).
function scopedRow(table, id, schoolId) {
  return db.prepare(`SELECT * FROM ${table} WHERE id = ? AND school_id = ?`).get(id, schoolId) || null;
}

// IDs of the students a parent may act for (in the parent's school).
function parentStudentIds(userId, schoolId) {
  return db.prepare(
    `SELECT s.id FROM parent_students ps JOIN students s ON s.id = ps.student_id
     WHERE ps.parent_user_id = ? AND s.school_id = ? ORDER BY s.id`
  ).all(userId, schoolId).map((r) => r.id);
}

// Does this parent act for this student (same school, linked)?
function parentOwnsStudent(userId, studentId, schoolId) {
  return !!db.prepare(
    `SELECT 1 FROM parent_students ps JOIN students s ON s.id = ps.student_id
     WHERE ps.parent_user_id = ? AND ps.student_id = ? AND s.school_id = ?`
  ).get(userId, studentId, schoolId);
}

// IDs of the classes a teacher teaches (teacher_classes rows) or is
// homeroom teacher of, in the teacher's school.
function teacherClassIds(userId, schoolId) {
  const rows = db.prepare(
    `SELECT class_id FROM teacher_classes tc JOIN classes c ON c.id = tc.class_id
     WHERE tc.teacher_id = ? AND c.school_id = ?
     UNION
     SELECT id FROM classes WHERE teacher_id = ? AND school_id = ?`
  ).all(userId, schoolId, userId, schoolId);
  return rows.map((r) => r.class_id);
}

function teacherTeachesClass(userId, classId, schoolId) {
  return teacherClassIds(userId, schoolId).includes(Number(classId));
}

// Class IDs of a parent's linked children (in the parent's school).
function parentClassIds(userId, schoolId) {
  return db.prepare(
    `SELECT DISTINCT s.class_id FROM parent_students ps
     JOIN students s ON s.id = ps.student_id
     WHERE ps.parent_user_id = ? AND s.school_id = ?`
  ).all(userId, schoolId).map((r) => r.class_id);
}

// Classes visible to the caller: admin = whole school; teacher = own
// classes; parent = children's classes.
function visibleClassIds(user) {
  if (user.role === 'admin') {
    return db.prepare('SELECT id FROM classes WHERE school_id = ? ORDER BY id')
      .all(user.school_id).map((r) => r.id);
  }
  if (user.role === 'teacher') return teacherClassIds(user.id, user.school_id);
  return parentClassIds(user.id, user.school_id);
}

// Students visible to the caller (ids). Admin = whole school; teacher =
// students in own classes; parent = linked children only.
function visibleStudentIds(user) {
  if (user.role === 'admin') {
    return db.prepare('SELECT id FROM students WHERE school_id = ? ORDER BY id')
      .all(user.school_id).map((r) => r.id);
  }
  if (user.role === 'teacher') {
    const classes = teacherClassIds(user.id, user.school_id);
    if (!classes.length) return [];
    const q = classes.map(() => '?').join(',');
    return db.prepare(`SELECT id FROM students WHERE school_id = ? AND class_id IN (${q}) ORDER BY id`)
      .all(user.school_id, ...classes).map((r) => r.id);
  }
  return parentStudentIds(user.id, user.school_id);
}

module.exports = {
  scopedRow, parentStudentIds, parentOwnsStudent, teacherClassIds,
  teacherTeachesClass, parentClassIds, visibleClassIds, visibleStudentIds,
};
