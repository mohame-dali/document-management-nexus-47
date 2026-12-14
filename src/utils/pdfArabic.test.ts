import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import jsPDF from 'jspdf';
import {
  ensureArabicPdfFonts,
  formatArabicPdfText,
  reorderVisualLine,
  reshapeArabicLogical,
  setCachedArabicFontsForTest,
} from './pdfArabic';
import { exportTableToPdf, processArabicText } from './pdfExportUtils';
import { generateUserAccessPdf } from './userAccessPdfGenerator';

const amiriRegularB64 = fs
  .readFileSync(path.resolve(process.cwd(), 'public/fonts/Amiri-Regular.ttf'))
  .toString('base64');
const amiriBoldB64 = fs
  .readFileSync(path.resolve(process.cwd(), 'public/fonts/Amiri-Bold.ttf'))
  .toString('base64');

function buildCmapHelpers(doc: jsPDF) {
  const buildRev = (fontStyle: 'normal' | 'bold') => {
    const font = doc.getFont('Amiri', fontStyle);
    const cmap = (font?.metadata as { cmap?: { unicode?: { codeMap?: Record<string, number> } } })
      ?.cmap?.unicode?.codeMap;
    const rev: Record<number, string> = {};
    if (cmap) {
      for (const [cp, gid] of Object.entries(cmap)) {
        if (!rev[gid]) {
          rev[gid] = String.fromCodePoint(Number(cp));
        }
      }
    }
    return { cmap: cmap || {}, rev };
  };

  const reg = buildRev('normal');
  const bold = buildRev('bold');

  const canonicalize = (text: string) =>
    Array.from(text)
      .map((ch) => {
        const cp = ch.codePointAt(0)!;
        const gid = reg.cmap[cp];
        return gid !== undefined && reg.rev[gid] ? reg.rev[gid] : ch;
      })
      .join('');

  return { reg, bold, canonicalize };
}

/**
 * Decodes all Tj hex glyph strings emitted in a jsPDF document's PDF stream
 * back into Unicode characters using the embedded Amiri font cmap.
 */
function decodeEmittedPdfTextBlocks(doc: jsPDF): string[] {
  const dataUri = doc.output('datauristring');
  const base64Part = dataUri.split(',')[1] || '';
  const rawPdf = Buffer.from(base64Part, 'base64').toString('latin1');

  const { reg, bold } = buildCmapHelpers(doc);

  const blocks = rawPdf.match(/BT[\s\S]*?ET/g) || [];
  const results: string[] = [];

  for (const block of blocks) {
    const hexMatch = block.match(/<([0-9a-fA-F]+)>\s*Tj/);
    if (!hexMatch) continue;
    const hex = hexMatch[1];
    let decoded = '';
    for (let i = 0; i < hex.length; i += 4) {
      const gid = parseInt(hex.slice(i, i + 4), 16);
      decoded += reg.rev[gid] || bold.rev[gid] || '?';
    }
    results.push(decoded);
  }

  return results;
}

