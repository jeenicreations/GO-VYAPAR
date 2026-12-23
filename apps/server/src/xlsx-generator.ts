import ExcelJS from 'exceljs';
import type {
  Employee,
  Organization,
  SalaryCalculationResult,
} from '../../../packages/shared/src/types.ts';
import {
  formatDurationHHMM,
  sanitizeSpreadsheetText,
} from '../../../packages/shared/src/utils.ts';

export type PayslipExportMode = 'month' | 'single_date' | 'weekly';

export interface PayslipExportRow {
  employee: Employee;
  calc: SalaryCalculationResult;
  categoryName: string;
  departmentName: string;
  periodLabel: string;
  factor: number; // 1 for full month, scaled ratio for single_date / weekly so fixed amounts NEVER repeat per day
}

/**
 * Generates an actual .xlsx workbook for Payslip Report export across all 3 modes:
 * - month (Full Payslip)
 * - single_date (Per Day Earnings)
 * - weekly (Up to 7 Days inclusive)
 *
 * Includes frozen headers, auto-filters, typed numbers/dates, INR format, readable widths, totals,
 * and spreadsheet formula-injection sanitization on all user-entered text.
 */
export async function generatePayslipXLSX(params: {
  org: Organization;
  mode: PayslipExportMode;
  periodHeading: string;
  rows: PayslipExportRow[];
}): Promise<Buffer> {
  const { org, mode, periodHeading, rows } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'GoVyapar';
  wb.created = new Date('2026-12-23T00:00:00Z');

  const ws = wb.addWorksheet('Payslip Report', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  // Title rows
  ws.mergeCells('A1:AD1');
  const titleCell = ws.getCell('A1');
  titleCell.value = sanitizeSpreadsheetText(`${org.displayBrand || 'GoVyapar'} — ${org.name}`);
  titleCell.font = { bold: true, size: 14, color: { argb: 'FF103D68' } };

  ws.mergeCells('A2:AD2');
  const subCell = ws.getCell('A2');
  const modeLabel =
    mode === 'month'
      ? 'Full Month Payslip'
      : mode === 'single_date'
      ? 'Single Date (Per Day Earnings)'
      : 'Weekly Payments (Up to 7 Days)';
  subCell.value = sanitizeSpreadsheetText(`Report: ${modeLabel}  |  Period: ${periodHeading}  |  Employees: ${rows.length}`);
  subCell.font = { italic: true, size: 10, color: { argb: 'FF475569' } };

  ws.addRow([]); // row 3 spacer

  const headers = [
    'Employee Name',
    'Employee ID',
    'Status Badge',
    'Designation',
    'Date of Joining',
    'Category',
    'Department',
    'Pay Type',
    'Rate (INR)',
    'Total Hours',
    'Monthly CTC',
    'Basic Pay',
    'Absent Days',
    'Half Days',
    'Paid Leave',
    'Holidays',
    'Present on Holiday',
    'Week Offs',
    'Present on Week Off',
    'Full Present Days',
    'Payable Days',
    'Earned Base',
    'Benefits Breakdown',
    'Total Benefits',
    'Deductions Breakdown',
    'Total Deductions',
    'Loan Recovery',
    'OT Hours',
    'OT Amount',
    'Extra Rest-Day Pay',
    'Incentive',
    'Gross Earnings',
    'Net Salary',
    'Paid Amount',
    'Remaining Balance',
    'Settlement Status',
  ];

  const headerRow = ws.addRow(headers);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2264EC' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF103D68' } },
      bottom: { style: 'thin', color: { argb: 'FF103D68' } },
      left: { style: 'thin', color: { argb: 'FF1D4ED8' } },
      right: { style: 'thin', color: { argb: 'FF1D4ED8' } },
    };
  });

  const inrFmt = '"₹"#,##0.00';
  const sum = {
    earnedBase: 0,
    benefits: 0,
    deductions: 0,
    loan: 0,
    ot: 0,
    extra: 0,
    incentive: 0,
    gross: 0,
    net: 0,
    paid: 0,
    remaining: 0,
  };

  for (const item of rows) {
    const { employee, calc, categoryName, departmentName, factor } = item;
    // Scale fixed items by factor so single_date / weekly NEVER repeat whole month's fixed amounts
    const scale = (paise: number) => Math.round((paise * factor) / 100 * 100) / 100;
    const earnedBase = scale(calc.earnedBasePaise);
    const totalBen = scale(calc.totalBenefitsPaise);
    const totalDed = scale(calc.totalDeductionsPaise);
    const loan = scale(calc.loanDeductionPaise);
    const otAmt = scale(calc.overtimeEarningsPaise);
    const extraPay = scale(calc.weekOffEarningsPaise + calc.holidayEarningsPaise);
    const incentive = scale(calc.totalIncentivePaise);
    const gross = scale(calc.grossEarningsPaise);
    const net = scale(calc.netSalaryPaise);
    const paid = scale(calc.totalPaymentMadePaise);
    const remaining = Math.round((net + scale(calc.reimbursementsDuePaise) - paid) * 100) / 100;

    sum.earnedBase += earnedBase;
    sum.benefits += totalBen;
    sum.deductions += totalDed;
    sum.loan += loan;
    sum.ot += otAmt;
    sum.extra += extraPay;
    sum.incentive += incentive;
    sum.gross += gross;
    sum.net += net;
    sum.paid += paid;
    sum.remaining += remaining;

    const rateRupees =
      employee.payType === 'daily'
        ? employee.dailyRatePaise / 100
        : employee.payType === 'hourly'
        ? employee.hourlyRatePaise / 100
        : employee.monthlyRatePaise / 100;

    const benText = calc.benefitsBreakdown.map((b) => `${b.name}: ${(b.amountPaise / 100).toFixed(2)}`).join('; ') || '-';
    const dedText = calc.deductionsBreakdown.map((d) => `${d.name}: ${(d.amountPaise / 100).toFixed(2)}`).join('; ') || '-';

    const r = ws.addRow([
      sanitizeSpreadsheetText(employee.fullName),
      sanitizeSpreadsheetText(employee.code),
      employee.isArchived ? 'Archived' : 'Active',
      sanitizeSpreadsheetText(employee.designation),
      new Date(`${employee.joiningDate}T00:00:00Z`),
      sanitizeSpreadsheetText(categoryName),
      sanitizeSpreadsheetText(departmentName),
      employee.payType.toUpperCase(),
      rateRupees,
      formatDurationHHMM(calc.totalWorkedMinutes),
      calc.totalSalaryPaise / 100,
      calc.basicSalaryPaise / 100,
      calc.absentDays,
      calc.halfDays,
      calc.paidLeaveDays,
      calc.holidays,
      calc.presentOnHoliday,
      calc.weekOffs,
      calc.presentOnWeekOff,
      calc.fullPresentDays,
      calc.payableUnits,
      earnedBase,
      sanitizeSpreadsheetText(benText),
      totalBen,
      sanitizeSpreadsheetText(dedText),
      totalDed,
      loan,
      formatDurationHHMM(calc.overtimeMinutes),
      otAmt,
      extraPay,
      incentive,
      gross,
      net,
      paid,
      remaining,
      calc.settlementStatus,
    ]);

    r.getCell(5).numFmt = 'yyyy-mm-dd';
    for (const ci of [9, 11, 12, 22, 24, 26, 27, 29, 30, 31, 32, 33, 34, 35]) {
      r.getCell(ci).numFmt = inrFmt;
    }
  }

  // Totals row
  const totRow = ws.addRow([
    'TOTAL', '', '', '', '', '', '', '', '', '', '', '',
    '', '', '', '', '', '', '', '', '',
    Math.round(sum.earnedBase * 100) / 100, '',
    Math.round(sum.benefits * 100) / 100, '',
    Math.round(sum.deductions * 100) / 100,
    Math.round(sum.loan * 100) / 100, '',
    Math.round(sum.ot * 100) / 100,
    Math.round(sum.extra * 100) / 100,
    Math.round(sum.incentive * 100) / 100,
    Math.round(sum.gross * 100) / 100,
    Math.round(sum.net * 100) / 100,
    Math.round(sum.paid * 100) / 100,
    Math.round(sum.remaining * 100) / 100,
    '',
  ]);
  totRow.font = { bold: true };
  totRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
  });
  for (const ci of [22, 24, 26, 27, 29, 30, 31, 32, 33, 34, 35]) {
    totRow.getCell(ci).numFmt = inrFmt;
  }

  // Auto-filter on header row
  ws.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: Math.max(4, 4 + rows.length), column: headers.length },
  };

  // Readable column widths
  const widths = [24, 13, 11, 22, 14, 14, 16, 10, 12, 12, 14, 13, 10, 10, 10, 10, 12, 10, 12, 12, 12, 14, 24, 13, 24, 14, 13, 10, 13, 14, 12, 14, 14, 14, 16, 15];
  widths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

