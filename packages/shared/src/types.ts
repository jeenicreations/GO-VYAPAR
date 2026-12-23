export type Role = 'admin' | 'manager' | 'employee';
export type PayType = 'monthly' | 'daily' | 'hourly';
export type AttendanceStatus =
  | 'present'
  | 'absent'
  | 'half_day'
  | 'leave'
  | 'week_off'
  | 'holiday'
  | 'not_marked';
export type PrimaryDayBucket = 'not_marked' | 'present' | 'absence' | 'leave';
export type PaymentStatus = 'Pending' | 'Paid' | 'Partially Paid';
export type RequestType = 'leave' | 'correction' | 'expense';
export type RequestStatus = 'Pending' | 'Approved' | 'Rejected';
export type HeadType = 'benefit' | 'deduction';
export type CalcMode = 'fixed' | 'percentage';
export type BasisMode = 'on_attendance' | 'flat';
export type LoanMode = 'one_time' | 'emi';
export type Language = 'en' | 'te';

export interface Organization {
  id: string;
  name: string;
  displayBrand: string;
  address: string;
  timezone: string;
  currency: string;
  payCycleDay: number;
  divisorPolicy: 'fixed_30' | 'calendar_days' | 'working_days';
  fixedDivisor: number;
  locationRequired: boolean;
  liveTrackingEnabled: boolean;
  loansEnabled: boolean;
  meetingsEnabled: boolean;
  graceLateMinutes: number;
  graceEarlyMinutes: number;
  autoAbsentAfterMinutes: number;
  overtimeEligibleAfterMinutes: number;
  demoMode: boolean;
  createdAt: string;
}

export interface Category {
  id: string;
  orgId: string;
  name: string;
  color: string;
  sortOrder: number;
}

export interface Department {
  id: string;
  orgId: string;
  name: string;
}

export interface Shift {
  id: string;
  orgId: string;
  name: string;
  startTime: string; // HH:MM
  endTime: string;   // HH:MM
  isOvernight: boolean;
  graceLateMinutes: number;
  graceEarlyMinutes: number;
  halfDayMinutes: number;
  fullDayMinutes: number;
}

export interface SalaryTemplate {
  id: string;
  orgId: string;
  name: string;
  payType: PayType;
  monthlyCtcPaise: number;
  basicPayPaise: number;
  dailyRatePaise: number;
  hourlyRatePaise: number;
  overtimeHourlyRatePaise: number;
  divisorPolicy: 'fixed_30' | 'calendar_days' | 'working_days';
  fixedDivisor: number;
  paidLeaveAllowed: number;
  paidHolidaysEnabled: boolean;
  paidWeekOffEnabled: boolean;
  extraHolidayMultiplier: number;
  extraWeekOffMultiplier: number;
  overtimeEligibleAfterMinutes: number;
  effectiveFrom: string;
}

export interface Employee {
  id: string;
  orgId: string;
  code: string;
  firstName: string;
  lastName: string;
  fullName: string;
  phone: string;
  email: string;
  designation: string;
  role: Role;
  departmentId: string | null;
  departmentName?: string;
  categoryId: string | null;
  categoryName?: string;
  managerId: string | null;
  shiftId: string | null;
  shiftName?: string;
  payType: PayType;
  salaryTemplateId: string | null;
  salaryTemplateName?: string;
  monthlyRatePaise: number;
  basicPayPaise: number;
  dailyRatePaise: number;
  hourlyRatePaise: number;
  overtimeHourlyRatePaise: number;
  divisorPolicy: 'fixed_30' | 'calendar_days' | 'working_days';
  fixedDivisor: number;
  currency: string;
  joiningDate: string; // YYYY-MM-DD
  effectiveDate: string;
  isArchived: boolean;
  archivedAt: string | null;
  avatarColor: string;
  avatarUrl?: string | null;
  accessActive: boolean;
  casualLeaveBalance: number;
  payrollConfigured: boolean;
  createdAt: string;
}

