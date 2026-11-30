# Design research, part 2 — beyond one palette and one rule
Date: 2026-11-30. Builds on design-research.md (60/30/10, navy/cream/red, Cairo font, RTL basics) — nothing in it is repeated here. All sources linked; palettes are real, citable sets, not invented.

## 1. Colour rules other than 60/30/10
Each rule is a geometry on the 360° hue wheel; the rule picks the hues, a proportion rule then gives them jobs. Sources: https://www.makemypalette.com/blog/color-harmony-rules, https://www.designyourway.net/cs/color-theory-cheat-sheet/, https://www.imageflowlab.com/guides/how-to-choose-a-color-palette, https://webhelpagency.com/blog/website-color-schemes/
- **Monochromatic** — one hue, vary lightness/saturation only. Calm, cohesive, lowest risk; needs big value differences or elements blur together. Best for: minimalist dashboards, editorial. Example ramp: blue #E1EEF6 → #3D84C0 (see palette 9).
- **Analogous** — 3 hues within ~30–60° of each other. Natural, serene; differentiate elements by lightness, not hue. Best for: calm content-first portals.
- **Complementary** — two hues 180° apart (blue↔orange, red↔cyan). Maximum contrast; never 50/50 — one dominates 60–70%, the other accents, or they vibrate. Best for: one big CTA, alerts.
- **Split-complementary** — base + the two neighbours of its complement (3 hues). Strong contrast, less jarring than pure complementary. Best for: versatile layouts that need energy without shouting.
- **Triadic** — 3 hues at 120° each. Vibrant and balanced; designate one dominant, one secondary, one accent, and desaturate all but one or it turns chaotic. Best for: playful/creative products.
- **Tetradic (rectangle)** — two complementary pairs, 4 hues. Richest variety; needs a strict dominance hierarchy. Best for: dashboards with many data categories (charts).
- **Square** — 4 hues at 90° each. Dynamic tension, bold. Best for: bold compositions; hardest to control.
- **70/25/5** — the stricter cousin of 60/30/10: 70% base, 25% secondary, 5% accent. For subdued, professional surfaces (finance, legal, admin) where the accent should whisper. Source: https://genape.ai/blog/powerpoint-color-design, https://popcolor.beroeacity.com/vtuber-model-color-design-guide/
- **50/30/20** — richer variant for creative/gaming: the accent gets 20% and becomes a second voice, not a whisper.
- **Golden-ratio colour** — rotate the base hue by 137.5° (360 ÷ 1.618) to find the accent, e.g. base blue #0093CF → yellow #FFC20F; distribute ~60% base, ~30% lighter tint, rest accent. A recipe for getting a harmonious accent from a single brand colour. Source: https://www.instagram.com/reel/DbLsmSnx4Hv/
- **Dark-mode inversion** — the 60% becomes a dark surface instead of light: bg #121212, cards #1E1E1E, elevated #2D2D2D, text #E1E1E1 / #8B949E. Accents stay the same hue but often lighten. Source: https://adminlte.io/blog/best-admin-dashboard-color-schemes/
- **Standing discipline (applies to every rule above):** one dominant hue per view; the more hues, the more one must dominate; never give two saturated hues equal area; check text at WCAG AA 4.5:1.

