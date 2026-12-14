import jsPDF, { TextOptionsLight } from 'jspdf';
import autoTable, { CellHookData, UserOptions } from 'jspdf-autotable';

export const ARABIC_CHAR_REGEX =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

const COMBINING_MARK_REGEX =
  /^[\u064B-\u065F\u0670\u06D6-\u06ED\u0300-\u036F\u200D]$/;

const DIACRITIC_REGEX = /[\u064B-\u065F\u0670\u06D6-\u06ED]/;
const BIDI_CONTROL_REGEX = /[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

/**
 * Pass-through textOptions for jsPDF so its internal BiDi engine does not
 * double-process or scramble already-shaped/visually-ordered RTL strings.
 */
export const PDF_VISUAL_TEXT_OPTIONS = {
  isInputVisual: false,
  isOutputVisual: false,
  isInputRtl: false,
  isOutputRtl: false,
  isSymmetricSwapping: false,
} as const;

type ArabicFormTuple = readonly [
  isolated: number,
  final: number,
  initial?: number,
  medial?: number,
];

const ARABIC_FORMS: Record<number, ArabicFormTuple> = {
  0x0621: [0xfe80, 0xfe80], // ء
  0x0622: [0xfe81, 0xfe82], // آ
  0x0623: [0xfe83, 0xfe84], // أ
  0x0624: [0xfe85, 0xfe86], // ؤ
  0x0625: [0xfe87, 0xfe88], // إ
  0x0626: [0xfe89, 0xfe8a, 0xfe8b, 0xfe8c], // ئ
  0x0627: [0xfe8d, 0xfe8e], // ا
  0x0628: [0xfe8f, 0xfe90, 0xfe91, 0xfe92], // ب
  0x0629: [0xfe93, 0xfe94], // ة
  0x062a: [0xfe95, 0xfe96, 0xfe97, 0xfe98], // ت
  0x062b: [0xfe99, 0xfe9a, 0xfe9b, 0xfe9c], // ث
  0x062c: [0xfe9d, 0xfe9e, 0xfe9f, 0xfea0], // ج
  0x062d: [0xfea1, 0xfea2, 0xfea3, 0xfea4], // ح
  0x062e: [0xfea5, 0xfea6, 0xfea7, 0xfea8], // خ
  0x062f: [0xfea9, 0xfeaa], // د
  0x0630: [0xfeab, 0xfeac], // ذ
  0x0631: [0xfead, 0xfeae], // ر
  0x0632: [0xfeaf, 0xfeb0], // ز
  0x0633: [0xfeb1, 0xfeb2, 0xfeb3, 0xfeb4], // س
  0x0634: [0xfeb5, 0xfeb6, 0xfeb7, 0xfeb8], // ش
  0x0635: [0xfeb9, 0xfeba, 0xfebb, 0xfebc], // ص
  0x0636: [0xfebd, 0xfebe, 0xfebf, 0xfec0], // ض
  0x0637: [0xfec1, 0xfec2, 0xfec3, 0xfec4], // ط
  0x0638: [0xfec5, 0xfec6, 0xfec7, 0xfec8], // ظ
  0x0639: [0xfec9, 0xfeca, 0xfecb, 0xfecc], // ع
  0x063a: [0xfecd, 0xfece, 0xfecf, 0xfed0], // غ
  0x0640: [0x0640, 0x0640, 0x0640, 0x0640], // ـ tatweel
  0x0641: [0xfed1, 0xfed2, 0xfed3, 0xfed4], // ف
  0x0642: [0xfed5, 0xfed6, 0xfed7, 0xfed8], // ق
  0x0643: [0xfed9, 0xfeda, 0xfedb, 0xfedc], // ك
  0x0644: [0xfedd, 0xfede, 0xfedf, 0xfee0], // ل
  0x0645: [0xfee1, 0xfee2, 0xfee3, 0xfee4], // م
  0x0646: [0xfee5, 0xfee6, 0xfee7, 0xfee8], // ن
  0x0647: [0xfee9, 0xfeea, 0xfeeb, 0xfeec], // ه
  0x0648: [0xfeed, 0xfeee], // و
  0x0649: [0xfeef, 0xfef0], // ى
  0x064a: [0xfef1, 0xfef2, 0xfef3, 0xfef4], // ي
  0x0671: [0xfb50, 0xfb51], // ٱ
  0x067e: [0xfb56, 0xfb57, 0xfb58, 0xfb59], // پ
  0x0686: [0xfb7a, 0xfb7b, 0xfb7c, 0xfb7d], // چ
  0x06a4: [0xfb6a, 0xfb6b, 0xfb6c, 0xfb6d], // ڤ
  0x06af: [0xfb92, 0xfb93, 0xfb94, 0xfb95], // گ
  0x06cc: [0xfbfc, 0xfbfd, 0xfbfe, 0xfbff], // ی
};

const LAM_ALEF_LIGATURES: Record<number, readonly [isolated: number, final: number]> = {
  0x0622: [0xfef5, 0xfef6], // لآ
  0x0623: [0xfef7, 0xfef8], // لأ
  0x0625: [0xfef9, 0xfefa], // لإ
  0x0627: [0xfefb, 0xfefc], // لا
};

const MIRROR_BRACKETS: Record<string, string> = {
  '(': ')',
  ')': '(',
  '[': ']',
  ']': '[',
  '{': '}',
  '}': '{',
  '<': '>',
  '>': '<',
  '«': '»',
  '»': '«',
  '‹': '›',
  '›': '‹',
};

let cachedAmiriRegularBase64: string | null = null;
let cachedAmiriBoldBase64: string | null = null;

async function loadFontBase64(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load font from ${url}: ${response.statusText}`);
  }
  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

const visualPassThroughDocs = new WeakSet<jsPDF>();

/**
 * Prevents jsPDF's built-in `preProcessText` hook (`processArabic` / `resolveLigatures`)
 * from re-shaping or falsely ligating (e.g. visual ﻟ + ﺎ -> ﻻ) strings that have
 * already been reshaped and reordered to visual order using `PDF_VISUAL_TEXT_OPTIONS`.
 * Strictly scoped to the given `jsPDF` instance.
 */
export function installVisualPdfTextPassThrough(doc: jsPDF): void {
  if (visualPassThroughDocs.has(doc)) return;
  visualPassThroughDocs.add(doc);

  const events = (doc.internal as unknown as {
    events?: { getTopics?: () => Record<string, Record<string, [((...args: unknown[]) => unknown), boolean]>> };
  })?.events;
  const topics = events?.getTopics?.();
  const preProcessTopic = topics?.preProcessText;
  if (!preProcessTopic) return;

  for (const key of Object.keys(preProcessTopic)) {
    const entry = preProcessTopic[key];
    if (!Array.isArray(entry) || typeof entry[0] !== 'function') continue;
    const originalFn = entry[0];
    entry[0] = function (this: unknown, payload: unknown, ...rest: unknown[]) {
      if (
        payload &&
        typeof payload === 'object' &&
        'options' in payload &&
        (payload as { options?: Record<string, unknown> }).options?.isInputVisual === false &&
        (payload as { options?: Record<string, unknown> }).options?.isOutputVisual === false
      ) {
        return payload;
      }
      return originalFn.call(this, payload, ...rest);
    };
  }
}

/**
 * Registers the bundled Amiri Regular & Bold TTF fonts on a jsPDF instance
 * and caches them in memory across exports (no external network requests).
 */
export async function ensureArabicPdfFonts(doc: jsPDF): Promise<boolean> {
  installVisualPdfTextPassThrough(doc);
  try {
    if (!cachedAmiriRegularBase64) {
      cachedAmiriRegularBase64 = await loadFontBase64('/fonts/Amiri-Regular.ttf');
    }
    if (!cachedAmiriBoldBase64) {
      cachedAmiriBoldBase64 = await loadFontBase64('/fonts/Amiri-Bold.ttf');
    }

    doc.addFileToVFS('Amiri-Regular.ttf', cachedAmiriRegularBase64);
    doc.addFileToVFS('Amiri-Bold.ttf', cachedAmiriBoldBase64);
    doc.addFont('Amiri-Regular.ttf', 'Amiri', 'normal');
    doc.addFont('Amiri-Bold.ttf', 'Amiri', 'bold');
    doc.setFont('Amiri', 'normal');
    return true;
  } catch (error) {
    console.warn('Could not load bundled Amiri fonts for PDF export:', error);
    return false;
  }
}

export function setCachedArabicFontsForTest(regularBase64: string | null, boldBase64: string | null): void {
  cachedAmiriRegularBase64 = regularBase64;
  cachedAmiriBoldBase64 = boldBase64;
}

export function containsArabic(text: string | number | null | undefined): boolean {
  if (text === null || text === undefined) return false;
  return ARABIC_CHAR_REGEX.test(String(text));
}

function isJoiningBaseLetter(code: number): boolean {
  return Boolean(ARABIC_FORMS[code]);
}

function canConnectAfter(code: number): boolean {
  const forms = ARABIC_FORMS[code];
  return Boolean(forms && forms.length >= 3);
}

function canConnectBefore(code: number): boolean {
  const forms = ARABIC_FORMS[code];
  return Boolean(forms && forms.length >= 2);
}

/**
 * Reshapes Arabic letters into contextual Presentation Forms-B glyphs
 * (isolated, initial, medial, final + Lam-Alef ligatures) while keeping
 * logical reading order and handling diacritics transparently.
 * Safe and idempotent on already-shaped strings.
 */
export function reshapeArabicLogical(input: string): string {
  if (!input) return '';

  const normalized = input
    .replace(BIDI_CONTROL_REGEX, '')
    .replace(/\u00A0/g, ' ')
    .normalize('NFC');

  if (!ARABIC_CHAR_REGEX.test(normalized)) {
    return normalized;
  }

  const chars = Array.from(normalized);
  const n = chars.length;

  // Map each character index to the previous/next non-diacritic character index
  const prevBaseIdx = new Array<number>(n).fill(-1);
  let lastBase = -1;
  for (let i = 0; i < n; i++) {
    prevBaseIdx[i] = lastBase;
    if (!DIACRITIC_REGEX.test(chars[i])) {
      lastBase = i;
    }
  }

  const nextBaseIdx = new Array<number>(n).fill(-1);
  let upcomingBase = -1;
  for (let i = n - 1; i >= 0; i--) {
    nextBaseIdx[i] = upcomingBase;
    if (!DIACRITIC_REGEX.test(chars[i])) {
      upcomingBase = i;
    }
  }

  let output = '';
  for (let i = 0; i < n; i++) {
    const ch = chars[i];
    const code = ch.charCodeAt(0);

    if (!isJoiningBaseLetter(code)) {
      output += ch;
      continue;
    }

    const pIdx = prevBaseIdx[i];
    const nIdx = nextBaseIdx[i];
    const prevCode = pIdx >= 0 ? chars[pIdx].charCodeAt(0) : -1;
    const nextCode = nIdx >= 0 ? chars[nIdx].charCodeAt(0) : -1;

    // Handle Lam + Alef ligatures (even when diacritics appear between ل and ا/أ/إ/آ)
    if (code === 0x0644 && nIdx >= 0 && LAM_ALEF_LIGATURES[nextCode]) {
      const connectsFromPrev =
        prevCode >= 0 && canConnectAfter(prevCode) && canConnectBefore(code);
      const ligPair = LAM_ALEF_LIGATURES[nextCode];
      output += String.fromCharCode(connectsFromPrev ? ligPair[1] : ligPair[0]);

      // Preserve any diacritics that appeared between ل and the Alef
      for (let m = i + 1; m < nIdx; m++) {
        output += chars[m];
      }
      // Also consume diacritics immediately trailing the Alef? Let normal loop handle them.
      i = nIdx;
      continue;
    }

    const forms = ARABIC_FORMS[code];
    const connectsPrev =
      prevCode >= 0 && canConnectAfter(prevCode) && canConnectBefore(code);
    const connectsNext =
      nextCode >= 0 && canConnectAfter(code) && canConnectBefore(nextCode);

    let formIdx = 0; // isolated
    if (connectsPrev && connectsNext && forms[3] !== undefined) {
      formIdx = 3; // medial
    } else if (connectsNext && forms[2] !== undefined) {
      formIdx = 2; // initial
    } else if (connectsPrev && forms[1] !== undefined) {
      formIdx = 1; // final
    }

    output += String.fromCharCode(forms[formIdx] ?? code);
  }

  return output;
}

type RunKind = 'rtl' | 'ltr' | 'neutral';

interface TextRun {
  kind: RunKind;
  text: string;
}

const LATIN_LETTER_RE = /[A-Za-zÀ-ÖØ-öø-ÿ\u0100-\u024F]/;
const DIGIT_RE = /[0-9]/;
const LTR_TOKEN_RE =
  /^(?:[A-Za-zÀ-ÖØ-öø-ÿ\u0100-\u024F][A-Za-zÀ-ÖØ-öø-ÿ\u0100-\u024F0-9]*(?:[.'’_+@-][A-Za-zÀ-ÖØ-öø-ÿ\u0100-\u024F0-9]+)*|[#$€£]?\d+(?:[/:.,-]\d+)*(?:%|°|px|mm|cm|km|kg|mg|ml|h|s)?|N°)/;

function splitGraphemeClusters(text: string): string[] {
  const clusters: string[] = [];
  for (const ch of text) {
    if (COMBINING_MARK_REGEX.test(ch) && clusters.length > 0) {
      clusters[clusters.length - 1] += ch;
    } else {
      clusters.push(ch);
    }
  }
  return clusters;
}

function reverseRtlSegment(segment: string): string {
  const clusters = splitGraphemeClusters(segment);
  return clusters
    .reverse()
    .map((cluster) => (cluster.length === 1 && MIRROR_BRACKETS[cluster] ? MIRROR_BRACKETS[cluster] : cluster))
    .join('');
}

function tokenizeLineToRuns(line: string): TextRun[] {
  const runs: TextRun[] = [];
  let i = 0;

  const pushRun = (kind: RunKind, text: string) => {
    if (!text) return;
    const prev = runs[runs.length - 1];
    if (prev && prev.kind === kind) {
      prev.text += text;
    } else {
      runs.push({ kind, text });
    }
  };

  while (i < line.length) {
    const slice = line.slice(i);

    // Check explicit LTR tokens (Latin words, acronyms like BO1/LABO/RH/PDF, #1810, dates 14/12/2026, numbers)
    const ltrMatch = slice.match(LTR_TOKEN_RE);
    if (ltrMatch && ltrMatch[0]) {
      const token = ltrMatch[0];
      // Ensure a standalone symbol without Latin/digit doesn't match (LTR_TOKEN_RE guarantees letter/digit/N°)
      pushRun('ltr', token);
      i += token.length;
      continue;
    }

    const ch = line[i];
    if (ARABIC_CHAR_REGEX.test(ch) || COMBINING_MARK_REGEX.test(ch)) {
      pushRun('rtl', ch);
      i += 1;
      continue;
    }

    // Check if neutral character sits inside a Latin/digit span like "user-name" or "LABO / RH"
    pushRun('neutral', ch);
    i += 1;
  }

  return runs;
}

function isLtrSpanConnector(text: string): boolean {
  // Whitespace or common connectors inside Latin/numeric expressions
  return /^[\s\-/:.,+&]+$/.test(text);
}

/**
 * Merges multi-word LTR phrases & parenthesized LTR groups like:
 * - "Département Technique (BO1)"
 * - "LABO (2022)"
 * - "(#1810 LABO)"
 * - "14/12/2026 - 16/12/2026" (only when both sides are LTR!)
 * while keeping RTL-adjacent separators and Arabic parenthesized groups separate.
 */
function mergeLtrRuns(rawRuns: TextRun[]): TextRun[] {
  let runs = rawRuns.map((r) => ({ ...r }));

  let changed = true;
  while (changed) {
    changed = false;
    const next: TextRun[] = [];

    for (let i = 0; i < runs.length; i++) {
      const curr = runs[i];

      // Merge: LTR + neutral(connector) + LTR -> single LTR
      // Exception: if a dash/pipe separates e.g. "2022 - العدد", right side isn't LTR so it won't merge.
      if (
        curr.kind === 'ltr' &&
        i + 2 < runs.length &&
        runs[i + 1].kind === 'neutral' &&
        isLtrSpanConnector(runs[i + 1].text) &&
        !runs[i + 1].text.includes('|') &&
        runs[i + 2].kind === 'ltr'
      ) {
        const merged: TextRun = {
          kind: 'ltr',
          text: curr.text + runs[i + 1].text + runs[i + 2].text,
        };
        // Replace in-place and re-run to absorb multi-word sequences
        runs = [...runs.slice(0, i), merged, ...runs.slice(i + 3)];
        changed = true;
        break;
      }

      // Merge parenthesized pure-LTR expression: "(" + LTR + ")" -> LTR "(...)"
      if (
        curr.kind === 'neutral' &&
        curr.text.endsWith('(') &&
        i + 2 < runs.length &&
        runs[i + 1].kind === 'ltr' &&
        runs[i + 2].kind === 'neutral' &&
        runs[i + 2].text.startsWith(')')
      ) {
        const leading = curr.text.slice(0, -1);
        const trailing = runs[i + 2].text.slice(1);
        const parenLtr: TextRun = {
          kind: 'ltr',
          text: `(${runs[i + 1].text})`,
        };
        const replacement: TextRun[] = [];
        if (leading) replacement.push({ kind: 'neutral', text: leading });
        replacement.push(parenLtr);
        if (trailing) replacement.push({ kind: 'neutral', text: trailing });
        runs = [...runs.slice(0, i), ...replacement, ...runs.slice(i + 3)];
        changed = true;
        break;
      }

      // Merge bracketed pure-LTR expression: "[" + LTR + "]" -> LTR "[...]"
      if (
        curr.kind === 'neutral' &&
        curr.text.endsWith('[') &&
        i + 2 < runs.length &&
        runs[i + 1].kind === 'ltr' &&
        runs[i + 2].kind === 'neutral' &&
        runs[i + 2].text.startsWith(']')
      ) {
        const leading = curr.text.slice(0, -1);
        const trailing = runs[i + 2].text.slice(1);
        const bracketLtr: TextRun = {
          kind: 'ltr',
          text: `[${runs[i + 1].text}]`,
        };
        const replacement: TextRun[] = [];
        if (leading) replacement.push({ kind: 'neutral', text: leading });
        replacement.push(bracketLtr);
        if (trailing) replacement.push({ kind: 'neutral', text: trailing });
        runs = [...runs.slice(0, i), ...replacement, ...runs.slice(i + 3)];
        changed = true;
        break;
      }

      next.push(curr);
    }

    if (!changed) {
      runs = next;
    }
  }

  return runs;
}

/**
 * Converts a single logical line (already Arabic-reshaped) into visual left-to-right
 * glyph order suitable for PDF rendering.
 * Preserves pure LTR lines untouched and keeps numbers/codes/Latin tokens LTR
 * inside RTL Arabic sentences.
 */
export function reorderVisualLine(shapedLine: string, forceRtlBase?: boolean): string {
  if (!shapedLine) return '';

  const hasAr = ARABIC_CHAR_REGEX.test(shapedLine);
  if (!hasAr) {
    return shapedLine;
  }

  // Determine base paragraph direction: RTL if Arabic appears or forceRtlBase is true
  const isRtlParagraph = forceRtlBase ?? true;
  if (!isRtlParagraph && !LATIN_LETTER_RE.test(shapedLine) && !DIGIT_RE.test(shapedLine)) {
    return reverseRtlSegment(shapedLine);
  }

  const runs = mergeLtrRuns(tokenizeLineToRuns(shapedLine));

  // Coalesce neutral tokens into neighboring RTL runs so punctuation like ":" or "—"
  // or "(عاجل)" moves naturally inside RTL segments, leaving only LTR runs intact.
  const coalesced: TextRun[] = [];
  for (const run of runs) {
    if (run.kind === 'ltr') {
      coalesced.push(run);
    } else {
      const prev = coalesced[coalesced.length - 1];
      if (prev && prev.kind === 'rtl') {
        prev.text += run.text;
      } else {
        coalesced.push({ kind: 'rtl', text: run.text });
      }
    }
  }

  // Visual left-to-right order of an RTL paragraph is the reverse of logical run order,
  // with RTL segments reversed (with bracket mirroring) and LTR segments kept LTR.
  const visualParts = coalesced
    .reverse()
    .map((run) => (run.kind === 'ltr' ? run.text : reverseRtlSegment(run.text)));

  return visualParts.join('');
}

/**
 * Shapes Arabic glyphs and applies deterministic BiDi RTL visual ordering.
 * When `maxWidth` and `doc` are supplied, splits long logical lines with
 * `doc.splitTextToSize(...)` BEFORE applying BiDi reversal so multi-line text
 * reads top-to-bottom and right-to-left without scrambled line order.
 */
export function formatArabicPdfText(
  text: string | number | null | undefined,
  maxWidth?: number,
  doc?: jsPDF
): string {
  if (text === null || text === undefined) return '';
  const raw = String(text);
  if (!raw) return '';

  const shapedLogical = reshapeArabicLogical(raw);

  if (maxWidth && maxWidth > 0 && doc && typeof doc.splitTextToSize === 'function') {
    const splitLines = doc.splitTextToSize(shapedLogical, maxWidth) as string[];
    return splitLines.map((line) => reorderVisualLine(line)).join('\n');
  }

  return shapedLogical
    .split(/\r\n|\r|\n/)
    .map((line) => reorderVisualLine(line))
    .join('\n');
}

/**
 * Draws single-line or multi-line Arabic/mixed/LTR text onto jsPDF using
 * bundled Amiri metrics and deterministic visual ordering (no jsPDF BiDi double-pass).
 */
export function drawPdfText(
  doc: jsPDF,
  text: string | number | null | undefined,
  x: number,
  y: number,
  options: TextOptionsLight & { maxWidth?: number } = {}
): void {
  installVisualPdfTextPassThrough(doc);
  const { maxWidth, ...restOptions } = options;
  const formatted = formatArabicPdfText(text, maxWidth, doc);
  if (!formatted) return;

  const lines = formatted.split('\n');
  if (lines.length === 1) {
    doc.text(lines[0], x, y, {
      ...restOptions,
      ...PDF_VISUAL_TEXT_OPTIONS,
    });
    return;
  }

  const k = doc.internal.scaleFactor || 1;
  const fontSizePt = doc.getFontSize();
  const lineHeightFactor =
    typeof doc.getLineHeightFactor === 'function' ? doc.getLineHeightFactor() : 1.15;
  const lineHeightUnits = (fontSizePt / k) * lineHeightFactor;

  let currentY = y;
  for (const line of lines) {
    doc.text(line, x, currentY, {
      ...restOptions,
      ...PDF_VISUAL_TEXT_OPTIONS,
    });
    currentY += lineHeightUnits;
  }
}

export interface RtlAutoTableOptions extends UserOptions {
  rtl?: boolean;
  activeFont?: string;
}

/**
 * Executes `jspdf-autotable` with full Arabic shaping, line-wrap-before-BiDi-reversal,
 * and pass-through `textOptions` so headers, single-line cells, badges, dates, and
 * multi-line subjects render connected, right-to-left, and top-to-bottom.
 */
export function runRtlAutoTable(doc: jsPDF, options: RtlAutoTableOptions): void {
  installVisualPdfTextPassThrough(doc);
  const { rtl = true, activeFont = 'Amiri', didParseCell, willDrawCell, ...tableOptions } = options;
  const reorderedCells = new WeakSet<object>();

  const mergedStyles = {
    font: activeFont,
    halign: rtl ? ('right' as const) : ('left' as const),
    ...(tableOptions.styles || {}),
  };

  const mergedHeadStyles = {
    font: activeFont,
    fontStyle: 'bold' as const,
    halign: rtl ? ('right' as const) : ('left' as const),
    ...(tableOptions.headStyles || {}),
  };

  autoTable(doc, {
    ...tableOptions,
    styles: mergedStyles,
    headStyles: mergedHeadStyles,
    didParseCell: (data: CellHookData) => {
      if (didParseCell) {
        didParseCell(data);
      }

      data.cell.styles.font = activeFont;
      data.cell.styles.textOptions = { ...PDF_VISUAL_TEXT_OPTIONS };

      if (Array.isArray(data.cell.text)) {
        data.cell.text = data.cell.text.map((line) => reshapeArabicLogical(String(line ?? '')));
      }
    },
    willDrawCell: (data: CellHookData) => {
      if (!reorderedCells.has(data.cell)) {
        reorderedCells.add(data.cell);
        if (Array.isArray(data.cell.text)) {
          data.cell.text = data.cell.text.map((line) =>
            reorderVisualLine(String(line ?? ''), rtl || containsArabic(line))
          );
        }
      }

      if (willDrawCell) {
        return willDrawCell(data);
      }
      return undefined;
    },
  });
}
