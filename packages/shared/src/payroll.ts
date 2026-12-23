import type {
  AttendanceDayRecord,
  Employee,
  ExpenseEntry,
  IncentiveEntry,
  LoanRecord,
  PaymentEntry,
  PayrollHead,
  SalaryCalculationResult,
} from './types.ts';

/**
 * Round a floating value to exact integer paise (half-up).
 */
export function roundToPaise(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return val >= 0 ? Math.floor(val + 0.5 + 1e-9) : -Math.floor(-val + 0.5 + 1e-9);
}

/**
 * Multiply paise by exact rational numerator / denominator and round once to integer paise.
 */
export function mulDivPaise(paise: number, numerator: number, denominator: number): number {
  if (denominator === 0) return 0;
  return roundToPaise((paise * numerator) / denominator);
}

/**
 * Compute days in a YYYY-MM calendar month (handles leap years accurately).
 */
export function daysInMonth(periodMonth: string): number {
  const [y, m] = periodMonth.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * Count paid week-offs in a month (default Sundays = 0) up to endDay.
 */
export function countWeekOffsInRange(year: number, month: number, endDay: number): number {
  let count = 0;
  for (let d = 1; d <= endDay; d++) {
    if (new Date(Date.UTC(year, month - 1, d)).getUTCDay() === 0) {
      count++;
    }
  }
  return count;
}

/**
 * Resolve payable divisor days based on configured org/employee policy.
 */
export function resolveDivisorDays(
  policy: 'fixed_30' | 'calendar_days' | 'working_days',
  fixedDivisor: number,
  periodMonth: string,
  holidaysCount = 0
): number {
  const totalCalDays = daysInMonth(periodMonth);
  if (policy === 'fixed_30') return fixedDivisor > 0 ? fixedDivisor : 30;
  if (policy === 'calendar_days') return totalCalDays;
  const [y, m] = periodMonth.split('-').map(Number);
  const sundays = countWeekOffsInRange(y, m, totalCalDays);
  return Math.max(1, totalCalDays - sundays - holidaysCount);
}

export interface CalculateSalaryInput {
  employee: Employee;
  periodMonth: string; // YYYY-MM
  asOfDate: string;    // YYYY-MM-DD
  attendance: AttendanceDayRecord[];
  heads: PayrollHead[];
  incentives: IncentiveEntry[];
  payments: PaymentEntry[];
  loans: LoanRecord[];
  expenses: ExpenseEntry[];
  paidWeekOffEnabled?: boolean;
  paidHolidaysEnabled?: boolean;
  extraHolidayMultiplier?: number;
  extraWeekOffMultiplier?: number;
}

/**
 * Single authoritative server-side salary calculator.
 * Uses integer paise and integer minutes; rounds monetary items only after multiplying by exact units.
 *
 * Formulas:
 * - Earned monthly base = monthly base * payable units / configured divisor.
 * - Payable units = full days + half-day units (0.5) + eligible paid leave + paid holidays + paid week offs (each counted once).
 * - Gross earnings = earned base + applicable benefits + approved incentives + overtime + extra holiday/week-off pay.
 * - Net salary = gross earnings - deductions - due loan recoveries.
 * - Remaining balance = net salary + separately due approved reimbursements - settled payments (Paid / Partially Paid).
 * - Absent impact is informational only and NEVER double-subtracted.
 * - Pending payments contribute 0 to settled payments.
 */
export function calculateSalary(input: CalculateSalaryInput): SalaryCalculationResult {
  const {
    employee,
    periodMonth,
    asOfDate,
    attendance,
    heads,
    incentives,
    payments,
    loans,
    expenses,
    paidWeekOffEnabled = true,
    paidHolidaysEnabled = true,
    extraHolidayMultiplier = 1,
    extraWeekOffMultiplier = 1,
  } = input;

  const calDays = daysInMonth(periodMonth);
  const monthStart = `${periodMonth}-01`;
  const monthEnd = `${periodMonth}-${String(calDays).padStart(2, '0')}`;
  const isPartialMonth = asOfDate < monthEnd && asOfDate >= monthStart;
  const effectiveEndDate = asOfDate < monthEnd ? asOfDate : monthEnd;
  const periodEndDay = effectiveEndDate >= monthStart
    ? Math.min(calDays, Number(effectiveEndDate.slice(8, 10)))
    : 0;

  const validationErrors: string[] = [];
  if (!employee.payrollConfigured) {
    validationErrors.push('Payroll template is not configured for this employee.');
  }

  // Filter attendance strictly within the period and <= effectiveEndDate and >= joiningDate
  const joinDate = employee.joiningDate || '1900-01-01';
  const periodDays = attendance.filter(
    (d) =>
      d.date >= monthStart &&
      d.date <= effectiveEndDate &&
      d.date >= joinDate
  );

  // Deduplicate by date (last record wins) so no day is ever counted twice
  const byDate = new Map<string, AttendanceDayRecord>();
  for (const rec of periodDays) {
    byDate.set(rec.date, rec);
  }

  let fullPresentDays = 0;
  let halfDays = 0;
  let holidays = 0;
  let presentOnHoliday = 0;
  let weekOffs = 0;
  let presentOnWeekOff = 0;
  let absentDays = 0;
  let notMarkedDays = 0;
  let paidLeaveDays = 0;
  let unpaidLeaveDays = 0;
  let overtimeMinutes = 0;
  let totalWorkedMinutes = 0;

  for (const rec of byDate.values()) {
    overtimeMinutes += Math.max(0, Math.round(rec.overtimeMinutes || 0));
    totalWorkedMinutes += Math.max(0, Math.round(rec.workedMinutes || 0));

    if (rec.isHoliday || rec.status === 'holiday') {
      holidays++;
      if (rec.punches.length > 0 || rec.workedMinutes > 0) {
        presentOnHoliday++;
      }
      continue;
    }

    if (rec.isWeekOff || rec.status === 'week_off') {
      weekOffs++;
      if (rec.punches.length > 0 || rec.workedMinutes > 0) {
        presentOnWeekOff++;
      }
      continue;
    }

    switch (rec.status) {
      case 'present':
        fullPresentDays++;
        break;
      case 'half_day':
        halfDays++;
        break;
      case 'leave':
        if (rec.isPaidLeave) paidLeaveDays++;
        else unpaidLeaveDays++;
        break;
      case 'absent':
        absentDays++;
        break;
      case 'not_marked':
      default:
        notMarkedDays++;
        break;
    }
  }

  const calendarPresentDays = fullPresentDays + halfDays;
  const paidHolidayUnits = paidHolidaysEnabled ? holidays : 0;
  const paidWeekOffUnits = paidWeekOffEnabled ? weekOffs : 0;

  // Payable units in exact half-day increments (avoid float drift with integer halves)
  const payableHalves =
    fullPresentDays * 2 +
    halfDays * 1 +
    paidLeaveDays * 2 +
    paidHolidayUnits * 2 +
    paidWeekOffUnits * 2;
  const payableUnits = payableHalves / 2;

  const divisorDays = resolveDivisorDays(
    employee.divisorPolicy,
    employee.fixedDivisor,
    periodMonth,
    holidays
  );

  const totalSalaryPaise = employee.monthlyRatePaise;
  const basicSalaryPaise = employee.basicPayPaise > 0 ? employee.basicPayPaise : employee.monthlyRatePaise;
  const dailyRatePaise =
    employee.payType === 'daily'
      ? employee.dailyRatePaise
      : mulDivPaise(totalSalaryPaise, 1, divisorDays);
  const hourlyRatePaise =
    employee.payType === 'hourly'
      ? employee.hourlyRatePaise
      : mulDivPaise(dailyRatePaise, 1, 8);
  const overtimeHourlyRatePaise =
    employee.overtimeHourlyRatePaise > 0 ? employee.overtimeHourlyRatePaise : hourlyRatePaise;

  // Earned base (exact rational multiplication then single round to paise)
  let earnedBasePaise = 0;
  if (employee.payType === 'monthly') {
    // monthlyBase * (payableHalves / 2) / divisorDays = monthlyBase * payableHalves / (2 * divisorDays)
    earnedBasePaise = mulDivPaise(totalSalaryPaise, payableHalves, 2 * divisorDays);
  } else if (employee.payType === 'daily') {
    earnedBasePaise = mulDivPaise(employee.dailyRatePaise, payableHalves, 2);
  } else {
    // hourly
    earnedBasePaise = mulDivPaise(employee.hourlyRatePaise, totalWorkedMinutes, 60);
  }

  // Informational absent impact (NEVER subtracted from gross again for monthly)
  const absentImpactPaise =
    employee.payType === 'monthly'
      ? mulDivPaise(totalSalaryPaise, absentDays, divisorDays)
      : mulDivPaise(dailyRatePaise, absentDays, 1);

  // Extra holiday / week-off earnings (only for days actually worked on a holiday/week-off)
  const weekOffEarningsPaise =
    presentOnWeekOff > 0
      ? roundToPaise(presentOnWeekOff * dailyRatePaise * Math.max(0, extraWeekOffMultiplier))
      : 0;
  const holidayEarningsPaise =
    presentOnHoliday > 0
      ? roundToPaise(presentOnHoliday * dailyRatePaise * Math.max(0, extraHolidayMultiplier))
      : 0;

  // Overtime earnings = overtimeMinutes * overtimeHourlyRatePaise / 60
  const overtimeEarningsPaise = mulDivPaise(overtimeHourlyRatePaise, overtimeMinutes, 60);

  // Applicable Benefits and Deductions for this periodMonth
  const applicableHeads = heads.filter(
    (h) => h.applicableMonths.length === 0 || h.applicableMonths.includes(periodMonth)
  );

  const benefitsBreakdown: Array<{ id: string; name: string; amountPaise: number; basis: string }> = [];
  const deductionsBreakdown: Array<{ id: string; name: string; amountPaise: number; basis: string }> = [];
  let totalBenefitsPaise = 0;
  let totalDeductionsPaise = 0;

  const computeHeadAmount = (h: PayrollHead): number => {
    let baseAmount = 0;
    if (h.calcMode === 'fixed') {
      baseAmount = h.amountPaise;
    } else {
      const basisPaise =
        h.percentageBasis === 'basic'
          ? basicSalaryPaise
          : h.percentageBasis === 'monthly_ctc'
          ? totalSalaryPaise
          : earnedBasePaise;
      baseAmount = mulDivPaise(basisPaise, Math.round(h.percentage * 100), 10000);
    }
    if (h.basisMode === 'on_attendance') {
      return mulDivPaise(baseAmount, payableHalves, 2 * divisorDays);
    }
    return baseAmount;
  };

  for (const h of applicableHeads) {
    const amt = computeHeadAmount(h);
    const basisDesc = `${h.calcMode === 'fixed' ? 'Fixed' : `${h.percentage}% of ${h.percentageBasis}`} · ${
      h.basisMode === 'on_attendance' ? 'On Attendance' : 'Flat'
    }`;
    if (h.type === 'benefit') {
      benefitsBreakdown.push({ id: h.id, name: h.name, amountPaise: amt, basis: basisDesc });
      totalBenefitsPaise += amt;
    } else {
      deductionsBreakdown.push({ id: h.id, name: h.name, amountPaise: amt, basis: basisDesc });
      totalDeductionsPaise += amt;
    }
  }

  // Approved incentives for this periodMonth (each counted once by ID)
  const seenIncentives = new Set<string>();
  let totalIncentivePaise = 0;
  for (const inc of incentives) {
    if (inc.periodMonth === periodMonth && inc.status === 'Approved' && !seenIncentives.has(inc.id)) {
      seenIncentives.add(inc.id);
      totalIncentivePaise += inc.amountPaise;
    }
  }

  // Gross earnings
  const grossEarningsPaise =
    earnedBasePaise +
    totalBenefitsPaise +
    totalIncentivePaise +
    overtimeEarningsPaise +
    weekOffEarningsPaise +
    holidayEarningsPaise;

  // Loan / EMI due for this periodMonth (each installment counted once; never double-applied on preview)
  let loanDeductionPaise = 0;
  const seenInst = new Set<string>();
  for (const loan of loans) {
    if (loan.status !== 'active' && loan.status !== 'closed') continue;
    for (const inst of loan.installments) {
      if (inst.periodMonth === periodMonth && inst.status !== 'skipped' && !seenInst.has(inst.id)) {
        seenInst.add(inst.id);
        loanDeductionPaise += inst.status === 'deducted' ? inst.deductedPaise : inst.duePaise;
      }
    }
  }

  // Net salary = gross - deductions - due loan recoveries
  const netSalaryPaise = grossEarningsPaise - totalDeductionsPaise - loanDeductionPaise;

  // Separately due approved reimbursements included in payroll settlement (not yet reimbursed)
  let reimbursementsDuePaise = 0;
  for (const exp of expenses) {
    if (
      exp.periodMonth === periodMonth &&
      exp.status === 'Approved' &&
      exp.includeInPayroll &&
      !exp.reimbursed
    ) {
      reimbursementsDuePaise += exp.amountPaise;
    }
  }

  // Payments: Pending is a plan and contributes ZERO to settled payments!
  let totalPaymentMadePaise = 0;
  let totalPendingPaymentsPaise = 0;
  for (const p of payments) {
    if (p.periodMonth !== periodMonth) continue;
    if (p.status === 'Paid' || p.status === 'Partially Paid') {
      totalPaymentMadePaise += p.amountPaise;
    } else {
      totalPendingPaymentsPaise += p.amountPaise;
    }
  }

  const remainingBalancePaise = netSalaryPaise + reimbursementsDuePaise - totalPaymentMadePaise;

  let settlementStatus: SalaryCalculationResult['settlementStatus'] = 'Pending';
  if (remainingBalancePaise < 0) {
    settlementStatus = 'Overpaid';
  } else if (remainingBalancePaise === 0 && (netSalaryPaise + reimbursementsDuePaise > 0 || totalPaymentMadePaise > 0)) {
    settlementStatus = 'Paid';
  } else if (totalPaymentMadePaise > 0) {
    settlementStatus = 'Partially Paid';
  }

  const formulaNotes: string[] = [
    employee.payType === 'monthly'
      ? `Earned base = ${(totalSalaryPaise / 100).toFixed(2)} × ${payableUnits} / ${divisorDays} (${employee.divisorPolicy}) = ${(earnedBasePaise / 100).toFixed(2)}`
      : employee.payType === 'daily'
      ? `Earned base = ${(employee.dailyRatePaise / 100).toFixed(2)} × ${payableUnits} days = ${(earnedBasePaise / 100).toFixed(2)}`
      : `Earned base = ${(employee.hourlyRatePaise / 100).toFixed(2)} × ${(totalWorkedMinutes / 60).toFixed(2)} hrs = ${(earnedBasePaise / 100).toFixed(2)}`,
    `Payable units (${payableUnits}) = ${fullPresentDays} full + ${halfDays * 0.5} half + ${paidLeaveDays} paid leave + ${paidHolidayUnits} paid holiday + ${paidWeekOffUnits} paid week off`,
    `Calendar Present (${calendarPresentDays}) includes half days; Payroll full present (${fullPresentDays}) is separate`,
    'Absent impact is informational only and never subtracted twice when base is prorated.',
    'Pending payments contribute ₹0.00 to settled payments.',
  ];
  if (isPartialMonth) {
    formulaNotes.push(`Incomplete month calculated as of ${asOfDate}.`);
  }

  return {
    employeeId: employee.id,
    periodMonth,
    asOfDate: effectiveEndDate,
    isPartialMonth,
    calendarDaysInMonth: calDays,
    periodEndDay,
    divisorDays,
    divisorPolicy: employee.divisorPolicy,
    payType: employee.payType,
    currency: employee.currency || 'INR',
    totalSalaryPaise,
    basicSalaryPaise,
    dailyRatePaise,
    hourlyRatePaise,
    overtimeHourlyRatePaise,
    fullPresentDays,
    calendarPresentDays,
    halfDays,
    holidays,
    presentOnHoliday,
    weekOffs,
    presentOnWeekOff,
    absentDays,
    notMarkedDays,
    paidLeaveDays,
    unpaidLeaveDays,
    payableUnits,
    overtimeMinutes,
    totalWorkedMinutes,
    earnedBasePaise,
    benefitsBreakdown,
    totalBenefitsPaise,
    weekOffEarningsPaise,
    holidayEarningsPaise,
    overtimeEarningsPaise,
    totalIncentivePaise,
    grossEarningsPaise,
    absentImpactPaise,
    deductionsBreakdown,
    totalDeductionsPaise,
    loanDeductionPaise,
    netSalaryPaise,
    reimbursementsDuePaise,
    totalPaymentMadePaise,
    totalPendingPaymentsPaise,
    remainingBalancePaise,
    settlementStatus,
    formulaNotes,
    validationErrors,
  };
}