/**
 * Generates an Attendance / Directory / Generic Report XLSX workbook.
 */
export async function generateGenericReportXLSX(params: {
  org: Organization;
  title: string;
  periodHeading: string;
  headers: string[];
  dataRows: Array<Array<string | number | Date | null>>;
}): Promise<Buffer> {
  const { org, title, periodHeading, headers, dataRows } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'GoVyapar';
  const ws = wb.addWorksheet(title.slice(0, 30), {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  ws.mergeCells(1, 1, 1, Math.max(1, headers.length));
  ws.getCell('A1').value = sanitizeSpreadsheetText(`${org.displayBrand || 'GoVyapar'} — ${title}`);
  ws.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FF103D68' } };

  ws.mergeCells(2, 1, 2, Math.max(1, headers.length));
  ws.getCell('A2').value = sanitizeSpreadsheetText(`Period: ${periodHeading}  |  Rows: ${dataRows.length}`);
  ws.getCell('A2').font = { italic: true, size: 10, color: { argb: 'FF475569' } };

  ws.addRow([]);
  const hr = ws.addRow(headers);
  hr.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2264EC' } };
  });

  for (const row of dataRows) {
    const safeRow = row.map((v) => (typeof v === 'string' ? sanitizeSpreadsheetText(v) : v));
    ws.addRow(safeRow);
  }

  headers.forEach((h, i) => {
    ws.getColumn(i + 1).width = Math.max(14, Math.min(34, h.length + 6));
  });

  ws.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: Math.max(4, 4 + dataRows.length), column: headers.length },
  };

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}
