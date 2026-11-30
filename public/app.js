// Parent portal: login, pick a child, then homework / grades / fees /
// messages / events / notifications for that child. Students have no
// logins — the parent acts for their linked children.
const $ = (id) => document.getElementById(id);
const API = '/api';
let token = localStorage.getItem('school_token') || '';
let children = [];
let currentChild = null;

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

async function login() {
  try {
    const { token: t, user, school } = await api('/auth/login', {
      method: 'POST',
      body: { username: $('username').value.trim(), password: $('password').value },
    });
    token = t;
    localStorage.setItem('school_token', token);
    $('schoolName').textContent = school.name;
    $('userName').textContent = user.name;
    await loadChildren();
    $('loginCard').classList.add('hidden');
    $('app').classList.remove('hidden');
    $('loginErr').textContent = '';
  } catch (e) { $('loginErr').textContent = e.message; }
}

async function loadChildren() {
  const { students } = await api('/students');
  children = students;
  $('childSelect').innerHTML = children.map((s) =>
    `<option value="${s.id}">${esc(s.name)} — ${esc(s.class_name)}</option>`).join('');
  currentChild = children[0] || null;
  if (currentChild) await loadChild();
}

async function loadChild() {
  const id = Number($('childSelect').value);
  currentChild = children.find((c) => c.id === id) || null;
  if (!currentChild) return;
  $('childSummary').textContent = `${currentChild.name} — ${currentChild.class_name}`;
  await Promise.all([loadHomework(), loadGrades(), loadFees(), loadMessages(), loadEvents(), loadNotifs()]);
}

async function loadHomework() {
  const { homework } = await api(`/homework?class_id=${currentChild.class_id}`);
  const due = homework.filter((h) => new Date(h.due_date) >= new Date(new Date().toDateString()));
  $('homeworkList').innerHTML = homework.length ? homework.map((h) => {
    const mine = h.submissions.filter((s) => s.student_id === currentChild.id);
    const sub = mine[0];
    return `<div class="row">
      <div><b>${esc(h.title)}</b> — ${esc(h.description)}<br>
      <span class="muted">يستحق: ${esc(h.due_date)} — ${esc(h.class_name)} — ${esc(h.teacher_name)}</span><br>
      ${sub ? `<span>تم التسليم: ${esc(sub.status === 'late' ? 'متأخر' : 'في الميعاد')}${sub.score != null ? ` — الدرجة: ${sub.score}` : ''}${sub.feedback ? ` — ملاحظة المعلم: ${esc(sub.feedback)}` : ''}</span>`
        : `<span class="muted">لم يتم التسليم بعد</span>`}</div>
      <div class="row-actions">
        <input id="hw-content-${h.id}" placeholder="اكتب إجابة الواجب هنا">
        <button data-hw="${h.id}" class="submit-hw">تسليم</button>
      </div>
    </div>`;
  }).join('') : '<p class="muted">لا توجد واجبات</p>';
  document.querySelectorAll('.submit-hw').forEach((btn) => {
    btn.onclick = async () => {
      const hwId = btn.dataset.hw;
      const content = $(`hw-content-${hwId}`).value.trim();
      if (!content) return alert('اكتب إجابة الواجب أولا');
      try {
        await api(`/homework/${hwId}/submit`, { method: 'POST', body: { student_id: currentChild.id, content } });
        await loadHomework();
      } catch (e) { alert(e.message); }
    };
  });
}

async function loadGrades() {
  const { grades } = await api(`/grades?student_id=${currentChild.id}`);
  $('gradesList').innerHTML = grades.length ? `<table class="table">
    <tr><th>المادة</th><th>الاختبار</th><th>الترم</th><th>الدرجة</th></tr>
    ${grades.map((g) => `<tr><td>${esc(g.subject)}</td><td>${esc(g.exam_name)}</td><td>${esc(g.term)}</td><td>${g.score} من ${g.max_score}</td></tr>`).join('')}
    </table>` : '<p class="muted">لا توجد درجات بعد</p>';
}