## 2. Ten dashboard palettes across moods (none repeats part 1's six)
1. **Trust / education (semantic):** bg #FFFFFF, lesson blue #64B5F6, exercise green #81C784, exam yellow #FFD166, grade red #E57373, neutral grey #B0BEC5 — "Educational Dashboard Colors", https://colorswall.com/palette/557971
2. **Playful SaaS:** deep blue #0B0A7A, slate blue #716FF3, blue bell #9E9ACF, pale #B3B4CC, chestnut #926D59, dark #443C4C — "Dashboardui analytics", https://colorswall.com/palette/250896
3. **Fresh / olive:** dark slate #343C56, olive #7CA204, yellow-green #99B42A, pale gold #E4EAA0, grey #727584, silver #C0C1C7 — "Admin panel dashboard ui design palette", https://colorswall.com/palette/15100
4. **Calm teal:** near-black #142424, teal #24746C / #439C94, pale teal #78B7AD, sky #7CD4EC, mauve #D2B6C6 — "Admin panel template ui dashboard colors", https://colorswall.com/palette/134238
5. **Bold minimal (red):** brown #58473D, deep red #B8222C, bright red #DE3C44, light pink #F5A1A3, grey #74747C, periwinkle #A4ACCC — "Admin dashboard panel ui minimal colors", https://colorswall.com/palette/32092
6. **Luxury dark (black/gold):** #0B0B0C, #1A1B1F, #3B3C41, gold #D4AF37, champagne #F5E6C8 — "Gilded Noir", https://www.media.io/color-palette/black-gold-color-palette.html
7. **Luxury light:** bg #FAF7F3, text #1C1917, amber #D97706, bronze #B45309, crimson accent #E11D48 — "Luxury Noir Gold", https://webinnoventix.com/color/luxury-noir-gold
8. **Dark-mode dashboard:** bg #121212, card #1E1E1E, elevated #2D2D2D, text #E1E1E1, secondary #8B949E, blue accent #0D6EFD — AdminLTE guide, https://adminlte.io/blog/best-admin-dashboard-color-schemes/
9. **Monochromatic blue ramp:** #E1EEF6, #BED7EA, #99BEDC, #6E9ECF, #3D84C0 — "Arctic Blue" (Coolors), https://bdevs.net/color-palettes/coolers/
10. **Warm energetic:** deep blue #003049, red-orange #D62828, orange #F77F00, yellow #FCBF49, tea green #EAE2B7 — "Prussian Blue" (Coolors), https://bdevs.net/color-palettes/coolers/

## 3. How real sites work — structural analysis
### 3a. Homeroom (student/parent portal, Bootstrap 5, warm indigo + coral) — https://uicookies.com/downloads/homeroom/
- **6 top-level pages:** Home, Assignments, Grades, Timetable, Messages, Parent. Desktop: top bar + side rail; phones: bottom tab bar. Light/dark themes remembered.
- **Home opens to:** greeting, attendance ring, recent grades, announcements, upcoming events; today's lessons as a vertical timeline marking done/current/next from the device clock.
- **Assignments opens to:** list with To do / Submitted / Graded tabs, subject filter, sort by due date. Clicking one opens a side drawer: instructions, resources, rubric table, drag-and-drop submission area. Primary action lives inside the drawer (submit), not on the list.
- **Grades opens to:** report card with term tabs, teacher comments, SVG grade-trend chart (hover tooltip).
- **Timetable opens to:** weekly grid, day/week toggle, live "now" line, print button top-right of the page header.
- **Messages opens to:** two-pane inbox (list left, thread right), search + filters on top, composer at the bottom of the thread; on phones one pane at a time.
- **Parent opens to:** child switcher at the very top (two children), then fees with a pay dialog (primary action inside the dialog), permission slips to sign, attendance alerts, contact-teacher form.
- **Buttons:** one primary action per view, placed in the page header or inside the detail drawer/dialog — never a row of equal buttons. **Empty states:** lists filter to nothing with a plain empty list; forms are front-end only and show a success state after submit.

### 3b. PreSkool (school ERP admin) — https://preskool.dreamstechnologies.com/laravel/public/ui-attendance
- **Attendance page opens to:** a headline rate block, then an attendance heatmap (day-per-cell grid, intensity .l1–.l4, .is-absent; legend directly under it). **Empty rule: a period with no records still renders the grid, so the layout never jumps.**
- **Sessions list:** one row per register — period number, subject + time, marked count + %, status chip Closed / Open / Pending (chip = text + colour, never colour alone).
- **Marking:** one row per student with a present / late / absent toggle group; a locked register keeps rows readable but disabled.
- **Comparison bars:** rate per grade ranked (98/94/88/71%), plus a marking-progress rail ("1,312 of 1,340 marked; Present 1,240 · Late 42 · Absent 30") at the foot.
- **Semantic colours:** present = success green, late = warning amber, absent = danger red, leave = info blue. **Buttons:** per-row toggles; actions live on the row they affect, not in a toolbar.

