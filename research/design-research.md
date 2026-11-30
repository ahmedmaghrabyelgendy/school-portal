# Design research for the school portal redesign
Date: 2026-11-30. Goal: make an Arabic RTL school portal (parents / teachers / admin) look like a modern dashboard, using the chosen 60/30/10 palette: 60% cream `#FBF7EF`, 30% navy `#14213D`, 10% red `#FF3B3B`. Sources are linked; contrast ratios were computed (WCAG formula), not quoted.

## 1. Dashboard layout patterns
- **App shell:** three regions — top bar (logo/school name, user, logout), content area with a page header (title + one primary action), and the page body. Keep the shell identical on every page. A sidebar is the SaaS default (240px, collapses on mobile), but for a portal with 5–7 sections, top tabs under the header work and are simpler; what matters is one consistent nav, not which one. Sources: https://daisyui.org/blog/build-saas-dashboard-layout/ , https://horizonx.so/blog/saas-dashboard-design-that-converts
- **KPI strip first:** 3–4 stat cards in a row directly under the header (big number 32–48px bold, small muted label above it, context line below). 4 cards per row on desktop is plenty. Source: https://skillmd.com/skills/nomarj/dashboard-patterns
- **Three-tier hierarchy:** Tier 1 KPI cards → Tier 2 main content (tables/lists) → Tier 3 details. Never give every metric equal weight. Source: https://www.uiugur.com/blog/saas-dashboard-ui-ux-design-guide
- **Spacing system (8px grid, pick one scale and never mix):** card padding 16–24px, gap between cards 16px, gap between groups 24px. White space — not dividers — is the separator between groups. Max 2 shadow levels; use borders instead of shadows where possible. Sources: skillmd dashboard-patterns, uiugur guide.
- **Cards:** uniform padding, one accent only per card (e.g. a 3px coloured top border or left border in RTL: right border). Signal importance by size/position, not by adding chrome.
- **Tables:** sticky header, right-aligned numbers (in RTL: numbers stay LTR), row separators only, status as a chip with text + colour (never colour alone, WCAG 1.4.1).
- **Empty/loading/error states** are designed on day one, not as an afterthought.
- **Progressive disclosure:** show what the user needs now; hide advanced actions behind a secondary screen.

## 2. Colour: 60/30/10 in practice + contrast
- Mapping (all sources agree): 60% = page background + card surfaces (light neutral); 30% = header, nav, headings, structure; 10% = primary buttons, active states, badges, one highlight per view. Sources: https://themeandcolor.com/blog/60-30-10-color-rule , https://www.pixelbright.net/what-is-the-60-30-10-color-rule-and-how-to-apply-it-to-web-design/ , https://fxcolorstudio.com/blog/the-60-30-10-color-rule
- **Our exact shades, computed contrast (WCAG AA needs ≥4.5:1 normal text, ≥3:1 large text):**
  - Navy `#14213D` on cream `#FBF7EF` = 14.95:1 ✓ (headings, text)
  - White on navy `#14213D` = 15.97:1 ✓ (top bar, navy buttons)
  - Ink `#1C2430` on cream = 14.62:1 ✓ (body text)
  - Muted `#5A6472` on cream = 5.61:1 ✓ (secondary text)
  - **White on bright red `#FF3B3B` = 3.53:1 ✗ FAILS AA for normal text** (passes only for large/bold text)
  - **Red `#FF3B3B` text on cream = 3.31:1 ✗ FAILS for body text**
  - Darker red `#C1272D` on cream = 5.47:1 ✓; white on `#C1272D` = 5.84:1 ✓
- **Fix (keeps the user's palette, changes only the red's job):** use `#FF3B3B` only for non-text accents (3px card top border, dots, icon fills, progress fill). Use `#C1272D` for red button fills and red text. White button text must be ≥16px bold. This is the same lesson as the fxcolorstudio example: a bright orange `#F97316` (2.8:1) fails, the burnt version `#C2410C` (5.2:1) passes.
- **Example palettes pairing navy + cream + warm accent (real, citable):**
  - Professional: 60% `#F5F5F5`, 30% `#1E3A8A`, 10% gold `#FFD700` — themeandcolor.com
  - SaaS/B2B: 60% `#F7F9FC` + `#FFFFFF`, 30% `#1B2A4A`, 10% `#FF6B35` — pixelbright.net
  - Warm off-white + burnt orange: bg `#FAF6EF`, text `#1C1C1C`, accent `#C2410C` (15.8:1) — https://www.b12.io/resource-center/website-design/website-color-schemes/
  - Warm cream/navy/burnt orange: 60% `#F5F1E8`, 30% `#1F3B57`, 10% `#E07A2E` — https://everyapp.pro/guides/60-30-10-color-rule
  - Navy + brick red: `#EDE8E9`, `#24344D`, `#A64B3C` — https://eyrou.com/palettes/?color=brick
  - Navy/cream/coral/teal: `#001F41`, `#FFF1DA`, `#D95C4A`, `#286C87` — https://www.colorchoose.com/

