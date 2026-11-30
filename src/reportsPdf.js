// PDF reports (pdfkit, pure JS — no browser, no Puppeteer). All Arabic
// is drawn word by word through pdfKit.js (clinic approach).
const PDFDocument = require('pdfkit');
const { registerFonts, formatDateAr, formatMoney, drawAr, drawTable, collectPdf } = require('./pdfKit');

const STATUS_AR = { present: 'حاضر', absent: 'غائب', late: 'متأخر', excused: 'معذور' };

function newDoc() {
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  registerFonts(doc);
  return doc;
}

// Shared header: school name + report title + divider. Returns y.
function header(doc, schoolName, title, x, y, w) {
  y = drawAr(doc, schoolName, x, y, w, 18, true);
  y = drawAr(doc, title, x, y + 2, w, 14, true);
  y += 6;
  doc.moveTo(x, y).lineTo(x + w, y).stroke();
  return y + 14;
}

function footer(doc, x, y, w) {
  y += 16;
  y = drawAr(doc, `صدر في ${formatDateAr(new Date().toISOString().slice(0, 10))}`, x, y, w, 10);
  return y;
}

// data: { school, className, from, to, rows: [{date, student, status}] }
function buildAttendancePdf(data) {
  const doc = newDoc();
  const promise = collectPdf(doc);
  const W = doc.page.width - 80;
  const X = 40;
  let y = 40;
  y = header(doc, data.school.name, 'كشف حضور', X, y, W);
  y = drawAr(doc, `الفصل: ${data.className} ـ الفترة: من ${formatDateAr(data.from)} إلى ${formatDateAr(data.to)}`, X, y, W, 12);
  y += 8;
  const present = data.rows.filter((r) => r.status === 'present').length;
  const total = data.rows.length;
  y = drawAr(doc, `إجمالي السجلات: ${total} ـ الحضور: ${present}`, X, y, W, 11);
  y += 10;
  const cols = [
    { key: 'student', title: 'الطالب', w: 200 },
    { key: 'date', title: 'التاريخ', w: 140 },
    { key: 'status', title: 'الحالة', w: 175 },
  ];
  const rows = data.rows.map((r) => ({
    student: r.student,
    date: formatDateAr(r.date),
    status: STATUS_AR[r.status] || r.status,
  }));
  y = drawTable(doc, cols, rows, X, y, W);
  footer(doc, X, y, W);
  doc.end();
  return promise;
}

// data: { school, student, grades: [{subject, exam_name, term, score, max_score}] }
function buildGradesPdf(data) {
  const doc = newDoc();
  const promise = collectPdf(doc);
  const W = doc.page.width - 80;
  const X = 40;
  let y = 40;
  y = header(doc, data.school.name, 'تقرير درجات', X, y, W);
  y = drawAr(doc, `الطالب: ${data.student.name} ـ الفصل: ${data.student.class_name || ''}`, X, y, W, 12);
  y += 8;
  const cols = [
    { key: 'subject', title: 'المادة', w: 120 },
    { key: 'exam_name', title: 'الاختبار', w: 150 },
    { key: 'term', title: 'الفصل الدراسي', w: 100 },
    { key: 'score', title: 'الدرجة', w: 145 },
  ];
  const rows = data.grades.map((g) => ({
    subject: g.subject,
    exam_name: g.exam_name,
    term: g.term || '',
    score: `${g.score} من ${g.max_score}`,
  }));
  y = drawTable(doc, cols, rows, X, y, W);
  if (data.grades.length) {
    const pct = data.grades.reduce((s, g) => s + (g.score / g.max_score), 0) / data.grades.length * 100;
    y += 12;
    y = drawAr(doc, `المتوسط: ${Math.round(pct * 10) / 10} بالمئة`, X, y, W, 12, true);
  }
  footer(doc, X, y, W);
  doc.end();
  return promise;
}

// data: { school, student, fees: [{title, amount_cents, paid_cents, due_date, status}] }
function buildFeesPdf(data) {
  const doc = newDoc();
  const promise = collectPdf(doc);
  const W = doc.page.width - 80;
  const X = 40;
  let y = 40;
  y = header(doc, data.school.name, 'كشف مصروفات', X, y, W);
  y = drawAr(doc, `الطالب: ${data.student.name} ـ الفصل: ${data.student.class_name || ''}`, X, y, W, 12);
  y += 8;
  const FEE_STATUS_AR = { pending: 'مستحق', paid: 'مدفوع', partial: 'مدفوع جزئيا', overdue: 'متأخر' };
  const cols = [
    { key: 'title', title: 'البند', w: 160 },
    { key: 'amount', title: 'المبلغ', w: 90 },
    { key: 'paid', title: 'المدفوع', w: 90 },
    { key: 'due', title: 'تاريخ الاستحقاق', w: 95 },
    { key: 'status', title: 'الحالة', w: 80 },
  ];
  const rows = data.fees.map((f) => ({
    title: f.title,
    amount: formatMoney(f.amount_cents),
    paid: formatMoney(f.paid_cents),
    due: formatDateAr(f.due_date),
    status: FEE_STATUS_AR[f.status] || f.status,
  }));
  y = drawTable(doc, cols, rows, X, y, W);
  const total = data.fees.reduce((s, f) => s + f.amount_cents, 0);
  const paid = data.fees.reduce((s, f) => s + f.paid_cents, 0);
  y += 12;
  y = drawAr(doc, `الإجمالي: ${formatMoney(total)} ـ المدفوع: ${formatMoney(paid)} ـ المتبقي: ${formatMoney(total - paid)}`, X, y, W, 12, true);
  footer(doc, X, y, W);
  doc.end();
  return promise;
}

module.exports = { buildAttendancePdf, buildGradesPdf, buildFeesPdf };