### 3c. Linear (modern SaaS) — https://linear.app/enablement/guide/navigating-linear, https://dev.neodrop.ai/post/qR3ZuuTAWmG
- **Sidebar groups (5):** Inbox (updates needing attention), My Issues (assigned to you), Workspace (projects, initiatives, views), Teams (Issues, Cycles, Projects, Triage per team), Favorites (pinned pages). **Context first:** each team's page sits at position 1, ahead of workflow views — orient, then act.
- **Team page opens to:** 3 tabs — Overview / Documents / Members. Overview is two columns (~65% main, ~35% right rail): left = team identity + Pinned resources with a `+` button and list/grid toggle; right rail = Members avatar stack, "Go to" shortcuts, Sub-teams — read-only, navigational, no actions.
- **Issue list opens to:** configurable columns (priority, id, state, title, labels, assignee, updated), grouped by status/priority/assignee, filter builder, display options. Clicking a row opens one scrolling detail page: metadata, description, activity + comments in one stream, write box at the end.
- **Buttons:** a create button in the sidebar opens a dialog (editor fields, property pills, submit actions). **Search:** `Cmd/Ctrl+K` command menu opens any page or runs any action; `/` searches everything workspace-wide. **Inbox:** master-detail split; the detail pane has a designed empty state when nothing is selected. **Notifications:** Inbox is a section, not a bell.

### 3d. Stripe Dashboard (fintech) — https://docs.stripe.com/dashboard/basics, https://www.925studios.co/blog/stripe-dashboard-design-breakdown
- **Sidebar (job-based, ~6 core jobs):** Home, Payments, Billing, Customers, Products, Connect, Radar, Reporting, Developers, Settings — plus a Shortcuts section (pinned + recent pages). Navigation maps to jobs users came to do, not to Stripe's data model. Warning from the breakdown: as more products are enabled the sidebar grows long and breaks the simplicity.
- **Home opens to:** 5 numbers only (gross volume, net volume, new customers, successful payments, date-range comparison) + customizable widgets + action notifications (unresolved disputes, identity verifications). Everything else is one click away.
- **Payments opens to:** a filterable list of recent transactions (filters = the questions users actually ask: date, customer, status, amount). Clicking a row drills down: amount + status on top, lifecycle timeline, customer / payment-method / risk panels, full event log; IDs are one-click copyable and related objects are links — list → detail → detail, same layout grammar everywhere.
- **Search:** one bar spanning all object types (customers, invoices, payouts, products) — the user never has to know which section holds the thing. **Buttons:** actions live on the object they affect (detail page) or in the page header; the dangerous global state (test mode) is a persistent, unmissable toggle that visibly recolours the environment. **Restraint:** near-monochrome, table-forward; data carries the weight, not chrome or colour.

