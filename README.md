# بوابة مدرسة أو سنتر تعليمي — School Portal

بوابة ويب عربية (RTL) لأولياء الأمور والمدرسين والإدارة: واجبات، حضور،
درجات، رسائل جماعية، فعاليات وامتحانات، مصروفات، وتقارير PDF.
النظام **متعدد المدارس (multi-tenant)**: أكتر من مدرسة أو سنتر على نفس
النظام، وبيانات كل واحدة معزولة عن التانية، وكل دور يشوف شاشاته
وصلاحياته بس.

## الستاك

| القرار | الاختيار | ليه | البديل ولماذا لا |
|---|---|---|---|
| Backend | Node.js + Express | نفس ستاك المشاريع السابقة، خفيف، ويعمل على ويندوز بلا إعداد | Django — أثقل ويحتاج Python غير مثبّت عند المستخدم |
| قاعدة البيانات | SQLite عبر `node:sqlite` | ملف واحد، صفر إعداد، ويدعم UNIQUE والـ transactions اللازمة للعزل | Postgres — يحتاج سيرفر يُثبَّت على ويندوز، مبالغ فيه لسنتر صغير |
| الواجهة | Vanilla JS + HTML/CSS RTL | بلا build step، نفس نمط المشاريع السابقة | React — تعقيد بلا فائدة هنا |
| التقارير PDF | pdfkit (pure JS) | لا يحتاج متصفح؛ العربي يُشكَّل مسبقا بكلمة (نفس طريقة مشروع العيادات) | Puppeteer — تحميل Chromium ~300MB واعتماد على سيرفر |
| المصادقة | scrypt + sessions في SQLite | مدمج في Node، والجلسات قابلة للإلغاء بحذف الصف | JWT — لا إلغاء سهل للجلسات |
| الإشعارات | محرك تذكير + outbox مع stub | الـ pipeline كامل (جدولة + sweep + حالة) بلا حساب مدفوع | Twilio / WhatsApp Business — المسار الإنتاجي (موثق أدناه) |
| الدفع | دفتر مدفوعات (ledger) | حالة واضحة لكل دفعة (مدفوع/جزئي/مستحق) بلا بوابة حقيقية | Paymob / Fawry — المسار الإنتاجي (موثق أدناه) |

## تعدد المدارس — التصميم

- **Shared schema, single DB**: كل جدول يخص مدرسة يحمل `school_id`، و**كل**
  استعلام على هذه الجداول يفلتر `school_id = school_id` الخاص بالمستخدم
  المسجل دخوله. القاعدة تعيش في مكان واحد: `src/scope.js`
  (`scopedRow`، `visibleClassIds`، `visibleStudentIds`،
  `parentOwnsStudent`، `teacherTeachesClass`) — فلا endpoint يستطيع
  نسيان الفلتر.
- **قراءة عبر المدارس ترجع 404** (وليس 403): 403 كان سيؤكد وجود سجل
  لمدرسة أخرى. 403 محجوز لـ "السجل في مدرستك، لكن دورك/علاقتك لا تسمح".
- **الطلاب بلا حسابات دخول**: ولي الأمر يتصرف عن أولاده عبر
  `parent_students` (ولي أمر قد يكون له أكثر من طفل — الحالة في الـ seed).
- **حد التصميم**: العزل مفروض برمجيا بالفلتر، وليس فيزيائيا. لو اخترق
  كود استعلام الفلتر، تتسرب البيانات. البديل الإنتاجي الأقوى: قاعدة
  بيانات منفصلة لكل مدرسة (أو row-level security في Postgres).

## قاعدة البيانات (18 جدول)