## 3. Arabic RTL design
- **Fonts (Google Fonts, free):** Cairo (friendly, rounded — good for a school/parent product), Tajawal (clean, neutral, broad 200–900 weights — best default for product UI), IBM Plex Sans Arabic (cleanest Arabic+Latin pairing), Readex Pro (designed for screens, great at small sizes / data), Noto Sans Arabic (bulletproof fallback). Load only weights 400 + 600 + 700. Always pair deliberately with a Latin font (e.g. Inter) — never leave Latin to system fallback. Sources: https://dreamithq.com/blog/bilingual-english-arabic-apps-technical-guide-2026 , https://github.com/Maryeus/rtl-skill/blob/main/SKILL.md
- **Sizes:** Arabic reads ~10–15% smaller than Latin at the same size — body ≥16px (18px for content-heavy pages), line-height 1.7–1.9 body / 1.4–1.5 headings. Headings one step larger than the Latin equivalent. Source: https://github.com/tidyfactor/styler/blob/HEAD/references/memory/typography-arabic.md
- **Never:** positive `letter-spacing` on Arabic (breaks letter joins), per-letter styling/animation, italics or forced uppercase (Arabic has neither — use weight/size for emphasis), very heavy weights at small sizes.
- **RTL mechanics:** `dir="rtl"` on `<html>`; use CSS logical properties (`margin-inline-start`, `padding-inline-end`, `inset-inline-start`) instead of left/right; flexbox/grid flip automatically. Mirror only directional icons (back/forward/reply/send); keep media/play icons as-is. Sidebar goes on the **right** in RTL. Number/date/phone inputs stay `direction: ltr`. Egypt/Levant use Western digits (0–9) in Arabic UI — keep one digit system everywhere. Source: https://www.asphaleiasystems.com/en/services/ui-ux-design/arabic-rtl-design

## 4. Reference designs for a school portal
- **Homeroom (uicookies, free Bootstrap 5 parent/student portal)** — https://uicookies.com/admin-dashboard-templates/ : home screen = today's lessons on a timeline + attendance ring + recent grades + announcements; assignments split To do / Submitted / Graded; parent view switches between children showing fees, permission slips, attendance alerts. Copy: the parent-view switcher and the assignment status split.
- **PreSkool school ERP dashboard** — https://preskool.dreamstechnologies.com/laravel/public/ui-attendance : attendance heatmap (day-per-cell density grid), per-session status chips (Closed / Open / Pending), comparison bars per grade, per-student present/late/absent toggles. Copy: status chips + heatmap-style attendance.
- **Enterprise SaaS school management system (Behance, RTL)** — https://www.behance.net/gallery/204124013/An-enterprise-SaaS-school-management-system : full RTL design system for an Iranian SMS; dark blue + light green scheme; 1.125 type scale; dashboard + student page share one structure. Copy: one shared page structure across roles + a strict type scale.
- **School management UI carousel (@websitebetter, Instagram)** — https://www.instagram.com/p/DFJFjTQTDBY/ : student profile (attendance stats, exam table, calendar), parent dashboard (child cards, expense ledger, exam results), admin view (counts, finance, notice board). Copy: role-specific dashboard layouts from one component set.

## Apply to our portal (concrete recommendations)
1. **CSS variables, exact:** `--cream:#FBF7EF; --card:#FFFFFF; --navy:#14213D; --navy-soft:#1E3257; --ink:#1C2430; --muted:#5A6472; --red:#FF3B3B; --red-btn:#C1272D; --red-btn-hover:#9E1F24; --line:#E7DFD2; --gold:#FFD166;` red `#FF3B3B` only for non-text accents; all red buttons/text use `--red-btn`.
2. **Layout:** navy top bar (school name right, user + logout left in RTL) + tab row under it (same tabs on both pages) + max-width 1100px content, 24px section gaps, 16px card gaps. No sidebar — the portal has few sections and tabs are already built.
3. **Font:** Cairo 400/600/700 via Google Fonts with `Tahoma, sans-serif` fallback; body 16px/1.8, h2 20px/600, KPI numbers 32px/700. `letter-spacing: normal` everywhere.
4. **Cards:** white bg, 1px `--line` border, radius 12px, padding 20px, shadow only `0 1px 3px rgba(20,33,61,.08)`; one red 3px top border on the single most important card per view (e.g. fees-due card).
5. **Buttons:** primary = `--red-btn` fill, white bold text, radius 8px, padding 10px 18px; secondary = white bg, 1px navy border, navy text; danger stays muted red text on `#FDECEC`. One primary button per viewport.
6. **Stat strip:** add a 3–4 card KPI row at the top of each role's home view (parent: children count, pending homework, unpaid fees, next event; teacher/admin: students, today's attendance %, pending homework, fees collected) — number 32px navy, label 13px muted above it.
7. **Tables:** header row cream `#F5EFE3` with navy 13px semibold text, row separators only, numbers LTR, status as a chip (navy = done, `--red-btn` = overdue, gold `#FFD166` on navy = pending) with text, never colour alone.
8. **Forms:** labels above inputs (right-aligned in RTL), inputs white with 1px `#CBD3DD` border, radius 8px, focus ring 2px `--red-btn` at 40% opacity; number/phone inputs `direction:ltr`.
9. **Login page:** centred 420px card on cream, navy top bar, school name in 700 Cairo, red primary دخول button; demo-account hint in muted 13px below the form.
10. **Keep:** all element ids, JS hooks, and the 50/50 verify suite green — this is a visual-only pass; delete the leftover POS/clinic CSS classes and fix the broken `.primary`/`.err`/`.row-between` classes found during inspection.