export interface PunchPair {
  id: string;
  inTime: string; // ISO or HH:MM local
  outTime: string | null;
  inLabel: string; // 12-hour e.g. 09:30 AM
  outLabel: string | null;
  inLocation: string | null;
  outLocation: string | null;
  durationMinutes: number;
  source: 'mobile' | 'web' | 'manual' | 'seed';
  note?: string;
}

export interface AttendanceDayRecord {
  id: string;
  orgId: string;
  employeeId: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  shiftId: string | null;
  shiftName?: string;
  punches: PunchPair[];
  firstIn: string | null;
  lastOut: string | null;
  workedMinutes: number;
  breakMinutes: number;
  lateMinutes: number;
  earlyMinutes: number;
  overtimeMinutes: number;
  isLate: boolean;
  isEarly: boolean;
  isNotMarkedOut: boolean;
  isPaidLeave: boolean;
  isHoliday: boolean;
  isWeekOff: boolean;
  correctionHistory: Array<{
    at: string;
    by: string;
    reason: string;
    previousStatus: AttendanceStatus;
    newStatus: AttendanceStatus;
  }>;
}

export interface DailyEmployeeRow {
  employee: Employee;
  date: string;
  dayRecord: AttendanceDayRecord;
  primaryBucket: PrimaryDayBucket;
  displayStatus: string;
  inLabel: string | null;
  outLabel: string | null;
  workedMinutes: number;
  workedFormatted: string;
  isLate: boolean;
  isEarly: boolean;
  isNotMarkedOut: boolean;
}

export interface DashboardStats {
  date: string;
  notMarked: number;
  present: number;
  absence: number;
  late: number;
  leave: number;
  early: number;
  heads: number;
  archived: number;
  notMarkedOut: number;
  admin: number;
  manager: number;
  employee: number;
  totalRecords: number;
}

export interface PayrollHead {
  id: string;
  orgId: string;
  employeeId: string;
  type: HeadType;
  name: string;
  calcMode: CalcMode;
  amountPaise: number;
  percentage: number;
  percentageBasis: 'basic' | 'gross' | 'monthly_ctc';
  basisMode: BasisMode;
  applicableMonths: string[]; // YYYY-MM
  createdAt: string;
}

export interface IncentiveEntry {
  id: string;
  orgId: string;
  employeeId: string;
  date: string; // YYYY-MM-DD
  periodMonth: string; // YYYY-MM
  amountPaise: number;
  remark: string;
  status: RequestStatus;
  createdBy: string;
  createdAt: string;
}

export interface PaymentEntry {
  id: string;
  orgId: string;
  employeeId: string;
  periodMonth: string; // YYYY-MM
  paymentDate: string; // YYYY-MM-DD
  amountPaise: number;
  status: PaymentStatus;
  remark: string;
  createdBy: string;
  createdAt: string;
}

export interface LoanInstallment {
  id: string;
  loanId: string;
  periodMonth: string; // YYYY-MM
  duePaise: number;
  deductedPaise: number;
  status: 'scheduled' | 'deducted' | 'skipped';
  deductedAt: string | null;
}

export interface LoanRecord {
  id: string;
  orgId: string;
  employeeId: string;
  title: string;
  mode: LoanMode;
  requestedPaise: number;
  givenPaise: number;
  monthlyEmiPaise: number;
  startMonth: string;
  endMonth: string;
  details: string;
  status: 'active' | 'closed' | 'cancelled';
  installments: LoanInstallment[];
  createdAt: string;
}

export interface ExpenseEntry {
  id: string;
  orgId: string;
  employeeId: string;
  date: string;
  periodMonth: string;
  title: string;
  amountPaise: number;
  receiptNote: string;
  status: RequestStatus;
  includeInPayroll: boolean;
  reimbursed: boolean;
  reimbursedAt: string | null;
  createdAt: string;
}

export interface OdometerTrip {
  id: string;
  orgId: string;
  employeeId: string;
  date: string;
  startKm: number;
  endKm: number;
  distanceKm: number;
  notes: string;
  createdAt: string;
}