async function loadFees() {
  const { fees } = await api(`/fees?student_id=${currentChild.id}`);
  $('feesList').innerHTML = fees.length ? fees.map((f) => `
    <div class="row"><div><b>${esc(f.title)}</b> — ${fmt(f.amount_cents)} — المدفوع: ${fmt(f.paid_cents)} — المتبقي: ${fmt(f.amount_cents - f.paid_cents)}<br>
    <span class="muted">يستحق: ${esc(f.due_date)} — الحالة: ${FEE_STATUS[f.status] || f.status}</span></div>
    ${f.status !== 'paid' ? `<div class="row-actions">
      <input id="pay-amt-${f.id}" type="number" min="1" max="${f.amount_cents - f.paid_cents}" value="${f.amount_cents - f.paid_cents}" placeholder="المبلغ بالقرش">
      <button data-fee="${f.id}" class="pay-fee">ادفع</button></div>` : ''}
    </div>`).join('') : '<p class="muted">لا توجد مصروفات</p>';
  document.querySelectorAll('.pay-fee').forEach((btn) => {
    btn.onclick = async () => {
      const feeId = btn.dataset.fee;
      const amount = Number($(`pay-amt-${feeId}`).value);
      if (!amount || amount <= 0) return alert('اكتب مبلغا صحيحا بالقرش');
      try {
        await api(`/fees/${feeId}/pay`, {
          method: 'POST',
          body: { method: 'wallet', amount_cents: amount, idempotency_key: `pay-${feeId}-${Date.now()}` },
        });
        await loadFees();
      } catch (e) { alert(e.message); }
    };
  });
}

async function loadMessages() {
  const { messages } = await api('/messages');
  $('messagesList').innerHTML = messages.length ? messages.map((m) => `
    <div class="row"><div><b>${esc(m.title)}</b> <span class="muted">— ${esc(m.sender_name)} — ${esc(m.audience === 'school' ? 'للمدرسة كلها' : m.audience === 'class' ? 'للفصل' : 'خاص')}</span><br>${esc(m.body)}</div>
    ${m.read ? '' : `<button data-msg="${m.id}" class="mark-read">تمت القراءة</button>`}</div>`).join('')
    : '<p class="muted">لا توجد رسائل</p>';
  document.querySelectorAll('.mark-read').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/messages/${btn.dataset.msg}/read`, { method: 'POST' });
      await loadMessages();
    };
  });
}

async function loadEvents() {
  const { events } = await api('/events/upcoming');
  $('eventsList').innerHTML = events.length ? events.map((e) => `
    <div class="row"><div><b>${esc(e.title)}</b> — ${esc(e.type === 'exam' ? 'امتحان' : 'فعالية')}<br>
    <span class="muted">${esc(e.event_date.slice(0, 10))}${e.class_name ? ` — ${esc(e.class_name)}` : ''}</span><br>${esc(e.description)}</div></div>`).join('')
    : '<p class="muted">لا توجد فعاليات قادمة</p>';
}

async function loadNotifs() {
  const { notifications } = await api('/notifications/mine');
  const labels = { event_reminder: 'تذكير بفعالية', exam_reminder: 'تذكير بامتحان', grade_published: 'درجة جديدة', fee_due: 'مصروفات مستحقة', homework_due: 'واجب مستحق' };
  $('notifList').innerHTML = notifications.length ? notifications.map((n) => `
    <div class="row"><div><b>${labels[n.type] || n.type}</b> — ${esc(n.status === 'sent' ? 'تم الإرسال' : 'قيد الانتظار')}<br>
    <span class="muted">مجدول: <span dir="ltr">${esc(n.scheduled_for.replace('T', ' '))}</span>${n.provider_note ? ` — ${esc(n.provider_note)}` : ''}</span></div></div>`).join('')
    : '<p class="muted">لا توجد إشعارات</p>';
}

function downloadPdf(url) {
  window.open(url + (url.includes('?') ? '&' : '?') + 'token=' + token, '_blank');
}

$('loginBtn').onclick = login;
$('logoutBtn').onclick = () => {
  token = '';
  localStorage.removeItem('school_token');
  location.reload();
};
$('childSelect').onchange = loadChild;
$('gradesPdfBtn').onclick = () => {
  if (!currentChild) return;
  fetch(`/api/reports/grades.pdf?student_id=${currentChild.id}`, { headers: { Authorization: 'Bearer ' + token } })
    .then((r) => r.blob()).then((b) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b); a.download = 'grades.pdf'; a.click();
    });
};
$('feesPdfBtn').onclick = () => {
  if (!currentChild) return;
  fetch(`/api/reports/fees.pdf?student_id=${currentChild.id}`, { headers: { Authorization: 'Bearer ' + token } })
    .then((r) => r.blob()).then((b) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b); a.download = 'fees.pdf'; a.click();
    });
};

// Resume a saved session.
if (token) {
  api('/students').then((d) => {
    $('loginCard').classList.add('hidden');
    $('app').classList.remove('hidden');
    children = d.students;
    $('childSelect').innerHTML = children.map((s) =>
      `<option value="${s.id}">${esc(s.name)} — ${esc(s.class_name)}</option>`).join('');
    currentChild = children[0] || null;
    if (currentChild) loadChild();
  }).catch(() => { token = ''; localStorage.removeItem('school_token'); });
}
