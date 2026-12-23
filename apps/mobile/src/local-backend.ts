import {
  amountInWordsINR,
  calculateSalary,
  daysInMonth,
  format12Hour,
  formatDateShort,
  formatDurationHHMM,
  formatMonthYear,
  inclusiveDayCount,
  isValidMeetUrl,
  sanitizeSpreadsheetText,
  shiftMonth,
  type AppRequest,
  type AttendanceDayRecord,
  type AttendanceStatus,
  type Category,
  type DashboardStats,
  type Department,
  type Employee,
  type ExpenseEntry,
  type Holiday,
  type IncentiveEntry,
  type LoanInstallment,
  type LoanRecord,
  type Organization,
  type PaymentEntry,
  type PayrollHead,
  type PayslipSnapshot,
  type PrimaryDayBucket,
  type Role,
  type SalaryTemplate,
  type Shift,
  type WorkTask,
} from '@govyapar/shared';

const STORAGE_KEY = 'govyapar_standalone_db_v1';
const AUTH_SESSION_KEY = 'govyapar_standalone_auth_v1';

// Dedicated synthetic demo credentials (NOT any real personal email/password).
export const DEMO_LOGIN_EMAIL = 'demo@govyapar.local';
export const DEMO_LOGIN_PASSWORD = 'GoVyapar@123';

interface StandaloneDb {
  org: Organization;
  categories: Category[];
  departments: Department[];
  shifts: Shift[];
  holidays: Holiday[];
  salaryTemplates: SalaryTemplate[];
  employees: Employee[];
  attendanceDays: AttendanceDayRecord[];
  payrollHeads: PayrollHead[];
  incentives: IncentiveEntry[];
  payments: PaymentEntry[];
  loans: LoanRecord[];
  expenses: ExpenseEntry[];
  payslips: PayslipSnapshot[];
  tasks: WorkTask[];
  requests: AppRequest[];
  odometerTrips: Array<{
    id: string;
    orgId: string;
    employeeId: string;
    date: string;
    startKm: number;
    endKm: number;
    distanceKm: number;
    notes: string;
    createdAt: string;
  }>;
}

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function makeEmptyDb(): StandaloneDb {
  return {
    org: {
      id: 'govyapar-main',
      name: 'GoVyapar',
      displayBrand: 'GoVyapar',
      address: '',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      payCycleDay: 1,
      divisorPolicy: 'fixed_30',
      fixedDivisor: 30,
      locationRequired: false,
      liveTrackingEnabled: false,
      loansEnabled: true,
      meetingsEnabled: false,
      graceLateMinutes: 15,
      graceEarlyMinutes: 15,
      autoAbsentAfterMinutes: 720,
      overtimeEligibleAfterMinutes: 30,
      demoMode: false,
      createdAt: new Date().toISOString(),
    },
    categories: [],
    departments: [],
    shifts: [],
    holidays: [],
    salaryTemplates: [],
    employees: [],
    attendanceDays: [],
    payrollHeads: [],
    incentives: [],
    payments: [],
    loans: [],
    expenses: [],
    payslips: [],
    tasks: [],
    requests: [],
    odometerTrips: [],
  };
}

function loadDb(): StandaloneDb {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as StandaloneDb;
  } catch {
    // ignore storage errors
  }
  const empty = makeEmptyDb();
  saveDb(empty);
  return empty;
}

function saveDb(db: StandaloneDb): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // ignore storage errors
  }
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function getDayRecord(db: StandaloneDb, employeeId: string, date: string): AttendanceDayRecord {
  const found = db.attendanceDays.find((d) => d.employeeId === employeeId && d.date === date);
  if (found) return found;
  const isHol = db.holidays.some((h) => h.date === date);
  return {
    id: `att-${employeeId}-${date}`,
    orgId: db.org.id,
    employeeId,
    date,
    status: isHol ? 'holiday' : 'not_marked',
    shiftId: null,
    punches: [],
    firstIn: null,
    lastOut: null,
    workedMinutes: 0,
    breakMinutes: 0,
    lateMinutes: 0,
    earlyMinutes: 0,
    overtimeMinutes: 0,
    isLate: false,
    isEarly: false,
    isNotMarkedOut: false,
    isPaidLeave: false,
    isHoliday: isHol,
    isWeekOff: false,
    correctionHistory: [],
  };
}

function getMonthAttendance(db: StandaloneDb, employeeId: string, month: string): AttendanceDayRecord[] {
  const n = daysInMonth(month);
  const out: AttendanceDayRecord[] = [];
  for (let d = 1; d <= n; d++) {
    out.push(getDayRecord(db, employeeId, `${month}-${String(d).padStart(2, '0')}`));
  }
  return out;
}