export interface SalaryCalculationResult {
  employeeId: string;
  periodMonth: string;
  asOfDate: string;
  isPartialMonth: boolean;
  calendarDaysInMonth: number;
  periodEndDay: number;
  divisorDays: number;
  divisorPolicy: 'fixed_30' | 'calendar_days' | 'working_days';
  payType: PayType;
  currency: string;
  // Base info (paise)
  totalSalaryPaise: number;
  basicSalaryPaise: number;
  dailyRatePaise: number;
  hourlyRatePaise: number;
  overtimeHourlyRatePaise: number;
  // Attendance breakdown
  fullPresentDays: number;
  calendarPresentDays: number; // full + half
  halfDays: number;
  holidays: number;
  presentOnHoliday: number;
  weekOffs: number;
  presentOnWeekOff: number;
  absentDays: number;
  notMarkedDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  payableUnits: number; // exact number e.g. 21.5
  overtimeMinutes: number;
  totalWorkedMinutes: number;
  // Monetary line items (paise)
  earnedBasePaise: number;
  benefitsBreakdown: Array<{ id: string; name: string; amountPaise: number; basis: string }>;
  totalBenefitsPaise: number;
  weekOffEarningsPaise: number;
  holidayEarningsPaise: number;
  overtimeEarningsPaise: number;
  totalIncentivePaise: number;
  grossEarningsPaise: number;
  absentImpactPaise: number; // informational only, never double-subtracted
  deductionsBreakdown: Array<{ id: string; name: string; amountPaise: number; basis: string }>;
  totalDeductionsPaise: number;
  loanDeductionPaise: number;
  netSalaryPaise: number;
  reimbursementsDuePaise: number;
  totalPaymentMadePaise: number; // ONLY Paid + Partially Paid actual settled amounts
  totalPendingPaymentsPaise: number; // informational, contributes 0 to settled
  remainingBalancePaise: number;
  settlementStatus: 'Pending' | 'Partially Paid' | 'Paid' | 'Overpaid';
  formulaNotes: string[];
  validationErrors: string[];
}

export interface PayslipSnapshot {
  id: string;
  orgId: string;
  employeeId: string;
  periodMonth: string;
  version: number;
  status: 'Draft' | 'Issued' | 'Reopened';
  asOfDate: string;
  snapshotJson: SalaryCalculationResult;
  employeeName: string;
  employeeCode: string;
  designation: string;
  departmentName: string;
  issuedAt: string | null;
  reopenReason: string | null;
  createdBy: string;
  createdAt: string;
}

export interface WorkTask {
  id: string;
  orgId: string;
  title: string;
  description: string;
  assigneeId: string;
  assigneeName?: string;
  dueDate: string;
  status: 'Open' | 'In Progress' | 'Done';
  meetingDate?: string | null;
  meetingTime?: string | null;
  meetingUrl?: string | null;
  comments: Array<{ id: string; by: string; at: string; text: string }>;
  createdAt: string;
}

export interface AppRequest {
  id: string;
  orgId: string;
  employeeId: string;
  employeeName?: string;
  type: RequestType;
  date: string;
  endDate?: string | null;
  title: string;
  reason: string;
  amountPaise?: number;
  requestedStatus?: AttendanceStatus;
  requestedIn?: string;
  requestedOut?: string;
  status: RequestStatus;
  reviewerId: string | null;
  reviewerName?: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  receiptRef?: string | null;
  appliedOnce: boolean;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  orgId: string;
  userId: string;
  title: string;
  body: string;
  deepLink: string;
  read: boolean;
  createdAt: string;
}

export interface Holiday {
  id: string;
  orgId: string;
  date: string;
  name: string;
  isPaid: boolean;
}

export interface AuthSession {
  token: string;
  userId: string;
  orgId: string;
  employeeId: string;
  role: Role;
  fullName: string;
  email: string;
  phone: string;
  designation: string;
  expiresAt: string;
}

export interface AuditEvent {
  id: string;
  orgId: string;
  actorId: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}
