import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import type {
  AttendanceDayRecord,
  Employee,
  OdometerTrip,
  Organization,
  PayslipSnapshot,
  SalaryCalculationResult,
} from '../../../packages/shared/src/types.ts';
import {
  amountInWordsINR,
  format12Hour,
  formatDateShort,
  formatDurationHHMM,
  formatMonthYear,
} from '../../../packages/shared/src/utils.ts';

/**
 * WinAnsi-safe text sanitizer for standard PDF Helvetica fonts.
 * Replaces ₹ with "Rs. " and strips/transliterates characters outside WinAnsi range so PDF generation never throws.
 */
function pdfSafe(raw: string): string {
  return String(raw ?? '')
    .replace(/\u20B9/g, 'Rs. ')
    .replace(/\u2014/g, '-')
    .replace(/\u2013/g, '-')
    .replace(/\u00B7/g, '|')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

function pdfINR(paise: number, showSign = false): string {
  const isNeg = paise < 0;
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const dec = String(abs % 100).padStart(2, '0');
  const rStr = String(rupees);
  const formatted =
    rStr.length > 3
      ? `${rStr.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${rStr.slice(-3)}`
      : rStr;
  const prefix = isNeg ? '-Rs. ' : showSign ? '+Rs. ' : 'Rs. ';
  return `${prefix}${formatted}.${dec}`;
}

function wrapText(text: string, maxChars: number): string[] {
  const safe = pdfSafe(text);
  if (safe.length <= maxChars) return [safe];
  const words = safe.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length <= maxChars) {
      cur = (cur + ' ' + w).trim();
    } else {
      if (cur) lines.push(cur);
      cur = w.slice(0, maxChars);
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawGVBadge(page: PDFPage, x: number, y: number, size: number, bold: PDFFont): void {
  page.drawRectangle({
    x,
    y,
    width: size,
    height: size,
    color: rgb(0.133, 0.392, 0.925), // #2264EC
  });
  page.drawText('GV', {
    x: x + size * 0.2,
    y: y + size * 0.3,
    size: size * 0.44,
    font: bold,
    color: rgb(1, 1, 1),
  });
}

/**
 * 1. Monthly Attendance Report PDF (A4, multi-page with repeating header & totals like 173:07)
 */
export async function generateMonthlyAttendancePDF(params: {
  org: Organization;
  employee: Employee;
  periodMonth: string;
  asOfDate: string;
  days: AttendanceDayRecord[];
  phoneMaskedOrFull: string;
}): Promise<Uint8Array> {
  const { org, employee, periodMonth, asOfDate, days, phoneMaskedOrFull } = params;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const pageW = 595.28;
  const pageH = 841.89;
  const margin = 32;
  const contentW = pageW - margin * 2;
  const blue = rgb(0.133, 0.392, 0.925);
  const navy = rgb(0.063, 0.239, 0.408);
  const ink = rgb(0.094, 0.141, 0.231);
  const muted = rgb(0.36, 0.42, 0.51);

  // Aggregate summary
  const totalDays = days.length;
  let present = 0;
  let absent = 0;
  let leave = 0;
  let weekOff = 0;
  let holiday = 0;
  let halfDay = 0;
  let late = 0;
  let early = 0;
  let totalMinutes = 0;
  for (const d of days) {
    totalMinutes += Math.max(0, Math.round(d.workedMinutes));
    if (d.isLate) late++;
    if (d.isEarly) early++;
    if (d.isHoliday || d.status === 'holiday') holiday++;
    else if (d.isWeekOff || d.status === 'week_off') weekOff++;
    else if (d.status === 'present') present++;
    else if (d.status === 'half_day') {
      halfDay++;
      present++;
    } else if (d.status === 'leave') leave++;
    else if (d.status === 'absent') absent++;
  }

  const cols = [
    { label: 'Date', w: 54 },
    { label: 'Status', w: 54 },
    { label: 'In', w: 48 },
    { label: 'In Location', w: 84 },
    { label: 'Out', w: 48 },
    { label: 'Out Location', w: 84 },
    { label: 'Hours', w: 44 },
    { label: 'Late', w: 57 },
    { label: 'Early', w: 58 },
  ];

  const drawTableHeader = (page: PDFPage, y: number): number => {
    page.drawRectangle({ x: margin, y: y - 18, width: contentW, height: 18, color: blue });
    let cx = margin + 4;
    for (const c of cols) {
      page.drawText(c.label, { x: cx, y: y - 13, size: 7.5, font: bold, color: rgb(1, 1, 1) });
      cx += c.w;
    }
    return y - 18;
  };

  let page = doc.addPage([pageW, pageH]);
  let y = pageH - margin;

  // Header band
  page.drawRectangle({ x: 0, y: pageH - 76, width: pageW, height: 76, color: navy });
  drawGVBadge(page, margin, pageH - 58, 38, bold);
  page.drawText(pdfSafe(org.displayBrand || 'GoVyapar'), { x: margin + 48, y: pageH - 36, size: 16, font: bold, color: rgb(1, 1, 1) });
  const addrLines = wrapText(org.address || org.name, 55);
  addrLines.slice(0, 2).forEach((ln, idx) => {
    page.drawText(ln, { x: margin + 48, y: pageH - 50 - idx * 10, size: 7.5, font, color: rgb(0.84, 0.91, 1) });
  });
  page.drawText('MONTHLY ATTENDANCE REPORT', { x: pageW - margin - 180, y: pageH - 36, size: 10, font: bold, color: rgb(1, 1, 1) });
  page.drawText(`Month: ${formatMonthYear(periodMonth)}`, { x: pageW - margin - 180, y: pageH - 50, size: 8.5, font, color: rgb(0.84, 0.91, 1) });
  page.drawText(`As on: ${formatDateShort(asOfDate)}`, { x: pageW - margin - 180, y: pageH - 62, size: 8, font, color: rgb(0.84, 0.91, 1) });

  y = pageH - 96;

  // Employee Info strip
  page.drawRectangle({ x: margin, y: y - 34, width: contentW, height: 34, color: rgb(0.95, 0.96, 0.99), borderColor: rgb(0.85, 0.89, 0.95), borderWidth: 0.7 });
  page.drawText(`Employee: ${pdfSafe(employee.fullName)} (${pdfSafe(employee.code)})`, { x: margin + 10, y: y - 14, size: 9, font: bold, color: ink });
  page.drawText(`Designation: ${pdfSafe(employee.designation)}`, { x: margin + 10, y: y - 26, size: 8, font, color: muted });
  page.drawText(`Contact: ${pdfSafe(phoneMaskedOrFull)}`, { x: margin + 320, y: y - 14, size: 8, font, color: ink });
  page.drawText(`Pay Type: ${employee.payType.toUpperCase()}`, { x: margin + 320, y: y - 26, size: 8, font, color: muted });
  y -= 44;

  // 2 rows x 5 columns summary grid
  const kpis = [
    { label: 'Total Days', value: String(totalDays) },
    { label: 'Present', value: String(present) },
    { label: 'Absent', value: String(absent) },
    { label: 'Leave', value: String(leave) },
    { label: 'Week Off', value: String(weekOff) },
    { label: 'Holiday', value: String(holiday) },
    { label: 'Half Day', value: String(halfDay) },
    { label: 'Late', value: String(late) },
    { label: 'Early', value: String(early) },
    { label: 'Work Hrs', value: formatDurationHHMM(totalMinutes) },
  ];
  const cellW = contentW / 5;
  const cellH = 30;
  for (let i = 0; i < 10; i++) {
    const r = Math.floor(i / 5);
    const c = i % 5;
    const bx = margin + c * cellW;
    const by = y - (r + 1) * cellH;
    page.drawRectangle({ x: bx, y: by, width: cellW - 4, height: cellH - 4, color: rgb(1, 1, 1), borderColor: rgb(0.84, 0.88, 0.94), borderWidth: 0.7 });
    page.drawText(kpis[i].label, { x: bx + 6, y: by + 16, size: 6.5, font, color: muted });
    page.drawText(kpis[i].value, { x: bx + 6, y: by + 5, size: 10, font: bold, color: ink });
  }
  y -= 72;

  y = drawTableHeader(page, y);

  let rowIdx = 0;
  for (const d of days) {
    const firstPunch = d.punches[0];
    const lastPunch = d.punches.length > 0 ? d.punches[d.punches.length - 1] : null;
    const inLocLines = wrapText(firstPunch?.inLocation || '-', 16);
    const outLocLines = wrapText(lastPunch?.outLocation || '-', 16);
    const rowLines = Math.max(1, inLocLines.length, outLocLines.length, d.punches.length > 1 ? 2 : 1);
    const rowH = 12 + rowLines * 8;

    if (y - rowH < margin + 32) {
      page = doc.addPage([pageW, pageH]);
      y = pageH - margin;
      page.drawText(`GoVyapar - ${pdfSafe(employee.fullName)} - ${formatMonthYear(periodMonth)} (Continued)`, {
        x: margin,
        y: y - 10,
        size: 8.5,
        font: bold,
        color: navy,
      });
      y -= 18;
      y = drawTableHeader(page, y);
    }

    if (rowIdx % 2 === 1) {
      page.drawRectangle({ x: margin, y: y - rowH, width: contentW, height: rowH, color: rgb(0.97, 0.98, 1) });
    }
    page.drawLine({ start: { x: margin, y: y - rowH }, end: { x: margin + contentW, y: y - rowH }, thickness: 0.4, color: rgb(0.86, 0.89, 0.94) });

    let cx = margin + 4;
    const ty = y - 12;
    page.drawText(d.date.slice(5), { x: cx, y: ty, size: 7.5, font, color: ink });
    cx += cols[0].w;
    page.drawText(d.status.replace('_', ' ').toUpperCase(), { x: cx, y: ty, size: 6.8, font: bold, color: ink });
    cx += cols[1].w;
    page.drawText(d.firstIn ? format12Hour(d.firstIn) : '--', { x: cx, y: ty, size: 7, font, color: ink });
    cx += cols[2].w;
    inLocLines.slice(0, 2).forEach((ln, li) => {
      page.drawText(ln, { x: cx, y: ty - li * 8, size: 6.5, font, color: muted });
    });
    cx += cols[3].w;
    page.drawText(d.isNotMarkedOut ? 'No OUT' : d.lastOut ? format12Hour(d.lastOut) : '--', { x: cx, y: ty, size: 7, font, color: ink });
    cx += cols[4].w;
    outLocLines.slice(0, 2).forEach((ln, li) => {
      page.drawText(ln, { x: cx, y: ty - li * 8, size: 6.5, font, color: muted });
    });
    cx += cols[5].w;
    page.drawText(formatDurationHHMM(d.workedMinutes), { x: cx, y: ty, size: 7.5, font: bold, color: ink });
    cx += cols[6].w;
    page.drawText(d.isLate ? `${d.lateMinutes}m` : '-', { x: cx, y: ty, size: 7, font, color: d.isLate ? rgb(0.8, 0.15, 0.15) : muted });
    cx += cols[7].w;
    page.drawText(d.isEarly ? `${d.earlyMinutes}m` : '-', { x: cx, y: ty, size: 7, font, color: d.isEarly ? rgb(0.85, 0.4, 0.05) : muted });

    y -= rowH;
    rowIdx++;
  }

  // Totals footer bar
  if (y - 26 < margin) {
    page = doc.addPage([pageW, pageH]);
    y = pageH - margin;
  }
  page.drawRectangle({ x: margin, y: y - 22, width: contentW, height: 22, color: rgb(0.92, 0.95, 1) });
  page.drawText(`Total Worked Hours: ${formatDurationHHMM(totalMinutes)}   |   Late Days: ${late}   |   Early Days: ${early}`, {
    x: margin + 10,
    y: y - 14,
    size: 8.5,
    font: bold,
    color: navy,
  });

  // Page numbers
  const pages = doc.getPages();
  pages.forEach((p, idx) => {
    p.drawText(`Generated by GoVyapar  |  Page ${idx + 1} of ${pages.length}`, {
      x: margin,
      y: 14,
      size: 7,
      font,
      color: muted,
    });
  });

  return doc.save();
}

/**
 * 2. Odometer Report PDF
 */
export async function generateOdometerPDF(params: {
  org: Organization;
  employee: Employee;
  periodMonth: string;
  trips: OdometerTrip[];
}): Promise<Uint8Array> {
  const { org, employee, periodMonth, trips } = params;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const page = doc.addPage([595.28, 841.89]);
  const margin = 36;
  const contentW = 595.28 - margin * 2;
  const navy = rgb(0.063, 0.239, 0.408);
  const blue = rgb(0.133, 0.392, 0.925);
  const ink = rgb(0.094, 0.141, 0.231);
  const muted = rgb(0.36, 0.42, 0.51);

  page.drawRectangle({ x: 0, y: 766, width: 595.28, height: 76, color: navy });
  drawGVBadge(page, margin, 784, 38, bold);
  page.drawText('GoVyapar - Odometer Report', { x: margin + 48, y: 804, size: 15, font: bold, color: rgb(1, 1, 1) });
  page.drawText(`${pdfSafe(employee.fullName)} (${pdfSafe(employee.code)})  |  ${formatMonthYear(periodMonth)}`, {
    x: margin + 48,
    y: 788,
    size: 9,
    font,
    color: rgb(0.84, 0.91, 1),
  });

  let y = 735;
  page.drawText(pdfSafe(org.name), { x: margin, y, size: 9.5, font: bold, color: ink });
  y -= 22;

  if (trips.length === 0) {
    page.drawRectangle({ x: margin, y: y - 56, width: contentW, height: 56, color: rgb(0.96, 0.97, 1), borderColor: rgb(0.82, 0.86, 0.94), borderWidth: 1 });
    page.drawText('No odometer trips recorded for this period.', { x: margin + 16, y: y - 32, size: 10.5, font: bold, color: muted });
    return doc.save();
  }

  page.drawRectangle({ x: margin, y: y - 20, width: contentW, height: 20, color: blue });
  page.drawText('Date', { x: margin + 8, y: y - 14, size: 8, font: bold, color: rgb(1, 1, 1) });
  page.drawText('Start (km)', { x: margin + 96, y: y - 14, size: 8, font: bold, color: rgb(1, 1, 1) });
  page.drawText('End (km)', { x: margin + 176, y: y - 14, size: 8, font: bold, color: rgb(1, 1, 1) });
  page.drawText('Distance', { x: margin + 256, y: y - 14, size: 8, font: bold, color: rgb(1, 1, 1) });
  page.drawText('Notes', { x: margin + 332, y: y - 14, size: 8, font: bold, color: rgb(1, 1, 1) });
  y -= 20;

  let totalKm = 0;
  for (const t of trips) {
    totalKm += Number(t.distanceKm);
    page.drawLine({ start: { x: margin, y: y - 22 }, end: { x: margin + contentW, y: y - 22 }, thickness: 0.4, color: rgb(0.85, 0.88, 0.94) });
    page.drawText(formatDateShort(t.date), { x: margin + 8, y: y - 15, size: 8, font, color: ink });
    page.drawText(String(t.startKm), { x: margin + 96, y: y - 15, size: 8, font, color: ink });
    page.drawText(String(t.endKm), { x: margin + 176, y: y - 15, size: 8, font, color: ink });
    page.drawText(`${t.distanceKm} km`, { x: margin + 256, y: y - 15, size: 8, font: bold, color: ink });
    page.drawText(pdfSafe(t.notes).slice(0, 40), { x: margin + 332, y: y - 15, size: 7.5, font, color: muted });
    y -= 22;
  }

  page.drawRectangle({ x: margin, y: y - 26, width: contentW, height: 26, color: rgb(0.92, 0.95, 1) });
  page.drawText(`Total Distance Traveled: ${totalKm.toFixed(1)} km`, { x: margin + 10, y: y - 17, size: 9.5, font: bold, color: navy });

  return doc.save();
}

/**
 * 3. Print-ready A4 Payslip PDF (reconciles 100% with server snapshot)
 */
export async function generatePayslipPDF(params: {
  org: Organization;
  employee: Employee;
  snapshot: PayslipSnapshot;
}): Promise<Uint8Array> {
  const { org, employee, snapshot } = params;
  const calc: SalaryCalculationResult = snapshot.snapshotJson;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const pageW = 595.28;
  const pageH = 841.89;
  const margin = 36;
  const contentW = pageW - margin * 2;
  const page = doc.addPage([pageW, pageH]);

  const blue = rgb(0.133, 0.392, 0.925);
  const navy = rgb(0.063, 0.239, 0.408);
  const ink = rgb(0.094, 0.141, 0.231);
  const muted = rgb(0.36, 0.42, 0.51);
  const border = rgb(0.84, 0.87, 0.92);

  // Outer frame
  page.drawRectangle({ x: margin - 6, y: 40, width: contentW + 12, height: pageH - 72, borderColor: border, borderWidth: 1, color: rgb(1, 1, 1) });

  // Top Header
  let y = pageH - 50;
  drawGVBadge(page, margin + 8, y - 34, 42, bold);
  page.drawText(pdfSafe(org.displayBrand || 'GoVyapar'), { x: margin + 60, y: y - 12, size: 18, font: bold, color: navy });
  wrapText(org.address || org.name, 52).slice(0, 2).forEach((ln, idx) => {
    page.drawText(ln, { x: margin + 60, y: y - 26 - idx * 10, size: 7.5, font, color: muted });
  });

  // Right: Payslip Month + Status Badge
  page.drawText('PAYSLIP FOR THE MONTH', { x: pageW - margin - 165, y: y - 10, size: 7.5, font: bold, color: muted });
  page.drawText(formatMonthYear(snapshot.periodMonth).toUpperCase(), { x: pageW - margin - 165, y: y - 25, size: 13, font: bold, color: blue });
  page.drawText(`Status: ${snapshot.status.toUpperCase()} (v${snapshot.version})`, { x: pageW - margin - 165, y: y - 38, size: 8, font: bold, color: snapshot.status === 'Issued' ? rgb(0.09, 0.55, 0.25) : rgb(0.75, 0.45, 0.05) });

  y -= 56;
  page.drawLine({ start: { x: margin, y }, end: { x: pageW - margin, y }, thickness: 1.5, color: blue });
  y -= 18;

  // Employee Summary & Attendance Summary side-by-side
  const halfW = (contentW - 14) / 2;
  const drawKVBox = (title: string, x: number, topY: number, rows: Array<[string, string]>) => {
    const boxH = 22 + rows.length * 15;
    page.drawRectangle({ x, y: topY - boxH, width: halfW, height: boxH, borderColor: border, borderWidth: 0.7, color: rgb(0.98, 0.99, 1) });
    page.drawRectangle({ x, y: topY - 18, width: halfW, height: 18, color: rgb(0.92, 0.95, 1) });
    page.drawText(title, { x: x + 8, y: topY - 12, size: 8, font: bold, color: navy });
    rows.forEach(([k, v], i) => {
      const ry = topY - 32 - i * 15;
      page.drawText(k, { x: x + 8, y: ry, size: 7.8, font, color: muted });
      page.drawText(pdfSafe(v), { x: x + halfW - 10 - font.widthOfTextAtSize(pdfSafe(v), 7.8), y: ry, size: 7.8, font: bold, color: ink });
    });
    return boxH;
  };

  const empH = drawKVBox('EMPLOYEE SUMMARY', margin, y, [
    ['Employee Name', employee.fullName],
    ['Employee Code', employee.code],
    ['Designation', employee.designation],
    ['Department', snapshot.departmentName || '-'],
    ['Date of Joining', formatDateShort(employee.joiningDate)],
    ['Pay Type / Divisor', `${employee.payType.toUpperCase()} / ${calc.divisorDays}`],
  ]);

  const attH = drawKVBox('ATTENDANCE SUMMARY', margin + halfW + 14, y, [
    ['As of Date', formatDateShort(calc.asOfDate)],
    ['Full Present Days', String(calc.fullPresentDays)],
    ['Half Days / Absent', `${calc.halfDays} / ${calc.absentDays}`],
    ['Paid Leave / Week Off', `${calc.paidLeaveDays} / ${calc.weekOffs}`],
    ['Payable Units', String(calc.payableUnits)],
    ['Overtime Hours', formatDurationHHMM(calc.overtimeMinutes)],
  ]);

  y -= Math.max(empH, attH) + 18;

  // Earnings & Deductions side-by-side table
  const earnings: Array<[string, number]> = [['Earned Basic / Base Salary', calc.earnedBasePaise]];
  for (const b of calc.benefitsBreakdown) earnings.push([b.name, b.amountPaise]);
  if (calc.totalIncentivePaise > 0) earnings.push(['Approved Incentives', calc.totalIncentivePaise]);
  if (calc.overtimeEarningsPaise > 0) earnings.push([`Overtime (${formatDurationHHMM(calc.overtimeMinutes)})`, calc.overtimeEarningsPaise]);
  if (calc.weekOffEarningsPaise > 0) earnings.push(['Extra Week Off Pay', calc.weekOffEarningsPaise]);
  if (calc.holidayEarningsPaise > 0) earnings.push(['Extra Holiday Pay', calc.holidayEarningsPaise]);

  const deductions: Array<[string, number]> = [];
  for (const d of calc.deductionsBreakdown) deductions.push([d.name, d.amountPaise]);
  if (calc.loanDeductionPaise > 0) deductions.push(['Loan / EMI Recovery', calc.loanDeductionPaise]);
  if (deductions.length === 0) deductions.push(['No Deductions', 0]);

  const tableRows = Math.max(earnings.length, deductions.length);
  const tblHeaderH = 22;
  page.drawRectangle({ x: margin, y: y - tblHeaderH, width: contentW, height: tblHeaderH, color: blue });
  page.drawText('EARNINGS', { x: margin + 8, y: y - 15, size: 8.5, font: bold, color: rgb(1, 1, 1) });
  page.drawText('AMOUNT', { x: margin + halfW - 50, y: y - 15, size: 8.5, font: bold, color: rgb(1, 1, 1) });
  page.drawText('DEDUCTIONS', { x: margin + halfW + 14, y: y - 15, size: 8.5, font: bold, color: rgb(1, 1, 1) });
  page.drawText('AMOUNT', { x: pageW - margin - 50, y: y - 15, size: 8.5, font: bold, color: rgb(1, 1, 1) });
  y -= tblHeaderH;

  for (let i = 0; i < tableRows; i++) {
    const rH = 20;
    if (i % 2 === 1) {
      page.drawRectangle({ x: margin, y: y - rH, width: contentW, height: rH, color: rgb(0.97, 0.98, 1) });
    }
    page.drawLine({ start: { x: margin + halfW + 7, y }, end: { x: margin + halfW + 7, y: y - rH }, thickness: 0.6, color: border });
    page.drawLine({ start: { x: margin, y: y - rH }, end: { x: margin + contentW, y: y - rH }, thickness: 0.4, color: border });

    const e = earnings[i];
    if (e) {
      const val = pdfINR(e[1]);
      page.drawText(pdfSafe(e[0]), { x: margin + 8, y: y - 13, size: 8.2, font, color: ink });
      page.drawText(val, { x: margin + halfW - 6 - bold.widthOfTextAtSize(val, 8.2), y: y - 13, size: 8.2, font: bold, color: ink });
    }
    const d = deductions[i];
    if (d) {
      const val = pdfINR(d[1]);
      page.drawText(pdfSafe(d[0]), { x: margin + halfW + 14, y: y - 13, size: 8.2, font, color: ink });
      page.drawText(val, { x: pageW - margin - 8 - bold.widthOfTextAtSize(val, 8.2), y: y - 13, size: 8.2, font: bold, color: ink });
    }
    y -= rH;
  }

  // Blue total strips
  page.drawRectangle({ x: margin, y: y - 24, width: contentW, height: 24, color: rgb(0.9, 0.94, 1), borderColor: blue, borderWidth: 0.8 });
  const grossStr = pdfINR(calc.grossEarningsPaise);
  const dedStr = pdfINR(calc.totalDeductionsPaise + calc.loanDeductionPaise);
  page.drawText('GROSS EARNINGS', { x: margin + 8, y: y - 15, size: 8.5, font: bold, color: navy });
  page.drawText(grossStr, { x: margin + halfW - 6 - bold.widthOfTextAtSize(grossStr, 9), y: y - 15, size: 9, font: bold, color: navy });
  page.drawText('TOTAL DEDUCTIONS', { x: margin + halfW + 14, y: y - 15, size: 8.5, font: bold, color: navy });
  page.drawText(dedStr, { x: pageW - margin - 8 - bold.widthOfTextAtSize(dedStr, 9), y: y - 15, size: 9, font: bold, color: navy });
  y -= 44;

  // Net Salary / Paid to Date / Remaining Balance
  const summaryRows: Array<[string, string, boolean]> = [
    ['Net Salary Payable', pdfINR(calc.netSalaryPaise), false],
    ['Reimbursements Due (Payroll)', pdfINR(calc.reimbursementsDuePaise), false],
    ['Total Settled Payment Made', pdfINR(calc.totalPaymentMadePaise), false],
    ['Net Amount Due (Remaining Balance)', pdfINR(calc.remainingBalancePaise), true],
  ];
  for (const [k, v, highlight] of summaryRows) {
    const rH = highlight ? 28 : 22;
    page.drawRectangle({
      x: margin,
      y: y - rH,
      width: contentW,
      height: rH,
      color: highlight ? blue : rgb(1, 1, 1),
      borderColor: highlight ? blue : border,
      borderWidth: 0.7,
    });
    page.drawText(k, { x: margin + 12, y: y - (highlight ? 18 : 14), size: highlight ? 10 : 8.8, font: bold, color: highlight ? rgb(1, 1, 1) : ink });
    page.drawText(v, {
      x: pageW - margin - 12 - bold.widthOfTextAtSize(v, highlight ? 11.5 : 9),
      y: y - (highlight ? 18 : 14),
      size: highlight ? 11.5 : 9,
      font: bold,
      color: highlight ? rgb(1, 1, 1) : ink,
    });
    y -= rH;
  }

  y -= 18;
  page.drawText('Amount in words (Remaining Balance / Net Due):', { x: margin, y, size: 7.5, font, color: muted });
  y -= 13;
  page.drawText(pdfSafe(amountInWordsINR(calc.remainingBalancePaise)), { x: margin, y, size: 9, font: bold, color: navy });

  y -= 28;
  page.drawText(`Note: Pending planned payments (${pdfINR(calc.totalPendingPaymentsPaise)}) are NOT deducted from Net Amount Due.`, { x: margin, y, size: 7.5, font, color: muted });
  y -= 12;
  page.drawText(`Absent Impact (informational only, never double-subtracted): ${pdfINR(calc.absentImpactPaise)}`, { x: margin, y, size: 7.5, font, color: muted });

  page.drawText('This is a computer-generated payslip issued by GoVyapar. Previewing or downloading never alters payroll ledgers.', {
    x: margin,
    y: 56,
    size: 7,
    font,
    color: muted,
  });

  return doc.save();
}
