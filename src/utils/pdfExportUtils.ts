import jsPDF from 'jspdf';
import { formatShortDate } from './formatDate';
import {
  containsArabic,
  drawPdfText,
  ensureArabicPdfFonts,
  reshapeArabicLogical,
  runRtlAutoTable,
} from './pdfArabic';

export interface PdfExportColumn {
  header: string;
  dataKey: string;
  align?: 'left' | 'center' | 'right';
  width?: number;
}

export interface PdfExportOptions {
  title: string;
  subtitle?: string;
  columns: PdfExportColumn[];
  rows: Record<string, unknown>[];
  fileName: string;
  orientation?: 'portrait' | 'landscape';
  footerText?: string;
  rtl?: boolean;
}

/**
 * Legacy helper preserved for backward-compatibility with existing callers
 * (e.g., carteInstructionService.ts). Shapes Arabic glyphs in logical order.
 */
export function processArabicText(
  doc: jsPDF,
  text: string | number | null | undefined
): string {
  if (text === null || text === undefined) {
    return '';
  }
  const str = String(text);
  if (!str) {
    return '';
  }

  try {
    if (containsArabic(str)) {
      if (typeof doc.processArabic === 'function') {
        return doc.processArabic(str);
      }
      return reshapeArabicLogical(str);
    }
  } catch (error) {
    console.warn('Arabic text processing fallback:', error);
  }
  return str;
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  if (value instanceof Date) {
    return value.toISOString().split('T')[0];
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return String(obj.name || obj.nom || obj.title || obj._id || JSON.stringify(value));
  }
  return String(value);
}

/**
 * Exports tabular data to a formatted A4 PDF with bundled Amiri font,
 * connected Arabic shaping, deterministic BiDi ordering, and safe multi-line wrapping.
 */
export async function exportTableToPdf(options: PdfExportOptions): Promise<void> {
  const {
    title,
    subtitle,
    columns,
    rows,
    fileName,
    orientation = 'landscape',
    footerText = '',
  } = options;

  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
  });

  const fontsLoaded = await ensureArabicPdfFonts(doc);
  const activeFont = fontsLoaded ? 'Amiri' : 'helvetica';

  const sampleText = [
    title,
    subtitle,
    footerText,
    ...columns.map((c) => c.header),
    ...rows.slice(0, 5).flatMap((r) => columns.map((c) => formatCellValue(r[c.dataKey]))),
  ]
    .filter(Boolean)
    .join(' ');
  const isRtl = options.rtl ?? containsArabic(sampleText);

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const headerTextMaxWidth = pageWidth - marginX * 2 - 36;

  // Export timestamp on opposite side of title
  const exportDateStr = formatShortDate(new Date());
  doc.setFont(activeFont, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  drawPdfText(doc, exportDateStr, isRtl ? marginX : pageWidth - marginX, 16, {
    align: isRtl ? 'left' : 'right',
  });

  // Header title (wrapped safely before BiDi reversal if long)
  doc.setFont(activeFont, 'bold');
  doc.setFontSize(16);
  doc.setTextColor(30, 58, 138); // #1e3a8a
  drawPdfText(doc, title, isRtl ? pageWidth - marginX : marginX, 16, {
    align: isRtl ? 'right' : 'left',
    maxWidth: headerTextMaxWidth,
  });

  let startY = 23;
  if (subtitle) {
    doc.setFont(activeFont, 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(71, 85, 105);
    drawPdfText(doc, subtitle, isRtl ? pageWidth - marginX : marginX, startY, {
      align: isRtl ? 'right' : 'left',
      maxWidth: pageWidth - marginX * 2,
    });
    startY += 6;
  }

  // Order columns visually: reverse for RTL so primary/first column appears on the right
  const orderedColumns = isRtl ? [...columns].reverse() : columns;

  const headRow = orderedColumns.map((col) => col.header);
  const bodyRows = rows.map((row) =>
    orderedColumns.map((col) => formatCellValue(row[col.dataKey]))
  );

  const columnStyles: Record<
    number,
    { halign?: 'left' | 'center' | 'right'; cellWidth?: number }
  > = {};
  orderedColumns.forEach((col, idx) => {
    columnStyles[idx] = {
      halign: col.align || (isRtl ? 'right' : 'left'),
      ...(col.width ? { cellWidth: col.width } : {}),
    };
  });

  runRtlAutoTable(doc, {
    rtl: isRtl,
    activeFont,
    startY: startY + 2,
    head: [headRow],
    body: bodyRows,
    theme: 'grid',
    styles: {
      font: activeFont,
      fontSize: 9,
      cellPadding: 2.5,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
      halign: isRtl ? 'right' : 'left',
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      font: activeFont,
      fontStyle: 'bold',
      fontSize: 9.5,
      fillColor: [44, 82, 130], // #2c5282
      textColor: [255, 255, 255],
      halign: isRtl ? 'right' : 'left',
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles,
    margin: { left: marginX, right: marginX, bottom: 18 },
  });

  // Page footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);

    doc.setFont(activeFont, 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);

    if (footerText) {
      drawPdfText(doc, footerText, isRtl ? pageWidth - marginX : marginX, pageHeight - 7, {
        align: isRtl ? 'right' : 'left',
      });
    }

    const pageLabel = isRtl ? `صفحة ${i} من ${totalPages}` : `Page ${i} / ${totalPages}`;
    drawPdfText(doc, pageLabel, isRtl ? marginX : pageWidth - marginX, pageHeight - 7, {
      align: isRtl ? 'left' : 'right',
    });
  }

  const normalizedName = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  doc.save(normalizedName);
}
