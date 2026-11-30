// Admin/teacher console: dashboard, classes, homework, attendance,
// grades, messages, events, fees, PDF reports, run reminders.
const $ = (id) => document.getElementById(id);
const API = '/api';
let token = localStorage.getItem('school_token') || '';
let role = '';
let classes = [];
let students = [];

const fmt = (cents) => `${Math.round(cents / 100)} جنيه`;
const FEE_STATUS = { pending: 'مستحق', paid: 'مدفوع', partial: 'مدفوع جزئيا', overdue: 'متأخر' };

async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function login() {
  try {
    const { token: t, user, school } = await api('/auth/login', {
      method: 'POST',
      body: { username: $('username').value.trim(), password: $('password').value },
    });
    token = t;
    localStorage.setItem('school_token', token);
    role = user.role;
    $('schoolName').textContent = school.name;
    $('userName').textContent = user.name;
    $('userRole').textContent = role === 'admin' ? 'أدمن' : 'معلم';
    $('loginCard').classList.add('hidden');
    $('app').classList.remove('hidden');
    $('loginErr').textContent = '';
    await loadAll();
  } catch (e) { $('loginErr').textContent = e.message; }
}

async function loadAll() {
  const [cls, stu] = await Promise.all([api('/classes'), api('/students')]);
  classes = cls.classes;
  students = stu.students;
  const opts = (list, label) => list.map((x) => `<option value="${x.id}">${esc(x.name)}${label ? ` — ${esc(label(x))}` : ''}</option>`).join('');
  $('hwClass').innerHTML = opts(classes);
  $('attClass').innerHTML = opts(classes);
  $('msgClass').innerHTML = opts(classes);
  $('evClass').innerHTML = '<option value="">— عام —</option>' + opts(classes);
  $('repClass').innerHTML = opts(classes);
  $('gradeStudent').innerHTML = opts(students, (s) => s.class_name);
  $('msgStudent').innerHTML = opts(students, (s) => s.class_name);
  $('repStudent').innerHTML = opts(students, (s) => s.class_name);
  $('attDate').value = todayStr();
  $('repFrom').value = todayStr();
  $('repTo').value = todayStr();
  await Promise.all([loadDashboard(), loadClasses(), loadHomework(), loadMessages(), loadEvents(), loadFees()]);
}

async function loadDashboard() {
  const d = await api('/reports/dashboard');
  if (d.role === 'admin') {
    $('dashStats').innerHTML = `
      <div class="stat"><span>الطلاب</span><b>${d.students}</b></div>
      <div class="stat"><span>المعلمون</span><b>${d.teachers}</b></div>
      <div class="stat"><span>الفصول</span><b>${d.classes}</b></div>
      <div class="stat"><span>حضور اليوم</span><b>${d.attendance_today.attended} / ${d.attendance_today.total}</b></div>
      <div class="stat"><span>مصروفات مستحقة</span><b>${fmt(d.pending_fees_cents)}</b></div>
      <div class="stat"><span>فعاليات قادمة</span><b>${d.upcoming_events}</b></div>
      <div class="stat"><span>واجبات مفتوحة</span><b>${d.open_homework}</b></div>`;
  } else {
    $('dashStats').innerHTML = `
      <div class="stat"><span>فصولي</span><b>${d.classes}</b></div>
      <div class="stat"><span>حضور مسجل اليوم</span><b>${d.attendance_recorded_today}</b></div>
      <div class="stat"><span>تسليمات بلا درجة</span><b>${d.ungraded_submissions}</b></div>
      <div class="stat"><span>فعاليات قادمة</span><b>${d.upcoming_events}</b></div>`;
  }
}

async function loadClasses() {
  $('classesList').innerHTML = classes.map((c) => {
    const kids = students.filter((s) => s.class_id === c.id);
    return `<div class="row"><div><b>${esc(c.name)}</b> — ${esc(c.grade_level)}<br>
      <span class="muted">${kids.length} طالب: ${kids.map((s) => esc(s.name)).join('، ') || 'لا يوجد'}</span></div></div>`;
  }).join('') || '<p class="muted">لا توجد فصول</p>';
}