### 3e. Extra school portal: openSIS / Akauntme parent portal — https://help.opensis.com/portal/en/kb/articles/portals, https://school.akauntme.com/docs/parent-portal-access
- **Role-based shells:** admin, teacher, student and parent each get a different portal — same system, different menus, records and actions per role (admin: setup, records, scheduling, attendance, grades, billing, reports, settings; teacher: courses, attendance, assignments, grades, reports; parent: only their children's data).
- **Parent portal opens to:** a child switcher at the very top, then three sections — Results (approved report cards only; unpublished results are hidden until the principal releases them), Attendance (daily presence + punctuality), Fees (term schedule, outstanding balance, payment receipts). No create buttons at all in a parent view: parents only read, pay and contact.

## 4. Recurring patterns (distilled)
- **Shell:** top bar (identity) + nav + content, identical on every page. Sidebar on the right in RTL, or top tabs when sections are few. One consistent nav beats a clever one.
- **Primary button — honest disagreement in the sources:** (a) the "terminal-point" school (https://devdominion.com/blog-details/mastering-rtl-web-design-how-to-build-right-to-left-sites, https://medium.com/@wolfpixel/designing-for-arabic-rtl-and-multi-region-products-6e0049b020aa): the RTL eye finishes at the left, so the page-header primary action goes top-left and the logo top-right; (b) the "start-side" school (https://github.com/ositaka/kitab--noorui-blog-starter/blob/HEAD/content/posts/en/21-reading-patterns-layout.mdx, https://adberries.co.uk/reading-patterns-how-culture-shapes-digital-navigation/): put CTAs top-right, in the hot zone where the RTL eye starts. Both agree on logo top-right and nav on the right. For a dashboard page header (title + one action), the terminal-point placement (action at the inline-end = left in RTL) is the better-documented pattern for apps; the start-side placement fits hero/marketing pages, not dashboards.
- **Section count:** 5–7 top-level sections is the sweet spot (Homeroom 6, Stripe ~6 core jobs, Linear 5 sidebar groups). Past ~8 the nav collapses under its own weight — group, don't add.
- **Every section, on open, needs:** a header (title + exactly one primary action), a context strip or filters, the content (list/table/cards), per-row actions where they belong, and a designed empty state that says what to do next (PreSkool renders the grid anyway; Linear shows an empty detail pane) — never a bare "no data".
- **Search:** one global search beats per-list search (Stripe, Linear Cmd+K). A bell icon with a badge is for alerts; a full Inbox section is for things needing action.
- **User menu:** avatar/name in the top bar (inline-end side in RTL = left), logout + settings inside its dropdown — never a bare logout button in the header.
- **List → detail:** the Stripe drill-down — click a row, get a detail page with the same layout grammar, objects linked to each other. One pattern learned once, reused everywhere.
- **Status:** always a chip with text + colour, never colour alone; semantic colours fixed per meaning (done green, pending amber, overdue red).

## Apply to our portal (proposals — NOT decided)
1. **Palette proposal (plainly stated, user decides):** palette 1 above — the semantic education palette (white bg, lesson blue #64B5F6, exercise green #81C784, exam yellow #FFD166, grade red #E57373, grey #B0BEC5) — fits a school portal better than navy/cream/red, because the colours carry meaning parents already read: blue = lessons, green = done, yellow = exams, red = needs attention. The chosen navy/cream/red is still valid — warmer and more distinctive — but it is a generic e-commerce palette; it says nothing about school. If the user keeps navy/cream/red, keep the part-1 fix (#C1272D for buttons/text, #FF3B3B accents only).
2. **Rule proposal:** use **70/25/5** instead of 60/30/10 for the portal — calmer and more professional: 70% cream/white, 25% navy structure, 5% red accent. A parent portal should whisper its accent; 10% red shouts on a fees page. (Also a proposal, not a decision.)
3. **Primary button:** put the page-header action at the inline-end (top-left in RTL) and the title at the start (top-right) — the terminal-point pattern from §4. One primary action per view, inside the header or inside a detail dialog (Homeroom pattern), never a row of equal buttons.
4. **Sections:** keep the portal's 6 sections (homework, grades, fees, messages, events, notifications) — that is exactly the sweet spot; do not add a 7th without grouping two together.
5. **Every section opens with:** header + one action + content + a real empty state ("لا توجد واجبات هذا الأسبوع" + what to do), following PreSkool's never-jump layout.
6. **Parent view:** copy Homeroom/Akauntme — child switcher at the very top of the page (above everything), fees with a pay action inside a dialog, attendance alerts as chips.
7. **Grades + attendance:** copy PreSkool — status chips with text (done/pending/overdue), a small heatmap-style attendance grid, and a progress rail ("12 من 14 واجبًا تم تسليمها").
8. **Grades detail:** copy Stripe's drill-down — click a grade row, open a detail view with the same layout grammar (score + subject on top, then teacher comment, then history).
9. **Search + notifications:** add a single search box in the top bar (searches homework, grades, messages) and keep notifications as a section with an unread badge, not a bare bell.
10. **User menu:** move logout into an avatar/name dropdown at the top-left (inline-end), with the school name top-right — instead of the current bare logout button in the header.
