// Shared PDF helpers, reused from the clinic project (same approach,
// same font trick — do not reinvent): pdfkit draws glyphs exactly as
// given, so Arabic is pre-shaped word by word with arabicPdf and drawn
// at explicit x positions in visual order (see arabicPdf.js for why
// whole lines must not go through doc.text()).
const fs = require('fs');
const path = require('path');
const { shapeWord, visualTokens, logicalWords } = require('./arabicPdf');

const FONT_DIR = path.join(__dirname, '..', 'assets', 'fonts');
const REGULAR = path.join(FONT_DIR, 'NotoNaskhArabic-Regular.ttf');
const BOLD = path.join(FONT_DIR, 'NotoNaskhArabic-Bold.ttf');

// The repo is pushed through GitHub's API, which accepts text files only,
// so the fonts ship as base64 text (.ttf.b64) and are decoded to .ttf on
// first use when the binary is missing (e.g. after a fresh clone).
function ensureFont(ttfPath) {
  if (fs.existsSync(ttfPath)) return;
  const b64Path = ttfPath + '.b64';
  if (!fs.existsSync(b64Path)) throw new Error('Missing font file: ' + ttfPath);
  fs.writeFileSync(ttfPath, Buffer.from(fs.readFileSync(b64Path, 'utf8'), 'base64'));
}
ensureFont(REGULAR);
ensureFont(BOLD);

const MONTHS_AR = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

// 'YYYY-MM-DD' -> '1 ديسمبر 2026': words, not digits-and-dashes, because
// the font has no hyphen glyph and a written-out Arabic date reads better.
function formatDateAr(dateStr) {
  const [y, m, d] = (dateStr || '').split('-').map(Number);
  if (!y || !m || !d) return dateStr || '';
  return `${d} ${MONTHS_AR[m - 1]} ${y}`;
}

// Integer cents -> '5000 جنيه' (whole EGP; fees are whole pounds here).
function formatMoney(cents) {
  return `${Math.round((cents || 0) / 100)} جنيه`;
}

// Register the Arabic fonts on a fresh PDFDocument.
function registerFonts(doc) {
  doc.registerFont('Arabic', REGULAR);
  doc.registerFont('Arabic-Bold', BOLD);
}

// Measure one shaped token at the current font/size.
function tokenWidth(doc, token) {
  return doc.widthOfString(token);
}

// Draw one line of logical text, right-aligned inside x..x+width.
// Tokens are drawn left-to-right in visual order with a real space
// between them. Returns the y after the line.
function drawLine(doc, text, x, y, width, fontSize) {
  const tokens = visualTokens(text);
  if (!tokens.length) return y + fontSize * 1.5;
  const spaceW = doc.widthOfString(' ');
  const widths = tokens.map((t) => tokenWidth(doc, t));
  const total = widths.reduce((a, b) => a + b, 0) + spaceW * (tokens.length - 1);
  let curX = x + width - total;
  for (let i = 0; i < tokens.length; i++) {
    doc.text(tokens[i], curX, y, { lineBreak: false });
    curX += widths[i] + spaceW;
  }
  return y + fontSize * 1.5;
}

// Draw (possibly multi-line) logical text right-aligned in x..x+width.
// Lines are wrapped by MEASURED width (not estimated), and lines stay
// in logical order top-to-bottom. Returns the y after the last line.
function drawAr(doc, text, x, y, width, fontSize, bold = false) {
  doc.font(bold ? 'Arabic-Bold' : 'Arabic').fontSize(fontSize);
  const spaceW = doc.widthOfString(' ');
  const words = logicalWords(text);
  if (!words.length) return y + fontSize * 1.5;
  const lines = [];
  let line = [];
  let lineW = 0;
  for (const w of words) {
    const shaped = shapeWord(w);
    const wW = tokenWidth(doc, shaped);
    const add = line.length ? spaceW + wW : wW;
    if (line.length && lineW + add > width) {
      lines.push(line);
      line = [w];
      lineW = wW;
    } else {
      line.push(w);
      lineW += add;
    }
  }
  if (line.length) lines.push(line);
  for (const ln of lines) {
    y = drawLine(doc, ln.join(' '), x, y, width, fontSize);
  }
  return y;
}

// Draw a short value inside a table cell, right-aligned, on one line.
// Shrinks the font (down to 8pt) rather than overflowing the cell.
function drawCell(doc, text, x, y, width, fontSize, bold = false) {
  let size = fontSize;
  doc.font(bold ? 'Arabic-Bold' : 'Arabic').fontSize(size);
  const tokens = visualTokens(text);
  const spaceW = doc.widthOfString(' ');
  let total = tokens.reduce((a, t) => a + tokenWidth(doc, t), 0) + spaceW * Math.max(0, tokens.length - 1);
  while (total > width - 8 && size > 8) {
    size -= 1;
    doc.fontSize(size);
    total = tokens.reduce((a, t) => a + tokenWidth(doc, t), 0) + doc.widthOfString(' ') * Math.max(0, tokens.length - 1);
  }
  let curX = x + width - 4 - total;
  const widths = tokens.map((t) => tokenWidth(doc, t));
  const sp = doc.widthOfString(' ');
  for (let i = 0; i < tokens.length; i++) {
    doc.text(tokens[i], curX, y, { lineBreak: false });
    curX += widths[i] + sp;
  }
}

// Draw a table: header row (filled) + rows. Columns are laid out
// right-to-left: the first column in the list is the rightmost.
// cols: [{key, title, w}]; rows: array of objects with those keys.
// Returns the y after the last row. Adds a new page when needed.
function drawTable(doc, cols, rows, x, y, width, rowH = 24) {
  const W = width;
  const headY = y;
  doc.rect(x, headY, W, rowH).fill('#e8edf3');
  let cx = x + W;
  doc.fillColor('#14213d');
  for (const c of cols) {
    cx -= c.w;
    drawCell(doc, c.title, cx, headY + 6, c.w, 11, true);
  }
  doc.fillColor('#000000');
  y = headY + rowH;
  for (const row of rows) {
    if (y + rowH > doc.page.height - 50) {
      doc.addPage();
      y = 50;
    }
    doc.rect(x, y, W, rowH).stroke();
    cx = x + W;
    for (const c of cols) {
      cx -= c.w;
      drawCell(doc, String(row[c.key] ?? ''), cx, y + 6, c.w, 11);
    }
    y += rowH;
  }
  return y;
}

// Collect a PDFDocument's output into a Buffer.
function collectPdf(doc) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
}

module.exports = {
  registerFonts, formatDateAr, formatMoney, drawAr, drawCell, drawTable, collectPdf,
};