async function loadHomework() {
  const { homework } = await api('/homework');
  $('homeworkList').innerHTML = homework.length ? homework.map((h) => `
    <div class="row"><div><b>${esc(h.title)}</b> — ${esc(h.class_name)} — يستحق: ${esc(h.due_date)}<br>
    <span class="muted">${esc(h.description)} — التسليمات: ${h.submissions.length}</span><br>
    ${h.submissions.map((s) => `<span>${esc(s.student_name)}: ${esc(s.status === 'late' ? 'متأخر' : 'في الميعاد')}${s.score != null ? ` — الدرجة ${s.score}` : ''}</span>`).join('<br>')}
    </div></div>`).join('') : '<p class="muted">لا توجد واجبات</p>';
}

async function loadMessages() {
  const { messages } = await api('/messages');
  $('messagesList').innerHTML = messages.length ? messages.map((m) => `
    <div class="row"><div><b>${esc(m.title)}</b> <span class="muted">— ${esc(m.sender_name)}</span><br>${esc(m.body)}</div></div>`).join('')
    : '<p class="muted">لا توجد رسائل</p>';
}

async function loadEvents() {
  const { events } = await api('/events');
  $('eventsList').innerHTML = events.length ? events.map((e) => `
    <div class="row"><div><b>${esc(e.title)}</b> — ${esc(e.type === 'exam' ? 'امتحان' : 'فعالية')}<br>
    <span class="muted">${esc(e.event_date.slice(0, 10))}${e.class_name ? ` — ${esc(e.class_name)}` : ''}</span><br>${esc(e.description)}</div></div>`).join('')
    : '<p class="muted">لا توجد فعاليات</p>';
}

async function loadFees() {
  const { fees } = await api('/fees');
  $('feesList').innerHTML = fees.length ? fees.map((f) => `
    <div class="row"><div><b>${esc(f.student_name)}</b> — ${esc(f.title)} — ${fmt(f.amount_cents)} — المدفوع: ${fmt(f.paid_cents)}<br>
    <span class="muted">يستحق: ${esc(f.due_date)} — الحالة: ${FEE_STATUS[f.status] || f.status}</span></div></div>`).join('')
    : '<p class="muted">لا توجد مصروفات</p>';
}

function download(path, filename) {
  fetch(path, { headers: { Authorization: 'Bearer ' + token } })
    .then((r) => { if (!r.ok) throw new Error('تعذر تحميل التقرير'); return r.blob(); })
    .then((b) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b); a.download = filename; a.click();
    })
    .catch((e) => alert(e.message));
}

$('loginBtn').onclick = login;
$('logoutBtn').onclick = () => {
  token = '';
  localStorage.removeItem('school_token');
  location.reload();
};

$('hwCreateBtn').onclick = async () => {
  try {
    await api('/homework', {
      method: 'POST',
      body: {
        class_id: Number($('hwClass').value),
        title: $('hwTitle').value.trim(),
        description: $('hwDesc').value.trim(),
        due_date: $('hwDue').value,
      },
    });
    $('hwErr').textContent = '';
    $('hwTitle').value = ''; $('hwDesc').value = ''; $('hwDue').value = '';
    await loadHomework();
  } catch (e) { $('hwErr').textContent = e.message; }
};

$('attLoadBtn').onclick = async () => {
  const classId = Number($('attClass').value);
  const date = $('attDate').value;
  const kids = students.filter((s) => s.class_id === classId);
  let existing = {};
  try {
    const { attendance } = await api(`/attendance?class_id=${classId}&date=${date}`);
    existing = Object.fromEntries(attendance.map((a) => [a.student_id, a.status]));
  } catch { /* no records yet */ }
  $('attForm').innerHTML = kids.map((s) => `
    <div class="row"><span>${esc(s.name)}</span>
    <select data-student="${s.id}" class="att-status">
      ${['present', 'absent', 'late', 'excused'].map((v) =>
        `<option value="${v}" ${existing[s.id] === v ? 'selected' : ''}>${{ present: 'حاضر', absent: 'غائب', late: 'متأخر', excused: 'معذور' }[v]}</option>`).join('')}
    </select></div>`).join('') || '<p class="muted">لا يوجد طلاب في هذا الفصل</p>';
  $('attSaveBtn').classList.remove('hidden');
};