function primaryBucketFor(rec: AttendanceDayRecord): PrimaryDayBucket {
  if (rec.status === 'present' || rec.status === 'half_day') return 'present';
  if (rec.status === 'absent') return 'absence';
  if (rec.status === 'leave') return 'leave';
  return 'not_marked';
}

function buildEmployeeRow(db: StandaloneDb, emp: Employee, date: string) {
  const rec = getDayRecord(db, emp.id, date);
  const pBucket = primaryBucketFor(rec);
  const cat = db.categories.find((c) => c.id === emp.categoryId);
  const dept = db.departments.find((d) => d.id === emp.departmentId);
  const shift = db.shifts.find((s) => s.id === emp.shiftId);
  return {
    employee: {
      ...emp,
      categoryName: cat?.name,
      departmentName: dept?.name,
      shiftName: shift?.name,
    },
    date,
    dayRecord: rec,
    primaryBucket: pBucket,
    displayStatus: rec.isNotMarkedOut
      ? 'Not Marked Out'
      : rec.status === 'not_marked'
      ? 'Not Marked'
      : rec.status === 'present'
      ? 'Present'
      : rec.status === 'half_day'
      ? 'Half Day'
      : rec.status === 'leave'
      ? 'Leave'
      : rec.status === 'week_off'
      ? 'Week Off'
      : rec.status === 'holiday'
      ? 'Holiday'
      : 'Absent',
    inLabel: rec.firstIn ? format12Hour(rec.firstIn) : null,
    outLabel: rec.lastOut ? format12Hour(rec.lastOut) : null,
    workedMinutes: rec.workedMinutes,
    workedFormatted: formatDurationHHMM(rec.workedMinutes),
    isLate: rec.isLate,
    isEarly: rec.isEarly,
    isNotMarkedOut: rec.isNotMarkedOut,
  };
}

function computeSalaryBundle(db: StandaloneDb, empId: string, month: string) {
  const emp = db.employees.find((e) => e.id === empId);
  if (!emp) throw new Error('Employee not found.');
  const attendance = getMonthAttendance(db, empId, month);
  const heads = db.payrollHeads.filter((h) => h.employeeId === empId);
  const incentives = db.incentives.filter((i) => i.employeeId === empId);
  const payments = db.payments.filter((p) => p.employeeId === empId);
  const loans = db.loans.filter((l) => l.employeeId === empId);
  const expenses = db.expenses.filter((x) => x.employeeId === empId);
  const calculation = calculateSalary({
    employee: emp,
    periodMonth: month,
    asOfDate: todayIso(),
    attendance,
    heads,
    incentives,
    payments,
    loans,
    expenses,
  });
  return { employee: emp, calculation, heads, incentives, payments, loans, expenses };
}

function defaultSession() {
  const today = todayIso();
  return {
    token: 'demo-session-token',
    userId: 'demo-user',
    orgId: 'govyapar-main',
    employeeId: '',
    role: 'admin' as Role,
    fullName: 'GoVyapar Admin',
    email: DEMO_LOGIN_EMAIL,
    phone: '',
    designation: 'Demo Workspace',
    expiresAt: '2099-12-31T23:59:59.000Z',
    payrollGrant: true,
    exportGrant: true,
    noAuth: false,
    defaultDate: today,
    defaultMonth: today.slice(0, 7),
  };
}

function isAuthedLocally(): boolean {
  try {
    return localStorage.getItem(AUTH_SESSION_KEY) === 'true';
  } catch {
    return false;
  }
}