```
schools ── users (school_id, UNIQUE(school_id, username))
   │        ├── sessions, permissions, role_permissions
   ├─ classes (teacher_id = homeroom) ── teacher_classes (teacher, class, subject)
   ├─ students (class_id) ── parent_students (parent_user_id, student_id)
   ├─ homework ── homework_submissions (UNIQUE homework_id, student_id)
   ├─ attendance (UNIQUE class_id, student_id, date)
   ├─ grades (student_id, subject, exam_name, term, score, max_score)
   ├─ messages (audience class|school|student) ── message_reads
   ├─ events (type event|exam, class_id NULL = عام)
   ├─ notifications (type, scheduled_for, status, channel)
   └─ fees (student_id, amount/paid_cents, status) ── payments (idempotency_key UNIQUE)
```

الأدوار والصلاحيات (12 كود): الأدمن يملك الكل. المعلم:
`homework.create, attendance.record, grades.manage, grades.view,
messages.send, messages.view, events.manage, reports.view`. ولي الأمر:
`homework.submit, grades.view, messages.view, fees.view, fees.pay,
reports.view`.

## الـ API

| Endpoint | الدور | الوصف |
|---|---|---|
| `POST /api/auth/login` | الكل | `{username, password, school_id?}` → `{token, user, school}` |
| `POST /api/auth/logout` | الكل | إبطال الجلسة |
| `GET /api/classes` | الكل | فصول ظاهرة لدورك (أدمن: كل المدرسة، معلم: فصوله، ولي أمر: فصول أولاده) |
| `GET /api/students?class_id=` | الكل | طلاب ظاهرون لدورك |
| `POST /api/homework` | معلم | إنشاء واجب لفصل يدرّسه + إشعار `homework_due` لأولياء الفصل |
| `GET /api/homework?class_id=` | الكل | واجبات + حالة التسليم |
| `POST /api/homework/:id/submit` | ولي أمر | تسليم واجب عن طفل مرتبط (متأخر لو بعد `due_date`) |
| `POST /api/homework/submissions/:id/feedback` | معلم | درجة/ملاحظة على تسليم |
| `POST /api/attendance` | معلم | تسجيل حضور دفعة واحدة — upsert على `(class, student, date)`، يرجع created/updated لكل سجل |
| `GET /api/attendance?class_id=&date=` | الكل | حضور يوم لفصل (ولي الأمر: أولاده فقط) |
| `POST /api/grades` | معلم | إدخال درجة + إشعار `grade_published` لأولياء الطالب |
| `GET /api/grades?student_id=` | الكل | درجات طالب ظاهر لك |
| `POST /api/messages` | معلم/أدمن | رسالة جماعية (مدرسة/فصل/طالب) |
| `GET /api/messages` | الكل | خلاصة رسائلك (مدرسة + فصولك + أولادك) + حالة القراءة |
| `POST /api/messages/:id/read` | الكل | تعليم رسالة كمقروءة |
| `POST /api/events` | معلم/أدمن | فعالية/امتحان؛ الامتحان ينشئ `exam_reminder` قبلها بيوم |
| `GET /api/events?from=&to=` | الكل | فعاليات ظاهرة لك |
| `GET /api/events/upcoming` | الكل | فعاليات الـ 14 يوما القادمة |
| `GET /api/fees?student_id=` | ولي أمر/أدمن | مصروفات (المستحق المتأخر يُعرض `overdue`) |
| `POST /api/fees/:id/pay` | ولي أمر | دفع جزئي أو كامل — `idempotency_key` يمنع الدفع المكرر |
| `POST /api/notifications/run-due` | أدمن | إرسال التذكيرات المستحقة |
| `GET /api/notifications/mine` | الكل | إشعاراتي |
| `GET /api/reports/dashboard` | الكل | إحصاءات حسب الدور |
| `GET /api/reports/attendance.pdf?class_id=&from=&to=` | معلم/أدمن | كشف حضور PDF |
| `GET /api/reports/grades.pdf?student_id=` | الكل (حسب الظهور) | تقرير درجات PDF |
| `GET /api/reports/fees.pdf?student_id=` | ولي أمر/أدمن | كشف مصروفات PDF |
| `GET /api/health` | — | `{"ok":true}` |

## التشغيل (Windows — للمبتدئين)