$('attSaveBtn').onclick = async () => {
  const classId = Number($('attClass').value);
  const date = $('attDate').value;
  const records = [...document.querySelectorAll('.att-status')].map((sel) => ({
    student_id: Number(sel.dataset.student), status: sel.value,
  }));
  try {
    const { results } = await api('/attendance', { method: 'POST', body: { class_id: classId, date, records } });
    $('attMsg').textContent = `تم الحفظ: ${results.filter((r) => r.result === 'created').length} جديد، ${results.filter((r) => r.result === 'updated').length} محدّث`;
    await loadDashboard();
  } catch (e) { $('attMsg').textContent = e.message; }
};

$('gradeSaveBtn').onclick = async () => {
  try {
    await api('/grades', {
      method: 'POST',
      body: {
        student_id: Number($('gradeStudent').value),
        subject: $('gradeSubject').value.trim(),
        exam_name: $('gradeExam').value.trim(),
        term: $('gradeTerm').value.trim(),
        score: Number($('gradeScore').value),
        max_score: Number($('gradeMax').value),
      },
    });
    $('gradeErr').textContent = '';
    await loadDashboard();
  } catch (e) { $('gradeErr').textContent = e.message; }
};

$('msgSendBtn').onclick = async () => {
  try {
    await api('/messages', {
      method: 'POST',
      body: {
        audience: $('msgAudience').value,
        target_class_id: $('msgAudience').value === 'class' ? Number($('msgClass').value) : null,
        target_student_id: $('msgAudience').value === 'student' ? Number($('msgStudent').value) : null,
        title: $('msgTitle').value.trim(),
        body: $('msgBody').value.trim(),
      },
    });
    $('msgErr').textContent = '';
    $('msgTitle').value = ''; $('msgBody').value = '';
    await loadMessages();
  } catch (e) { $('msgErr').textContent = e.message; }
};

$('evCreateBtn').onclick = async () => {
  try {
    await api('/events', {
      method: 'POST',
      body: {
        title: $('evTitle').value.trim(),
        description: $('evDesc').value.trim(),
        event_date: $('evDate').value,
        type: $('evType').value,
        class_id: $('evClass').value ? Number($('evClass').value) : null,
      },
    });
    $('evErr').textContent = '';
    await loadEvents();
  } catch (e) { $('evErr').textContent = e.message; }
};

$('repAttBtn').onclick = () => {
  download(`/api/reports/attendance.pdf?class_id=${$('repClass').value}&from=${$('repFrom').value}&to=${$('repTo').value}`, 'attendance.pdf');
};
$('repGradesBtn').onclick = () => {
  download(`/api/reports/grades.pdf?student_id=${$('repStudent').value}`, 'grades.pdf');
};
$('repFeesBtn').onclick = () => {
  download(`/api/reports/fees.pdf?student_id=${$('repStudent').value}`, 'fees.pdf');
};

$('runDueBtn').onclick = async () => {
  try {
    const { sent } = await api('/notifications/run-due', { method: 'POST' });
    $('runDueMsg').textContent = `تم إرسال ${sent} إشعارا مستحقا`;
  } catch (e) { $('runDueMsg').textContent = e.message; }
};

// Resume a saved session.
if (token) {
  api('/classes').then(() => {
    $('loginCard').classList.add('hidden');
    $('app').classList.remove('hidden');
    loadAll();
  }).catch(() => { token = ''; localStorage.removeItem('school_token'); });
}