describe('pdfArabic & PDF exports', () => {
  let savedDocs: Array<{ doc: jsPDF; name: string }> = [];
  let initHook: [string, (this: jsPDF) => void] | null = null;

  beforeEach(() => {
    setCachedArabicFontsForTest(amiriRegularB64, amiriBoldB64);
    savedDocs = [];
    const hookFn = function (this: jsPDF) {
      vi.spyOn(this, 'save').mockImplementation((name?: string) => {
        savedDocs.push({ doc: this, name: name || '' });
        return this;
      });
    };
    initHook = ['initialized', hookFn];
    (jsPDF.API.events as unknown[]).push(initHook);
  });

  afterEach(() => {
    if (initHook) {
      const idx = (jsPDF.API.events as unknown[]).indexOf(initHook);
      if (idx >= 0) {
        (jsPDF.API.events as unknown[]).splice(idx, 1);
      }
      initHook = null;
    }
    vi.restoreAllMocks();
    setCachedArabicFontsForTest(null, null);
  });

  it('reshapes connected Arabic forms, Lam-Alef ligatures, and diacritics idempotently', () => {
    const serial = reshapeArabicLogical('الرقم التسلسلي');
    expect(serial).toBe(
      '\uFE8D\uFEDF\uFEAE\uFED7\uFEE2 \uFE8D\uFEDF\uFE98\uFEB4\uFEE0\uFEB4\uFEE0\uFEF2'
    );
    expect(reshapeArabicLogical(serial)).toBe(serial);

    const status = reshapeArabicLogical('بانتظار المعالجة');
    expect(status).toBe(
      '\uFE91\uFE8E\uFEE7\uFE98\uFEC8\uFE8E\uFEAD \uFE8D\uFEDF\uFEE4\uFECC\uFE8E\uFEDF\uFEA0\uFE94'
    );

    const ligature = reshapeArabicLogical('الإسلام والسلام');
    // إ after ل forms \uFEF9 (لا with hamza below final) and ل+ا forms \uFEFC
    expect(ligature).toContain('\uFEF9');
    expect(ligature).toContain('\uFEFC');

    // Diacritics must NOT break joining between ي + س + ل + م
    const diacritics = reshapeArabicLogical('يُسلّم');
    // ي initial (\uFEF3), س medial (\uFEB4), ل medial (\uFEE0), م final (\uFEE2)
    expect(diacritics).toBe('\uFEF3\u064F\uFEB4\uFEE0\u0651\uFEE2');
  });

  it('keeps numbers, dates, serial codes, and Latin/French tokens LTR inside RTL sentences', () => {
    const line1 = formatArabicPdfText('سنة 2022 - العدد الإجمالي: 45 وثيقة (#1810 LABO)');
    expect(line1.startsWith('(#1810 LABO) ')).toBe(true);
    expect(line1).toContain(' 45 ');
    expect(line1).toContain(' 2022 ');

    const line2 = formatArabicPdfText('طلب تزويد مخبر LABO (2022)');
    expect(line2.startsWith('LABO (2022) ')).toBe(true);

    const line3 = formatArabicPdfText(
      'مراسلة واردة من Département Technique (BO1) بخصوص صيانة أجهزة 2025/2026'
    );
    expect(line3.startsWith('2025/2026 ')).toBe(true);
    expect(line3).toContain(' Département Technique (BO1) ');

    const line4 = formatArabicPdfText('تقرير الحضور اليومي (14/12/2026)');
    expect(line4.startsWith('(14/12/2026) ')).toBe(true);

    const pureDate = formatArabicPdfText('14/12/2026');
    expect(pureDate).toBe('14/12/2026');

    const pureCode = formatArabicPdfText('#1810');
    expect(pureCode).toBe('#1810');

    // Combining marks stay attached to their base glyph after visual reversal
    const visualDiacritic = reorderVisualLine(reshapeArabicLogical('يُسلّم'));
    expect(visualDiacritic).toBe('\uFEE2\uFEE0\u0651\uFEB4\uFEF3\u064F');
  });

  it('splits long logical Arabic lines BEFORE reversing so multi-line text reads top-to-bottom', async () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    await ensureArabicPdfFonts(doc);
    doc.setFont('Amiri', 'normal');
    doc.setFontSize(9);

    const longSubject =
      'السطر الأول حول تزويد مخبر التحاليل بمستلزمات طبية رقم #1810 قسم LABO بتاريخ 14/12/2026 بصفة عاجلة جدا';
    const wrapped = formatArabicPdfText(longSubject, 55, doc);
    const lines = wrapped.split('\n');

    expect(lines.length).toBeGreaterThanOrEqual(2);
    // First (top) line must contain the START of the sentence ("الأول" / "السطر"), NOT the end ("جدا")
    const firstWordReversed = reorderVisualLine(reshapeArabicLogical('السطر'));
    const lastWordReversed = reorderVisualLine(reshapeArabicLogical('جدا'));
    expect(lines[0]).toContain(firstWordReversed);
    expect(lines[lines.length - 1]).toContain(lastWordReversed);
  });

  it('renders Incoming & Outgoing autoTable PDFs with connected visual RTL glyphs and no false ligature corruption', async () => {
    await exportTableToPdf({
      title: 'قائمة الوثائق والمراسلات الواردة',
      subtitle: 'سنة 2022 - العدد الإجمالي: 2 وثيقة',
      columns: [
        { header: 'الرقم التسلسلي', dataKey: 'serialNumber', align: 'center', width: 28 },
        { header: 'تاريخ الوصول', dataKey: 'arrivalDate', align: 'center', width: 32 },
        { header: 'الموضوع', dataKey: 'subject', align: 'right' },
        { header: 'المصدر', dataKey: 'source', align: 'right', width: 40 },
        { header: 'نوع الوثيقة', dataKey: 'typeDocument', align: 'center', width: 28 },
        { header: 'الحالة', dataKey: 'status', align: 'center', width: 30 },
      ],
      rows: [
        {
          serialNumber: '5032',
          arrivalDate: '14/12/2026',
          subject:
            'طلب تزويد مخبر التحاليل بمستلزمات طبية رقم #1810 قسم LABO بتاريخ 14/12/2026 بصفة عاجلة جدا',
          source: 'Département Technique (BO1)',
          typeDocument: 'مذكرة',
          status: 'بانتظار المعالجة',
        },
      ],
      fileName: 'الوثائق_الواردة_2022',
      orientation: 'landscape',
      footerText: 'نظام إدارة المراسلات والوثائق الإدارية',
      rtl: true,
    });

    expect(savedDocs).toHaveLength(1);
    expect(savedDocs[0].name).toBe('الوثائق_الواردة_2022.pdf');

    const incomingDoc = savedDocs[0].doc;
    const { canonicalize } = buildCmapHelpers(incomingDoc);
    const joined = decodeEmittedPdfTextBlocks(incomingDoc).join('\n');

    // Header "الرقم التسلسلي" visual RTL (never backwards "ا ل ر ق م")
    expect(joined).toContain(canonicalize(reorderVisualLine(reshapeArabicLogical('الرقم التسلسلي'))));
    expect(joined).not.toContain('اﻟﺮﻗﻢ');

    // Status "بانتظار المعالجة" visual RTL — connected & NOT corrupted into false ﻻ ligature
    expect(joined).toContain(canonicalize(reorderVisualLine(reshapeArabicLogical('بانتظار المعالجة'))));
    expect(joined).not.toContain('ﺑﺎﻧﺘﻈﺎﺭ');
    expect(joined).not.toContain('ﺔﺠﻻﻌﻤﻟا');

    // Preserved LTR tokens & multi-line top-to-bottom wrap
    expect(joined).toContain('5032');
    expect(joined).toContain('14/12/2026');
    expect(joined).toContain('Département Technique');
    expect(joined).toContain('(BO1)');
    expect(joined).toContain('#1810');
    expect(joined).toContain('LABO');

    // Footer page counter "صفحة 1 من 1"
    expect(joined).toContain(canonicalize(reorderVisualLine(reshapeArabicLogical('صفحة 1 من 1'))));

    // Outgoing Mail PDF export
    await exportTableToPdf({
      title: 'قائمة الوثائق والمراسلات الصادرة',
      subtitle: 'سنة 2026 - العدد الإجمالي: 1 وثيقة',
      columns: [
        { header: 'الرقم التسلسلي', dataKey: 'serialNumber', align: 'center', width: 28 },
        { header: 'تاريخ الإرسال', dataKey: 'issueDate', align: 'center', width: 32 },
        { header: 'الموضوع', dataKey: 'subject', align: 'right' },
        { header: 'المرسل إليه', dataKey: 'recipient', align: 'right', width: 44 },
        { header: 'نوع الوثيقة', dataKey: 'typeDocument', align: 'center', width: 28 },
      ],
      rows: [
        {
          serialNumber: 'OUT-904',
          issueDate: '14/12/2026',
          subject: 'إحالة ملف الموظف رقم 2026/15 إلى المصلحة الإدارية المختصة',
          recipient: 'Direction RH (DRH)',
          typeDocument: 'برقية',
        },
      ],
      fileName: 'الوثائق_الصادرة_2026',
      orientation: 'landscape',
      footerText: 'نظام إدارة المراسلات والوثائق الإدارية',
      rtl: true,
    });

    expect(savedDocs).toHaveLength(2);
    expect(savedDocs[1].name).toBe('الوثائق_الصادرة_2026.pdf');
    const outJoined = decodeEmittedPdfTextBlocks(savedDocs[1].doc).join('\n');
    const outCanon = buildCmapHelpers(savedDocs[1].doc).canonicalize;
    expect(outJoined).toContain(outCanon(reorderVisualLine(reshapeArabicLogical('المرسل إليه'))));
    expect(outJoined).toContain('OUT-904');
    expect(outJoined).toContain('2026/15');
    expect(outJoined).toContain('Direction RH (DRH)');
  });

  it('renders HR Attendance Daily/Monthly/Yearly PDFs cleanly via exportTableToPdf', async () => {
    const {
      exportDailyReportToPdf,
      exportMonthlyReportToPdf,
      exportYearlyReportToPdf,
    } = await import('./attendanceExportUtils');

    const person = {
      _id: 'p1',
      prenom: 'يوسف',
      nom: 'الطرابلسي',
      cin: '09876543',
      activeDepartment: { _id: 'd1', name: 'مكتب الضبط (BO1)' },
    };

    await exportDailyReportToPdf({
      date: '2026-12-14',
      totalCount: 2,
      presentsCount: 1,
      absentsCount: 1,
      nonSaisisCount: 0,
      presents: [{ personnel: person, attendance: { statut: 'present', heureArrivee: '08:00' } }],
      absents: [
        {
          personnel: { ...person, _id: 'p2', prenom: 'سالم', nom: 'بن عمار', cin: '11223344' },
          attendance: { statut: 'absent', motif: 'رخصة مرضية' },
        },
      ],
      nonSaisis: [],
    });

    await exportMonthlyReportToPdf({
      year: 2026,
      month: 12,
      totalPersonnel: 1,
      records: [{ personnel: person, joursPresents: 20, joursAbsents: 2, soldeRestant: 18 }],
    });

    await exportYearlyReportToPdf({
      year: 2026,
      totalPersonnel: 1,
      records: [
        {
          personnel: person,
          soldeInitial: 30,
          joursDeduits: 5,
          soldeRestant: 25,
          joursPresents: 240,
          joursAbsents: 5,
        },
      ],
    });

    expect(savedDocs).toHaveLength(3);
    expect(savedDocs[0].name).toBe('rapport_presence_2026-12-14.pdf');
    expect(savedDocs[1].name).toBe('rapport_presence_mensuel_2026_12.pdf');
    expect(savedDocs[2].name).toBe('bilan_presence_annuel_2026.pdf');

    const dailyJoined = decodeEmittedPdfTextBlocks(savedDocs[0].doc).join('\n');
    const dailyCanon = buildCmapHelpers(savedDocs[0].doc).canonicalize;
    expect(dailyJoined).toContain(dailyCanon(reorderVisualLine(reshapeArabicLogical('حاضر'))));
    expect(dailyJoined).toContain(dailyCanon(reorderVisualLine(reshapeArabicLogical('رخصة مرضية'))));
    expect(dailyJoined).toContain('08:00');
    expect(dailyJoined).toContain('09876543');
    expect(dailyJoined).toContain('(BO1)');
  });

  it('preserves processArabicText backward compatibility and supports generateUserAccessPdf', async () => {
    const doc = new jsPDF();
    await ensureArabicPdfFonts(doc);

    // processArabicText remains logical-shaped for carteInstructionService compatibility
    const legacy = processArabicText(doc, 'بطاقة إرشادات');
    expect(legacy).toBe(doc.processArabic('بطاقة إرشادات'));

    await generateUserAccessPdf([
      {
        prenom: 'أحمد',
        nom: 'بن علي',
        departmentName: 'مكتب الضبط (BO1)',
        roleArabicLabel: 'آمر المصلحة',
        username: 'a.benali',
        password: 'Password123!',
        dateCreation: '14 ديسمبر 2026',
      },
    ]);

    expect(savedDocs).toHaveLength(1);
    expect(savedDocs[0].name).toMatch(/^comptes-utilisateurs-\d{4}-\d{2}-\d{2}\.pdf$/);

    const badgeDoc = savedDocs[0].doc;
    const { canonicalize } = buildCmapHelpers(badgeDoc);
    const badgeJoined = decodeEmittedPdfTextBlocks(badgeDoc).join('\n');
    expect(badgeJoined).toContain(canonicalize(reorderVisualLine(reshapeArabicLogical('بطاقة الاتصال بالنظام'))));
    expect(badgeJoined).toContain(canonicalize(reorderVisualLine(reshapeArabicLogical('مكتب الضبط (BO1)'))));
    expect(badgeJoined).toContain(canonicalize(reorderVisualLine(reshapeArabicLogical('14 ديسمبر 2026'))));
    expect(badgeJoined).toContain('a.benali');
  });
});