function setAuthedLocally(val: boolean): void {
  try {
    if (val) localStorage.setItem(AUTH_SESSION_KEY, 'true');
    else localStorage.removeItem(AUTH_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function handleLocalApi<T = unknown>(rawPath: string, options: RequestInit = {}): Promise<T> {
  const url = new URL(rawPath, 'https://local.govyapar');
  const pathname = url.pathname;
  const method = (options.method || 'GET').toUpperCase();
  const body: Record<string, unknown> = options.body && typeof options.body === 'string'
    ? (JSON.parse(options.body) as Record<string, unknown>)
    : {};
  const db = loadDb();
  const today = todayIso();
  const curMonth = today.slice(0, 7);

  if (pathname === '/api/health') {
    return { ok: true, brand: 'GoVyapar', demoMode: false, noAuth: true, standalone: true, date: today } as T;
  }

  if (pathname === '/api/auth/me') {
    if (!isAuthedLocally()) {
      throw new Error('Authentication required.');
    }
    return defaultSession() as T;
  }
  if (pathname === '/api/auth/login') {
    if (body.demoRole) {
      setAuthedLocally(true);
      return defaultSession() as T;
    }
    const id = String(body.identifier || body.email || '').trim().toLowerCase();
    const pw = String(body.password || '');
    if (id === DEMO_LOGIN_EMAIL && pw === DEMO_LOGIN_PASSWORD) {
      setAuthedLocally(true);
      return defaultSession() as T;
    }
    throw new Error('Invalid email or password.');
  }
  if (pathname === '/api/auth/logout') {
    setAuthedLocally(false);
    return { ok: true } as T;
  }

  if (pathname === '/api/demo/reset' && method === 'POST') {
    const empty = makeEmptyDb();
    saveDb(empty);
    return { ok: true, date: today } as T;
  }

  if (pathname === '/api/org' && method === 'GET') {
    return db.org as T;
  }
  if (pathname === '/api/org' && method === 'PATCH') {
    db.org = { ...db.org, ...body } as Organization;
    saveDb(db);
    return db.org as T;
  }

  if (pathname === '/api/meta' && method === 'GET') {
    return {
      org: db.org,
      fixedDate: today,
      fixedMonth: curMonth,
      categories: db.categories,
      departments: db.departments,
      shifts: db.shifts,
      holidays: db.holidays,
      salaryTemplates: db.salaryTemplates,
    } as T;
  }

  if (pathname === '/api/categories' && method === 'POST') {
    const name = String(body.name || '').trim();
    if (!name) throw new Error('Category name required');
    const cat: Category = { id: uid('cat'), orgId: db.org.id, name, color: String(body.color || '#2563EB'), sortOrder: db.categories.length + 1 };
    db.categories.push(cat);
    saveDb(db);
    return cat as T;
  }

  if (pathname === '/api/dashboard/stats' && method === 'GET') {
    const date = url.searchParams.get('date') || today;
    const categoryId = url.searchParams.get('categoryId') || '';
    const allEmps = categoryId ? db.employees.filter((e) => e.categoryId === categoryId) : db.employees;
    const active = allEmps.filter((e) => !e.isArchived);
    const archived = allEmps.filter((e) => e.isArchived);
    const stats: DashboardStats = {
      date,
      notMarked: 0,
      present: 0,
      absence: 0,
      late: 0,
      leave: 0,
      early: 0,
      heads: active.length,
      archived: archived.length,
      notMarkedOut: 0,
      admin: active.filter((e) => e.role === 'admin').length,
      manager: active.filter((e) => e.role === 'manager').length,
      employee: active.filter((e) => e.role === 'employee').length,
      totalRecords: allEmps.length,
    };
    for (const emp of active) {
      const rec = getDayRecord(db, emp.id, date);
      const b = primaryBucketFor(rec);
      if (b === 'present') stats.present++;
      else if (b === 'absence') stats.absence++;
      else if (b === 'leave') stats.leave++;
      else stats.notMarked++;
      if (rec.isLate) stats.late++;
      if (rec.isEarly) stats.early++;
      if (rec.isNotMarkedOut) stats.notMarkedOut++;
    }
    return stats as T;
  }

  if (pathname === '/api/employees' && method === 'GET') {
    const date = url.searchParams.get('date') || today;
    const bucket = url.searchParams.get('bucket') || '';
    const categoryId = url.searchParams.get('categoryId') || '';
    const search = (url.searchParams.get('search') || '').trim().toLowerCase();
    const includeArchived = url.searchParams.get('includeArchived') === 'true' || bucket === 'archived';

    let emps = [...db.employees];
    if (categoryId) emps = emps.filter((e) => e.categoryId === categoryId);
    if (search) {
      emps = emps.filter(
        (e) =>
          e.fullName.toLowerCase().includes(search) ||
          e.code.toLowerCase().includes(search) ||
          e.phone.toLowerCase().includes(search)
      );
    }

    const rows = [];
    for (const emp of emps) {
      if (bucket === 'archived') { if (!emp.isArchived) continue; }
      else if (!includeArchived && emp.isArchived) continue;

      const row = buildEmployeeRow(db, emp, date);
      if (bucket === 'not_marked' && (emp.isArchived || row.primaryBucket !== 'not_marked')) continue;
      if (bucket === 'present' && (emp.isArchived || row.primaryBucket !== 'present')) continue;
      if (bucket === 'absence' && (emp.isArchived || row.primaryBucket !== 'absence')) continue;
      if (bucket === 'leave' && (emp.isArchived || row.primaryBucket !== 'leave')) continue;
      if (bucket === 'late' && (emp.isArchived || !row.isLate)) continue;
      if (bucket === 'early' && (emp.isArchived || !row.isEarly)) continue;
      if (bucket === 'not_marked_out' && (emp.isArchived || !row.isNotMarkedOut)) continue;
      if (bucket === 'admin' && (emp.isArchived || emp.role !== 'admin')) continue;
      if (bucket === 'manager' && (emp.isArchived || emp.role !== 'manager')) continue;
      if (bucket === 'employee' && (emp.isArchived || emp.role !== 'employee')) continue;
      rows.push(row);
    }
    return { date, count: rows.length, rows } as T;
  }

  if (pathname === '/api/employees' && method === 'POST') {
    const firstName = String(body.firstName || body.name || '').trim();
    const lastName = String(body.lastName || '').trim();
    const phone = String(body.phone || '').trim();
    if (!firstName || !phone || phone.replace(/\D/g, '').length < 7) {
      throw new Error('Name and valid unique company phone are required.');
    }
    if (db.employees.some((e) => e.phone === phone)) {
      throw new Error('Phone number already exists in this company.');
    }
    const colors = ['#2563EB', '#059669', '#D97706', '#7C3AED', '#DC2626', '#0891B2', '#4F46E5'];
    const monthlyRatePaise = Number(body.monthlyRatePaise || 0);
    const dailyRatePaise = Number(body.dailyRatePaise || 0);
    const hourlyRatePaise = Number(body.hourlyRatePaise || 0);
    const emp: Employee = {
      id: uid('emp'),
      orgId: db.org.id,
      code: String(body.code || `GV-${String(db.employees.length + 1).padStart(4, '0')}`),
      firstName,
      lastName,
      fullName: `${firstName} ${lastName}`.trim(),
      phone,
      email: String(body.email || ''),
      designation: String(body.designation || 'Staff'),
      role: (body.role as Role) || 'employee',
      departmentId: body.departmentId ? String(body.departmentId) : null,
      categoryId: body.categoryId ? String(body.categoryId) : null,
      managerId: body.managerId ? String(body.managerId) : null,
      shiftId: body.shiftId ? String(body.shiftId) : null,
      payType: (body.payType as Employee['payType']) || 'monthly',
      salaryTemplateId: body.salaryTemplateId ? String(body.salaryTemplateId) : null,
      monthlyRatePaise,
      basicPayPaise: body.basicPayPaise !== undefined ? Number(body.basicPayPaise) : monthlyRatePaise,
      dailyRatePaise,
      hourlyRatePaise,
      overtimeHourlyRatePaise: Number(body.overtimeHourlyRatePaise || 0),
      divisorPolicy: (body.divisorPolicy as Employee['divisorPolicy']) || 'fixed_30',
      fixedDivisor: Number(body.fixedDivisor || 30),
      currency: 'INR',
      joiningDate: String(body.joiningDate || today),
      effectiveDate: String(body.effectiveDate || today),
      isArchived: false,
      archivedAt: null,
      avatarColor: colors[db.employees.length % colors.length],
      accessActive: false,
      casualLeaveBalance: 12,
      payrollConfigured: monthlyRatePaise > 0 || dailyRatePaise > 0 || hourlyRatePaise > 0,
      createdAt: new Date().toISOString(),
    };
    db.employees.push(emp);
    saveDb(db);
    return emp as T;
  }

  const empMatch = pathname.match(/^\/api\/employees\/([^/]+)(?:\/(.*))?$/);
  if (empMatch) {
    const empId = decodeURIComponent(empMatch[1]);
    const sub = empMatch[2] || '';
    const empIdx = db.employees.findIndex((e) => e.id === empId);
    if (empIdx === -1) throw new Error('Employee not found.');
    const emp = db.employees[empIdx];

    if (sub === '' && method === 'GET') return emp as T;
    if (sub === '' && method === 'PATCH') {
      const firstName = body.firstName !== undefined ? String(body.firstName).trim() : emp.firstName;
      const lastName = body.lastName !== undefined ? String(body.lastName).trim() : emp.lastName;
      const monthlyRatePaise = body.monthlyRatePaise !== undefined ? Number(body.monthlyRatePaise) : emp.monthlyRatePaise;
      const dailyRatePaise = body.dailyRatePaise !== undefined ? Number(body.dailyRatePaise) : emp.dailyRatePaise;
      const hourlyRatePaise = body.hourlyRatePaise !== undefined ? Number(body.hourlyRatePaise) : emp.hourlyRatePaise;
      const updated: Employee = {
        ...emp,
        firstName,
        lastName,
        fullName: `${firstName} ${lastName}`.trim(),
        phone: body.phone !== undefined ? String(body.phone).trim() : emp.phone,
        email: body.email !== undefined ? String(body.email) : emp.email,
        designation: body.designation !== undefined ? String(body.designation) : emp.designation,
        role: (body.role as Role) || emp.role,
        departmentId: body.departmentId !== undefined ? (body.departmentId ? String(body.departmentId) : null) : emp.departmentId,
        categoryId: body.categoryId !== undefined ? (body.categoryId ? String(body.categoryId) : null) : emp.categoryId,
        shiftId: body.shiftId !== undefined ? (body.shiftId ? String(body.shiftId) : null) : emp.shiftId,
        payType: (body.payType as Employee['payType']) || emp.payType,
        monthlyRatePaise,
        basicPayPaise: body.basicPayPaise !== undefined ? Number(body.basicPayPaise) : emp.basicPayPaise,
        dailyRatePaise,
        hourlyRatePaise,
        joiningDate: body.joiningDate !== undefined ? String(body.joiningDate) : emp.joiningDate,
        payrollConfigured: monthlyRatePaise > 0 || dailyRatePaise > 0 || hourlyRatePaise > 0,
      };
      db.employees[empIdx] = updated;
      saveDb(db);
      return updated as T;
    }

    if (sub === 'archive' && method === 'POST') {
      db.employees[empIdx] = { ...emp, isArchived: true, archivedAt: new Date().toISOString() };
      saveDb(db);
      return db.employees[empIdx] as T;
    }
    if (sub === 'restore' && method === 'POST') {
      db.employees[empIdx] = { ...emp, isArchived: false, archivedAt: null };
      saveDb(db);
      return db.employees[empIdx] as T;
    }

    if (sub === 'attendance' && method === 'GET') {
      const month = url.searchParams.get('month') || curMonth;
      const days = getMonthAttendance(db, empId, month);
      return {
        employeeId: empId,
        month,
        summary: {
          present: days.filter((d) => d.status === 'present' || d.status === 'half_day').length,
          fullPresent: days.filter((d) => d.status === 'present').length,
          absent: days.filter((d) => d.status === 'absent').length,
          halfDay: days.filter((d) => d.status === 'half_day').length,
          casualLeave: days.filter((d) => d.status === 'leave').length,
          casualLeaveBalance: emp.casualLeaveBalance,
          holiday: days.filter((d) => d.isHoliday || d.status === 'holiday').length,
          weekOff: days.filter((d) => d.isWeekOff || d.status === 'week_off').length,
          late: days.filter((d) => d.isLate).length,
          early: days.filter((d) => d.isEarly).length,
          totalWorkedMinutes: days.reduce((acc, d) => acc + d.workedMinutes, 0),
        },
        days,
      } as T;
    }

    if (sub === 'attendance/correct' && method === 'POST') {
      const date = String(body.date || '');
      const status = String(body.status || 'present') as AttendanceStatus;
      const reason = String(body.reason || '').trim();
      if (!date || !reason) throw new Error('Date and correction reason are required.');
      const prev = getDayRecord(db, empId, date);
      const next: AttendanceDayRecord = {
        ...prev,
        status,
        isPaidLeave: status === 'leave',
        isHoliday: status === 'holiday',
        isWeekOff: status === 'week_off',
        isNotMarkedOut: false,
        correctionHistory: [
          ...prev.correctionHistory,
          { at: new Date().toISOString(), by: 'GoVyapar', reason, previousStatus: prev.status, newStatus: status },
        ],
      };
      const i = db.attendanceDays.findIndex((d) => d.employeeId === empId && d.date === date);
      if (i >= 0) db.attendanceDays[i] = next;
      else db.attendanceDays.push(next);
      saveDb(db);
      return next as T;
    }

    if (sub === 'salary' && method === 'GET') {
      const month = url.searchParams.get('month') || curMonth;
      return computeSalaryBundle(db, empId, month) as T;
    }

    if (sub === 'heads' && method === 'POST') {
      const name = String(body.name || '').trim();
      if (!name) throw new Error('Payroll head name is required.');
      const head: PayrollHead = {
        id: uid('head'),
        orgId: db.org.id,
        employeeId: empId,
        type: body.type === 'deduction' ? 'deduction' : 'benefit',
        name,
        calcMode: body.calcMode === 'percentage' ? 'percentage' : 'fixed',
        amountPaise: Number(body.amountPaise || 0),
        percentage: Number(body.percentage || 0),
        percentageBasis: (body.percentageBasis as PayrollHead['percentageBasis']) || 'basic',
        basisMode: body.basisMode === 'on_attendance' ? 'on_attendance' : 'flat',
        applicableMonths: Array.isArray(body.applicableMonths) ? body.applicableMonths.map(String) : [curMonth],
        createdAt: new Date().toISOString(),
      };
      db.payrollHeads.push(head);
      saveDb(db);
      return head as T;
    }

    const headDel = sub.match(/^heads\/([^/]+)$/);
    if (headDel && method === 'DELETE') {
      db.payrollHeads = db.payrollHeads.filter((h) => !(h.employeeId === empId && h.id === headDel[1]));
      saveDb(db);
      return { ok: true } as T;
    }

    if (sub === 'incentives' && method === 'POST') {
      const amountPaise = Number(body.amountPaise || 0);
      if (amountPaise <= 0) throw new Error('Incentive amount must be positive.');
      const date = String(body.date || today);
      const entry: IncentiveEntry = {
        id: uid('inc'),
        orgId: db.org.id,
        employeeId: empId,
        date,
        periodMonth: date.slice(0, 7),
        amountPaise,
        remark: String(body.remark || ''),
        status: 'Approved',
        createdBy: 'local-workspace',
        createdAt: new Date().toISOString(),
      };
      db.incentives.push(entry);
      saveDb(db);
      return entry as T;
    }

    if (sub === 'payments' && method === 'POST') {
      const amountPaise = Number(body.amountPaise || 0);
      if (amountPaise <= 0) throw new Error('Payment amount must be positive.');
      const paymentDate = String(body.paymentDate || today);
      const entry: PaymentEntry = {
        id: uid('pay'),
        orgId: db.org.id,
        employeeId: empId,
        periodMonth: String(body.periodMonth || paymentDate.slice(0, 7)),
        paymentDate,
        amountPaise,
        status: (['Pending', 'Paid', 'Partially Paid'].includes(String(body.status)) ? body.status : 'Paid') as PaymentEntry['status'],
        remark: String(body.remark || ''),
        createdBy: 'local-workspace',
        createdAt: new Date().toISOString(),
      };
      db.payments.push(entry);
      saveDb(db);
      return entry as T;
    }

    if (sub === 'loans' && method === 'POST') {
      if (!db.org.loansEnabled) throw new Error('Loans module is disabled.');
      const requestedPaise = Number(body.requestedPaise || 0);
      const givenPaise = body.givenPaise !== undefined ? Number(body.givenPaise) : requestedPaise;
      const mode = body.mode === 'one_time' ? 'one_time' : 'emi';
      const monthlyEmiPaise = mode === 'one_time' ? givenPaise : Number(body.monthlyEmiPaise || 0);
      if (givenPaise <= 0 || monthlyEmiPaise <= 0) throw new Error('Loan amount and EMI must be positive.');
      const startMonth = String(body.startMonth || curMonth);
      const id = uid('loan');
      const installments: LoanInstallment[] = [];
      let rem = givenPaise;
      let m = startMonth;
      let guard = 0;
      while (rem > 0 && guard < 60) {
        const due = Math.min(monthlyEmiPaise, rem);
        installments.push({ id: uid('inst'), loanId: id, periodMonth: m, duePaise: due, deductedPaise: 0, status: 'scheduled', deductedAt: null });
        rem -= due;
        m = shiftMonth(m, 1);
        guard++;
      }
      const loan: LoanRecord = {
        id,
        orgId: db.org.id,
        employeeId: empId,
        title: String(body.title || 'Staff Loan'),
        mode,
        requestedPaise,
        givenPaise,
        monthlyEmiPaise,
        startMonth,
        endMonth: installments[installments.length - 1].periodMonth,
        details: String(body.details || ''),
        status: 'active',
        installments,
        createdAt: new Date().toISOString(),
      };
      db.loans.push(loan);
      saveDb(db);
      return loan as T;
    }

    if (sub === 'payslips/generate' && method === 'POST') {
      const month = String(body.month || curMonth);
      const bundle = computeSalaryBundle(db, empId, month);
      const existing = db.payslips.filter((s) => s.employeeId === empId && s.periodMonth === month).sort((a, b) => b.version - a.version)[0];
      const snap: PayslipSnapshot = existing && existing.status === 'Draft'
        ? { ...existing, asOfDate: bundle.calculation.asOfDate, snapshotJson: bundle.calculation }
        : {
            id: uid('slip'),
            orgId: db.org.id,
            employeeId: empId,
            periodMonth: month,
            version: existing ? existing.version + 1 : 1,
            status: 'Draft',
            asOfDate: bundle.calculation.asOfDate,
            snapshotJson: bundle.calculation,
            employeeName: emp.fullName,
            employeeCode: emp.code,
            designation: emp.designation,
            departmentName: db.departments.find((d) => d.id === emp.departmentId)?.name || '-',
            issuedAt: null,
            reopenReason: null,
            createdBy: 'local-workspace',
            createdAt: new Date().toISOString(),
          };
      const idx = db.payslips.findIndex((s) => s.id === snap.id);
      if (idx >= 0) db.payslips[idx] = snap;
      else db.payslips.push(snap);
      saveDb(db);
      return snap as T;
    }
  }

  if (pathname === '/api/payroll/list' && method === 'GET') {
    const month = url.searchParams.get('month') || curMonth;
    const categoryId = url.searchParams.get('categoryId') || '';
    const search = (url.searchParams.get('search') || '').trim().toLowerCase();
    const items = db.employees
      .filter((e) => !categoryId || e.categoryId === categoryId)
      .filter((e) => !search || e.fullName.toLowerCase().includes(search) || e.code.toLowerCase().includes(search))
      .map((e) => {
        const b = computeSalaryBundle(db, e.id, month);
        return { employee: b.employee, calculation: b.calculation };
      });
    return { month, count: items.length, rows: items } as T;
  }

  if (pathname === '/api/payroll/incentives' && method === 'GET') {
    const month = url.searchParams.get('month') || '';
    return db.incentives
      .filter((i) => !month || i.periodMonth === month)
      .map((i) => {
        const emp = db.employees.find((e) => e.id === i.employeeId);
        return { ...i, full_name: emp?.fullName || '-', code: emp?.code || '-', period_month: i.periodMonth, amount_paise: i.amountPaise };
      }) as T;
  }

  if (pathname === '/api/work' && method === 'GET') return db.tasks as T;
  if (pathname === '/api/work' && method === 'POST') {
    const title = String(body.title || '').trim();
    if (!title) throw new Error('Task title required.');
    const meetingUrl = body.meetingUrl ? String(body.meetingUrl).trim() : null;
    if (meetingUrl && !isValidMeetUrl(meetingUrl)) throw new Error('Meeting URL must be HTTPS on meet.google.com');
    const task: WorkTask = {
      id: uid('task'),
      orgId: db.org.id,
      title,
      description: String(body.description || ''),
      assigneeId: String(body.assigneeId || ''),
      assigneeName: 'Unassigned',
      dueDate: String(body.dueDate || today),
      status: 'Open',
      meetingUrl,
      comments: [],
      createdAt: new Date().toISOString(),
    };
    db.tasks.push(task);
    saveDb(db);
    return task as T;
  }
  const workPatch = pathname.match(/^\/api\/work\/([^/]+)$/);
  if (workPatch && method === 'PATCH') {
    const t = db.tasks.find((x) => x.id === workPatch[1]);
    if (t) { t.status = (body.status as WorkTask['status']) || 'Done'; saveDb(db); }
    return { ok: true } as T;
  }

  if (pathname === '/api/requests' && method === 'GET') return db.requests as T;
  if (pathname === '/api/requests' && method === 'POST') {
    const reqItem: AppRequest = {
      id: uid('req'),
      orgId: db.org.id,
      employeeId: String(body.employeeId || ''),
      employeeName: 'Workspace',
      type: (body.type as AppRequest['type']) || 'leave',
      date: String(body.date || today),
      title: String(body.title || 'Request'),
      reason: String(body.reason || ''),
      amountPaise: body.amountPaise ? Number(body.amountPaise) : undefined,
      status: 'Pending',
      reviewerId: null,
      reviewedAt: null,
      reviewNote: null,
      appliedOnce: false,
      createdAt: new Date().toISOString(),
    };
    db.requests.push(reqItem);
    saveDb(db);
    return reqItem as T;
  }
  const reqRev = pathname.match(/^\/api\/requests\/([^/]+)\/review$/);
  if (reqRev && method === 'POST') {
    const r = db.requests.find((x) => x.id === reqRev[1]);
    if (!r) throw new Error('Request not found.');
    r.status = body.decision === 'Approved' ? 'Approved' : 'Rejected';
    r.reviewNote = String(body.note || '');
    r.reviewedAt = new Date().toISOString();
    saveDb(db);
    return { ok: true } as T;
  }

  throw new Error(`Endpoint not available in standalone mode: ${pathname}`);
}

/**
 * Generates real PDF / CSV-Excel blobs directly inside the browser when running standalone on Vercel.
 */
export async function handleLocalBinary(rawPath: string, options: RequestInit = {}): Promise<{ blob: Blob; filename: string }> {
  const url = new URL(rawPath, 'https://local.govyapar');
  const pathname = url.pathname;
  const db = loadDb();

  // Monthly Attendance or Odometer PDF or Payslip PDF
  if (pathname.endsWith('.pdf') || pathname.endsWith('/pdf')) {
    const { PDFDocument, rgb, StandardFonts } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const page = doc.addPage([595.28, 841.89]);
    const pdfSafe = (s: string) => String(s ?? '').replace(/\u20B9/g, 'Rs. ').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
    const pdfINR = (p: number) => `Rs. ${(p / 100).toFixed(2)}`;

    page.drawRectangle({ x: 0, y: 765, width: 595.28, height: 77, color: rgb(0.063, 0.239, 0.408) });
    page.drawText('GoVyapar', { x: 36, y: 805, size: 18, font: bold, color: rgb(1, 1, 1) });

    let filename = 'GoVyapar-Document.pdf';
    let y = 735;

    const slipMatch = pathname.match(/^\/api\/payslips\/([^/]+)\/pdf$/);
    const attMatch = pathname.match(/^\/api\/employees\/([^/]+)\/reports\/monthly-attendance\.pdf$/);
    const odoMatch = pathname.match(/^\/api\/employees\/([^/]+)\/reports\/odometer\.pdf$/);

    if (slipMatch) {
      const snap = db.payslips.find((s) => s.id === slipMatch[1]);
      if (!snap) throw new Error('Payslip snapshot not found.');
      const c = snap.snapshotJson;
      filename = `GoVyapar-Payslip-${snap.employeeCode}-${snap.periodMonth}-v${snap.version}.pdf`;
      page.drawText(`PAYSLIP - ${formatMonthYear(snap.periodMonth)}`, { x: 36, y: 785, size: 11, font, color: rgb(0.85, 0.92, 1) });
      page.drawText(pdfSafe(`${snap.employeeName} (${snap.employeeCode}) - ${snap.designation}`), { x: 36, y, size: 11, font: bold });
      y -= 26;
      const lines: Array<[string, string]> = [
        ['Status / Version', `${snap.status} (v${snap.version})`],
        ['As of Date', formatDateShort(c.asOfDate)],
        ['Payable Units', `${c.payableUnits} / ${c.divisorDays}`],
        ['Earned Base', pdfINR(c.earnedBasePaise)],
        ['Total Benefits', pdfINR(c.totalBenefitsPaise)],
        ['Total Incentive', pdfINR(c.totalIncentivePaise)],
        ['Overtime Earnings', pdfINR(c.overtimeEarningsPaise)],
        ['Gross Earnings', pdfINR(c.grossEarningsPaise)],
        ['Total Deductions', pdfINR(c.totalDeductionsPaise + c.loanDeductionPaise)],
        ['Net Salary', pdfINR(c.netSalaryPaise)],
        ['Settled Payments', pdfINR(c.totalPaymentMadePaise)],
        ['Remaining Balance', pdfINR(c.remainingBalancePaise)],
      ];
      for (const [k, v] of lines) {
        page.drawText(k, { x: 36, y, size: 10, font, color: rgb(0.3, 0.35, 0.45) });
        page.drawText(v, { x: 400, y, size: 10, font: bold, color: rgb(0.09, 0.14, 0.23) });
        y -= 20;
      }
      y -= 10;
      page.drawText(`Amount in words: ${pdfSafe(amountInWordsINR(c.remainingBalancePaise))}`, { x: 36, y, size: 9.5, font: bold });
    } else if (attMatch) {
      const empId = decodeURIComponent(attMatch[1]);
      const month = url.searchParams.get('month') || todayIso().slice(0, 7);
      const emp = db.employees.find((e) => e.id === empId);
      const days = getMonthAttendance(db, empId, month);
      filename = `GoVyapar-Attendance-${emp?.code || empId}-${month}.pdf`;
      page.drawText(`MONTHLY ATTENDANCE - ${formatMonthYear(month)}`, { x: 36, y: 785, size: 11, font, color: rgb(0.85, 0.92, 1) });
      page.drawText(pdfSafe(`${emp?.fullName || empId} (${emp?.code || ''})`), { x: 36, y, size: 11, font: bold });
      y -= 24;
      for (const d of days) {
        if (y < 40) break;
        page.drawText(`${d.date}   ${d.status.toUpperCase()}   Worked: ${formatDurationHHMM(d.workedMinutes)}`, { x: 36, y, size: 9, font });
        y -= 16;
      }
    } else if (odoMatch) {
      const empId = decodeURIComponent(odoMatch[1]);
      const month = url.searchParams.get('month') || todayIso().slice(0, 7);
      filename = `GoVyapar-Odometer-${empId}-${month}.pdf`;
      page.drawText(`ODOMETER REPORT - ${formatMonthYear(month)}`, { x: 36, y: 785, size: 11, font, color: rgb(0.85, 0.92, 1) });
      page.drawText('No odometer trips recorded for this period.', { x: 36, y, size: 10, font });
    }

    const bytes = await doc.save();
    return { blob: new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' }), filename };
  }

  // Excel / CSV export fallback
  const body = options.body && typeof options.body === 'string' ? (JSON.parse(options.body) as Record<string, unknown>) : {};
  const mode = String(body.mode || 'report');
  if (mode === 'weekly' && body.startDate && body.endDate) {
    const span = inclusiveDayCount(String(body.startDate), String(body.endDate));
    if (span > 7) throw new Error(`Weekly export range cannot exceed 7 inclusive days (got ${span} days).`);
  }
  const rows = [['Name', 'Code', 'Designation', 'Pay Type', 'Gross (INR)', 'Net (INR)', 'Remaining (INR)']];
  const month = String(body.month || todayIso().slice(0, 7));
  for (const e of db.employees) {
    const b = computeSalaryBundle(db, e.id, month);
    rows.push([
      sanitizeSpreadsheetText(e.fullName),
      sanitizeSpreadsheetText(e.code),
      sanitizeSpreadsheetText(e.designation),
      e.payType,
      (b.calculation.grossEarningsPaise / 100).toFixed(2),
      (b.calculation.netSalaryPaise / 100).toFixed(2),
      (b.calculation.remainingBalancePaise / 100).toFixed(2),
    ]);
  }
  const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  return {
    blob: new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }),
    filename: `GoVyapar-Export-${month}.csv`,
  };
}