> **افتح cmd — وليس كونسول المتصفح.** كتابة `node` في كونسول المتصفح
> تعطي خطأ `node is not defined`؛ الأوامر التالية تُكتب في cmd فقط.

1. نزّل الريبو ZIP من GitHub وفك ضغطه. لو لقيت فولدر داخل فولدر،
   ادخل على الفولدر الداخلي — هو الذي فيه `package.json`.
2. في File Explorer افتح الفولدر، اكتب `cmd` في شريط العنوان واضغط
   Enter (يفتح cmd داخل الفولدر مباشرة)، ثم اكتب الأوامر بالترتيب:

```
npm install
npm start
```

3. افتح المتصفح على http://localhost:3000 (بوابة ولي الأمر)
   و http://localhost:3000/manage (المعلم / الأدمن).

اللي المفروض تشوفه أول ما يشتغل:

```
Seeded 2 schools, 3 classes, 8 students, 9 users, 3 homework items.
School portal running on http://localhost:3000 — manage: /manage
```

- يحتاج **Node.js 22 أو أحدث** (تحقق بـ `node -v` في cmd).
- لو البورت 3000 مشغول بمشروع آخر: `PORT=3001 npm start` ثم افتح
  http://localhost:3001.
- للفحص الآلي: `npm run verify` (يشغّل السيرفر على قاعدة مؤقتة ويفحص
  كل التدفقات).

## الدخول التجريبي (demo only)

| الحساب | المستخدم / كلمة المرور | المدرسة |
|---|---|---|
| أدمن | `admin / 1234` | مدرسة النور |
| معلم | `teacher / 2222` | مدرسة النور (أ. سارة أحمد — رياضيات) |
| معلم | `teacher2 / 2222` | مدرسة النور (أ. محمد علي — لغة عربية) |
| ولي أمر | `parent / 1111` | مدرسة النور (طفلان: أحمد وسارة وليد) |
| ولي أمر | `parent2 / 1111` | مدرسة النور (طفلان: عمر وليلى منى) |
| ولي أمر | `parent3 / 1111` | مدرسة النور (طفل واحد: يوسف خالد) |
| أدمن | `admin2 / 1234` | سنتر التفوق |
| معلم | `teacher3 / 2222` | سنتر التفوق |
| ولي أمر | `parent4 / 1111` | سنتر التفوق (طفلان: كريم ونور أحمد) |

## بيانات الـ seed

- **مدرسة النور الابتدائية**: فصلان (الثالث أ، الرابع ب)، 6 طلاب
  (منهم مريم أحمد بلا حساب ولي أمر بعد)، واجبان (أحدهما مستحق أمس —
  لتجربة التسليم المتأخر)، تسليم واحد، حضور اليوم للصف الثالث، درجتان،
  فعالية + امتحان الأسبوع القادم، 3 مصروفات (مدفوع / مستحق / جزئي
  متأخر)، 3 رسائل، إشعاران.
- **سنتر التفوق التعليمي**: فصل واحد، طالبان، واجب واحد — موجود
  لإثبات العزل: بياناته لا تظهر أبدا في مدرسة النور والعكس.

## افتراضات صريحة

1. **الطلاب بلا حسابات دخول** — ولي الأمر يتصرف عن أولاده (عرض
   الواجبات والدرجات والمصروفات، وتسليم الواجب عن طفل).
2. **الإشعارات stub**: `run-due` يعلّم التذكيرات المستحقة كمرسلة؛
   رسائل `in_app` تُسلَّم داخل البوابة، و`sms`/`whatsapp` تُسجَّل فقط
   مع `provider_note: stub: logged, no real SMS sent`. رسالة SMS/واتساب
   حقيقية تحتاج حسابا مدفوعا (Twilio / WhatsApp Business API) — المسار
   الإنتاجي: استبدال دالة الإرسال في `run-due` بمزود حقيقي.
3. **الدفع دفتر فقط**: لا بوابة دفع حقيقية؛ الدفع الجزئي مسموح،
   و`idempotency_key` يمنع خصم المبلغ مرتين عند إعادة المحاولة. المسار
   الإنتاجي: Paymob / Fawry.
4. **PDF العربي**: pdfkit يرسم الحروف كما هي، فالنص يُشكَّل مسبقا
   كلمة بكلمة (نفس طريقة مشروع العيادات: `src/arabicPdf.js` +
   `src/pdfKit.js`). الخط Noto Naskh Arabic مضمّن في الريبو كملفات
   base64 (`.ttf.b64`) لأن رفع GitHub عبر الـ API يقبل النص فقط؛
   السيرفر يفكها إلى `.ttf` عند أول استخدام (`ensureFont` في
   `src/pdfKit.js`). ترتيب الكلمات صحيح لمحتوى هذا التطبيق (كل رمز
   عربي بالكامل أو أرقام بالكامل) — ليس تطبيق bidi عاما (نفس قيد مشروع
   العيادات).

## بنية المشروع

```
├── schema.sql            # 18 جدول + فهارس
├── src/
│   ├── server.js         # كل الـ endpoints
│   ├── db.js             # SQLite + transaction helpers
│   ├── auth.js           # scrypt + sessions + roles/permissions
│   ├── scope.js          # قواعد العزل متعدد المدارس (المكان الوحيد للفلتر)
│   ├── seed.js           # بيانات مدرستين
│   ├── arabicPdf.js      # تشكيل العربي كلمة بكلمة (من مشروع العيادات)
│   ├── pdfKit.js         # رسم PDF + فك الخط من base64
│   └── reportsPdf.js     # تقارير الحضور والدرجات والمصروفات
├── public/               # index.html + app.js (ولي الأمر) — manage.html + manage.js (معلم/أدمن)
├── assets/fonts/         # Noto Naskh Arabic (.ttf.b64) + OFL.txt
└── test/verify.js        # فحص آلي شامل
```

## العرض في البورتفوليو

- **المشكلة**: سنتر أو مدرسة صغيرة تحتاج بوابة واحدة لأولياء الأمور
  والمعلمين والإدارة — واجبات وحضور ودرجات ورسائل ومصروفات — مع عزل
  كامل بين المدارس على نفس النظام.
- **الحل**: نظام متعدد المدارس بفلتر `school_id` مركزي في `scope.js`،
  أدوار وصلاحيات من جدول، تقارير PDF عربية مشكّلة، ودفع جزئي
  بـ idempotency.
- **نقاط تبرز في المقابلة**:
  1. **العزل متعدد المدارس**: فلتر مركزي واحد + 404 بدل 403 للقراءة
     عبر المدارس (حتى لا يتسرب وجود السجل) + اختبارات عزل في `verify`.
  2. **الصلاحيات حسب الدور والعلاقة**: ولي الأمر يرى أولاده فقط،
     المعلم يرى فصوله فقط — والتحقق يتم على مستوى الـ query لا على
     مستوى الواجهة.
  3. **الحضور upsert**: نفس اليوم لنفس الطالب يُحدَّث ولا يتكرر
     (UNIQUE + `ON CONFLICT`).
  4. **الدفع الآمن**: idempotency key + transaction فورية تمنع الخصم
     المكرر عند إعادة المحاولة.
  5. **PDF عربي صحيح**: تشكيل الحروف كلمة بكلمة + خط مضمّن — pdfkit
     وحده كان سيخرج الكلمات معكوسة والحروف منفصلة.
- **Screenshots المقترحة**: (1) بوابة ولي الأمر — طفلان وواجباتهما،
  (2) تسجيل الحضور من صفحة الإدارة، (3) كشف حضور PDF بالعربي،
  (4) المصروفات مع دفع جزئي، (5) الداشبورد حسب الدور.
- **فيديو 60–90 ثانية**: دخول ولي أمر (طفلان) → تسليم واجب متأخر →
  دخول معلم → تسجيل حضور → إدخال درجة → تحميل كشف حضور PDF →
  دخول أدمن المدرسة الثانية ليثبت أن بيانات الأولى لا تظهر.
