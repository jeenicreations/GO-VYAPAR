import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DbContext } from './db.ts';
import { DEMO_ORG_ID, FIXED_DEMO_DATE, FIXED_DEMO_MONTH, FIXED_DEMO_NOW, hashPassword, seedDatabase } from './seed.ts';
import {
  calculateSalary,
  daysInMonth,
  format12Hour,
  formatDurationHHMM,
  inclusiveDayCount,
  isValidMeetUrl,
  maskPhone,
  shiftMonth,
  type AttendanceDayRecord,
  type AttendanceStatus,
  type AuthSession,
  type DashboardStats,
  type Employee,
  type ExpenseEntry,
  type IncentiveEntry,
  type LoanInstallment,
  type LoanRecord,
  type Organization,
  type PaymentEntry,
  type PayrollHead,
  type PayslipSnapshot,
  type PrimaryDayBucket,
  type PunchPair,
  type Role,
} from '../../../packages/shared/src/index.ts';
import {
  generateMonthlyAttendancePDF,
  generateOdometerPDF,
  generatePayslipPDF,
} from './pdf-generator.ts';
import {
  generateGenericReportXLSX,
  generatePayslipXLSX,
  type PayslipExportMode,
} from './xlsx-generator.ts';

import { MAIN_ORG_ID } from './empty-init.ts';

interface ServerOptions {
  ctx: DbContext;
  demoMode?: boolean;
  enableTestLogins?: boolean;
  noAuthMode?: boolean;
  staticDir?: string;
}

function nowIso(demoMode: boolean): string {
  return demoMode ? FIXED_DEMO_NOW : new Date().toISOString();
}

function todayDate(demoMode: boolean): string {
  return demoMode ? FIXED_DEMO_DATE : new Date().toISOString().slice(0, 10);
}

function json(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function binary(res: http.ServerResponse, status: number, data: Buffer | Uint8Array, contentType: string, filename: string): void {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Content-Disposition': `inline; filename="${filename.replace(/"/g, '')}"`,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Expose-Headers': 'Content-Disposition',
    'Cache-Control': 'no-store',
  });
  res.end(Buffer.from(data));
}

async function readBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 5 * 1024 * 1024) throw new Error('Payload too large');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function uid(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

export function createApiServer(options: ServerOptions): http.Server {
  const { ctx, demoMode = true, enableTestLogins = true, noAuthMode = false } = options;
  const { db, transaction } = ctx;

  function logAudit(orgId: string, actorId: string, actorName: string, action: string, entityType: string, entityId: string, details: string): void {
    db.prepare(`
      INSERT INTO audit_events (id, org_id, actor_id, actor_name, action, entity_type, entity_id, details, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(uid('aud'), orgId, actorId, actorName, action, entityType, entityId, details, nowIso(demoMode));
  }

  function getOrg(orgId: string): Organization | null {
    const r = db.prepare('SELECT * FROM organizations WHERE id = ?').get(orgId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      name: String(r.name),
      displayBrand: String(r.display_brand),
      address: String(r.address),
      timezone: String(r.timezone),
      currency: String(r.currency),
      payCycleDay: Number(r.pay_cycle_day),
      divisorPolicy: r.divisor_policy as Organization['divisorPolicy'],
      fixedDivisor: Number(r.fixed_divisor),
      locationRequired: Boolean(r.location_required),
      liveTrackingEnabled: Boolean(r.live_tracking_enabled),
      loansEnabled: Boolean(r.loans_enabled),
      meetingsEnabled: Boolean(r.meetings_enabled),
      graceLateMinutes: Number(r.grace_late_minutes),
      graceEarlyMinutes: Number(r.grace_early_minutes),
      autoAbsentAfterMinutes: Number(r.auto_absent_after_minutes),
      overtimeEligibleAfterMinutes: Number(r.overtime_eligible_after_minutes),
      demoMode: Boolean(r.demo_mode),
      createdAt: String(r.created_at),
    };
  }

  function mapEmployee(r: Record<string, unknown>): Employee {
    return {
      id: String(r.id),
      orgId: String(r.org_id),
      code: String(r.code),
      firstName: String(r.first_name),
      lastName: String(r.last_name),
      fullName: String(r.full_name),
      phone: String(r.phone),
      email: String(r.email),
      designation: String(r.designation),
      role: r.role as Role,
      departmentId: (r.department_id as string) || null,
      departmentName: (r.department_name as string) || undefined,
      categoryId: (r.category_id as string) || null,
      categoryName: (r.category_name as string) || undefined,
      managerId: (r.manager_id as string) || null,
      shiftId: (r.shift_id as string) || null,
      shiftName: (r.shift_name as string) || undefined,
      payType: r.pay_type as Employee['payType'],
      salaryTemplateId: (r.salary_template_id as string) || null,
      salaryTemplateName: (r.salary_template_name as string) || undefined,
      monthlyRatePaise: Number(r.monthly_rate_paise),
      basicPayPaise: Number(r.basic_pay_paise),
      dailyRatePaise: Number(r.daily_rate_paise),
      hourlyRatePaise: Number(r.hourly_rate_paise),
      overtimeHourlyRatePaise: Number(r.overtime_hourly_rate_paise),
      divisorPolicy: r.divisor_policy as Employee['divisorPolicy'],
      fixedDivisor: Number(r.fixed_divisor),
      currency: String(r.currency),
      joiningDate: String(r.joining_date),
      effectiveDate: String(r.effective_date),
      isArchived: Boolean(r.is_archived),
      archivedAt: (r.archived_at as string) || null,
      avatarColor: String(r.avatar_color),
      accessActive: Boolean(r.access_active),
      casualLeaveBalance: Number(r.casual_leave_balance),
      payrollConfigured: Boolean(r.payroll_configured),
      createdAt: String(r.created_at),
    };
  }

  function sanitizeEmployeeForViewer(emp: Employee, viewer: AuthSession, payrollGrant: boolean): Employee {
    if (viewer.role === 'admin' || viewer.employeeId === emp.id || (viewer.role === 'manager' && payrollGrant)) {
      return emp;
    }
    // Never expose coworkers' pay or private phone numbers to employees
    return {
      ...emp,
      phone: viewer.role === 'manager' ? emp.phone : maskPhone(emp.phone),
      email: viewer.role === 'manager' ? emp.email : '',
      monthlyRatePaise: 0,
      basicPayPaise: 0,
      dailyRatePaise: 0,
      hourlyRatePaise: 0,
      overtimeHourlyRatePaise: 0,
    };
  }

  function getEmployeeById(orgId: string, empId: string): Employee | null {
    const r = db.prepare(`
      SELECT e.*, d.name AS department_name, c.name AS category_name, s.name AS shift_name, st.name AS salary_template_name
      FROM employees e
      LEFT JOIN departments d ON d.id = e.department_id
      LEFT JOIN categories c ON c.id = e.category_id
      LEFT JOIN shifts s ON s.id = e.shift_id
      LEFT JOIN salary_templates st ON st.id = e.salary_template_id
      WHERE e.org_id = ? AND e.id = ?
    `).get(orgId, empId) as Record<string, unknown> | undefined;
    return r ? mapEmployee(r) : null;
  }

  function getDayRecordWithPunches(orgId: string, empId: string, date: string): AttendanceDayRecord {
    const r = db.prepare('SELECT * FROM attendance_days WHERE org_id = ? AND employee_id = ? AND date = ?').get(orgId, empId, date) as Record<string, unknown> | undefined;
    if (!r) {
      // Check holiday table
      const hol = db.prepare('SELECT * FROM holidays WHERE org_id = ? AND date = ?').get(orgId, date) as Record<string, unknown> | undefined;
      return {
        id: `att-${empId}-${date}`,
        orgId,
        employeeId: empId,
        date,
        status: hol ? 'holiday' : 'not_marked',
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
        isHoliday: Boolean(hol),
        isWeekOff: false,
        correctionHistory: [],
      };
    }

    const pRows = db.prepare('SELECT * FROM attendance_punches WHERE attendance_day_id = ? ORDER BY in_time ASC').all(String(r.id)) as Array<Record<string, unknown>>;
    const punches: PunchPair[] = pRows.map((p) => {
      const inTime = String(p.in_time);
      const outTime = p.out_time ? String(p.out_time) : null;
      return {
        id: String(p.id),
        inTime,
        outTime,
        inLabel: format12Hour(inTime),
        outLabel: outTime ? format12Hour(outTime) : null,
        inLocation: p.in_location ? String(p.in_location) : null,
        outLocation: p.out_location ? String(p.out_location) : null,
        durationMinutes: Number(p.duration_minutes),
        source: String(p.source) as PunchPair['source'],
        note: p.note ? String(p.note) : undefined,
      };
    });

    const firstIn = punches.length > 0 ? punches[0].inTime : null;
    const lastPunch = punches.length > 0 ? punches[punches.length - 1] : null;
    const lastOut = lastPunch?.outTime ?? null;

    return {
      id: String(r.id),
      orgId: String(r.org_id),
      employeeId: String(r.employee_id),
      date: String(r.date),
      status: r.status as AttendanceStatus,
      shiftId: (r.shift_id as string) || null,
      punches,
      firstIn,
      lastOut,
      workedMinutes: Number(r.worked_minutes),
      breakMinutes: Number(r.break_minutes),
      lateMinutes: Number(r.late_minutes),
      earlyMinutes: Number(r.early_minutes),
      overtimeMinutes: Number(r.overtime_minutes),
      isLate: Boolean(r.is_late),
      isEarly: Boolean(r.is_early),
      isNotMarkedOut: Boolean(r.is_not_marked_out),
      isPaidLeave: Boolean(r.is_paid_leave),
      isHoliday: Boolean(r.is_holiday),
      isWeekOff: Boolean(r.is_week_off),
      correctionHistory: JSON.parse(String(r.correction_history_json || '[]')),
    };
  }

  function getMonthAttendance(orgId: string, empId: string, periodMonth: string): AttendanceDayRecord[] {
    const numDays = daysInMonth(periodMonth);
    const out: AttendanceDayRecord[] = [];
    for (let d = 1; d <= numDays; d++) {
      const date = `${periodMonth}-${String(d).padStart(2, '0')}`;
      out.push(getDayRecordWithPunches(orgId, empId, date));
    }
    return out;
  }

  function getEmployeeSalaryData(orgId: string, empId: string, periodMonth: string, asOfDate: string) {
    const emp = getEmployeeById(orgId, empId);
    if (!emp) return null;
    const attendance = getMonthAttendance(orgId, empId, periodMonth);
    const heads = (db.prepare('SELECT * FROM payroll_heads WHERE org_id = ? AND employee_id = ? ORDER BY created_at ASC').all(orgId, empId) as Array<Record<string, unknown>>).map((r): PayrollHead => ({
      id: String(r.id),
      orgId: String(r.org_id),
      employeeId: String(r.employee_id),
      type: r.type as PayrollHead['type'],
      name: String(r.name),
      calcMode: r.calc_mode as PayrollHead['calcMode'],
      amountPaise: Number(r.amount_paise),
      percentage: Number(r.percentage),
      percentageBasis: r.percentage_basis as PayrollHead['percentageBasis'],
      basisMode: r.basis_mode as PayrollHead['basisMode'],
      applicableMonths: JSON.parse(String(r.applicable_months_json || '[]')),
      createdAt: String(r.created_at),
    }));

    const incentives = (db.prepare('SELECT * FROM incentives WHERE org_id = ? AND employee_id = ? ORDER BY date DESC').all(orgId, empId) as Array<Record<string, unknown>>).map((r): IncentiveEntry => ({
      id: String(r.id),
      orgId: String(r.org_id),
      employeeId: String(r.employee_id),
      date: String(r.date),
      periodMonth: String(r.period_month),
      amountPaise: Number(r.amount_paise),
      remark: String(r.remark),
      status: r.status as IncentiveEntry['status'],
      createdBy: String(r.created_by),
      createdAt: String(r.created_at),
    }));

    const payments = (db.prepare('SELECT * FROM salary_payments WHERE org_id = ? AND employee_id = ? ORDER BY payment_date DESC').all(orgId, empId) as Array<Record<string, unknown>>).map((r): PaymentEntry => ({
      id: String(r.id),
      orgId: String(r.org_id),
      employeeId: String(r.employee_id),
      periodMonth: String(r.period_month),
      paymentDate: String(r.payment_date),
      amountPaise: Number(r.amount_paise),
      status: r.status as PaymentEntry['status'],
      remark: String(r.remark),
      createdBy: String(r.created_by),
      createdAt: String(r.created_at),
    }));

    const loanRows = db.prepare('SELECT * FROM loans WHERE org_id = ? AND employee_id = ? ORDER BY created_at DESC').all(orgId, empId) as Array<Record<string, unknown>>;
    const loans: LoanRecord[] = loanRows.map((l) => {
      const insts = (db.prepare('SELECT * FROM loan_installments WHERE loan_id = ? ORDER BY period_month ASC').all(String(l.id)) as Array<Record<string, unknown>>).map((ir): LoanInstallment => ({
        id: String(ir.id),
        loanId: String(ir.loan_id),
        periodMonth: String(ir.period_month),
        duePaise: Number(ir.due_paise),
        deductedPaise: Number(ir.deducted_paise),
        status: ir.status as LoanInstallment['status'],
        deductedAt: ir.deducted_at ? String(ir.deducted_at) : null,
      }));
      return {
        id: String(l.id),
        orgId: String(l.org_id),
        employeeId: String(l.employee_id),
        title: String(l.title),
        mode: l.mode as LoanRecord['mode'],
        requestedPaise: Number(l.requested_paise),
        givenPaise: Number(l.given_paise),
        monthlyEmiPaise: Number(l.monthly_emi_paise),
        startMonth: String(l.start_month),
        endMonth: String(l.end_month),
        details: String(l.details),
        status: l.status as LoanRecord['status'],
        installments: insts,
        createdAt: String(l.created_at),
      };
    });

    const expenses = (db.prepare('SELECT * FROM expenses WHERE org_id = ? AND employee_id = ? ORDER BY date DESC').all(orgId, empId) as Array<Record<string, unknown>>).map((r): ExpenseEntry => ({
      id: String(r.id),
      orgId: String(r.org_id),
      employeeId: String(r.employee_id),
      date: String(r.date),
      periodMonth: String(r.period_month),
      title: String(r.title),
      amountPaise: Number(r.amount_paise),
      receiptNote: String(r.receipt_note),
      status: r.status as ExpenseEntry['status'],
      includeInPayroll: Boolean(r.include_in_payroll),
      reimbursed: Boolean(r.reimbursed),
      reimbursedAt: r.reimbursed_at ? String(r.reimbursed_at) : null,
      createdAt: String(r.created_at),
    }));

    const calculation = calculateSalary({
      employee: emp,
      periodMonth,
      asOfDate,
      attendance,
      heads,
      incentives,
      payments,
      loans,
      expenses,
    });

    return { employee: emp, calculation, heads, incentives, payments, loans, expenses };
  }

  function authenticate(req: http.IncomingMessage, url: URL): (AuthSession & { payrollGrant: boolean; exportGrant: boolean }) | null {
    if (noAuthMode) {
      const org = getOrg(MAIN_ORG_ID);
      const orgId = org ? org.id : (db.prepare('SELECT id FROM organizations LIMIT 1').get() as { id?: string } | undefined)?.id || MAIN_ORG_ID;
      return {
        token: 'local-no-auth',
        userId: 'local-workspace',
        orgId,
        employeeId: '',
        role: 'admin',
        fullName: 'GoVyapar',
        email: '',
        phone: '',
        designation: '',
        expiresAt: '2099-12-31T23:59:59.000Z',
        payrollGrant: true,
        exportGrant: true,
      };
    }

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : url.searchParams.get('token') || '';
    if (!token) return null;

    const r = db.prepare(`
      SELECT s.token, s.user_id, s.org_id, s.employee_id, s.role, s.expires_at, s.revoked_at,
             u.email, u.phone, u.payroll_grant, u.export_grant, u.revoked_at AS user_revoked_at,
             e.full_name, e.designation
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      LEFT JOIN employees e ON e.id = s.employee_id
      WHERE s.token = ?
    `).get(token) as Record<string, unknown> | undefined;

    if (!r) return null;
    if (r.revoked_at || r.user_revoked_at) return null;
    if (String(r.expires_at) < new Date().toISOString()) return null;

    return {
      token: String(r.token),
      userId: String(r.user_id),
      orgId: String(r.org_id),
      employeeId: String(r.employee_id),
      role: r.role as Role,
      fullName: String(r.full_name || r.email),
      email: String(r.email),
      phone: String(r.phone),
      designation: String(r.designation || r.role),
      expiresAt: String(r.expires_at),
      payrollGrant: Boolean(r.payroll_grant),
      exportGrant: Boolean(r.export_grant),
    };
  }

  function primaryBucketFor(rec: AttendanceDayRecord): PrimaryDayBucket {
    if (rec.status === 'present' || rec.status === 'half_day') return 'present';
    if (rec.status === 'absent') return 'absence';
    if (rec.status === 'leave') return 'leave';
    return 'not_marked';
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type,Authorization',
        });
        res.end();
        return;
      }

      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = url.pathname;

      // Health check
      if (pathname === '/api/health' && req.method === 'GET') {
        json(res, 200, { ok: true, brand: 'GoVyapar', demoMode, noAuth: noAuthMode, date: todayDate(demoMode) });
        return;
      }

      // Login
      if (pathname === '/api/auth/login' && req.method === 'POST') {
        const body = await readBody(req);
        let userRow: Record<string, unknown> | undefined;

        if (body.demoRole && enableTestLogins && demoMode) {
          const r = String(body.demoRole);
          userRow = db.prepare('SELECT * FROM users WHERE org_id = ? AND role = ? AND revoked_at IS NULL LIMIT 1').get(DEMO_ORG_ID, r) as Record<string, unknown> | undefined;
        } else {
          const identifier = String(body.identifier || body.email || body.phone || '').trim();
          const password = String(body.password || '');
          const hash = hashPassword(password);
          userRow = db.prepare(`
            SELECT * FROM users
            WHERE (LOWER(email) = LOWER(?) OR phone = ?) AND password_hash = ? AND revoked_at IS NULL
            LIMIT 1
          `).get(identifier, identifier, hash) as Record<string, unknown> | undefined;
        }

        if (!userRow) {
          json(res, 401, { error: 'Invalid credentials or account revoked.' });
          return;
        }

        const token = crypto.randomBytes(24).toString('hex');
        const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
        db.prepare(`
          INSERT INTO sessions (token, user_id, org_id, employee_id, role, expires_at, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(token, String(userRow.id), String(userRow.org_id), String(userRow.employee_id), String(userRow.role), expiresAt, nowIso(demoMode));

        const emp = getEmployeeById(String(userRow.org_id), String(userRow.employee_id));
        logAudit(String(userRow.org_id), String(userRow.id), emp?.fullName || String(userRow.email), 'auth.login', 'session', token.slice(0, 8), `Role: ${userRow.role}`);

        json(res, 200, {
          token,
          userId: String(userRow.id),
          orgId: String(userRow.org_id),
          employeeId: String(userRow.employee_id),
          role: String(userRow.role),
          fullName: emp?.fullName || String(userRow.email),
          email: String(userRow.email),
          phone: String(userRow.phone),
          designation: emp?.designation || String(userRow.role),
          expiresAt,
          payrollGrant: Boolean(userRow.payroll_grant),
          exportGrant: Boolean(userRow.export_grant),
        });
        return;
      }

      // Demo reset endpoint (only in demoMode)
      if (pathname === '/api/demo/reset' && req.method === 'POST') {
        if (!demoMode) {
          json(res, 403, { error: 'Demo reset is disabled in production.' });
          return;
        }
        seedDatabase(ctx, true);
        json(res, 200, { ok: true, date: FIXED_DEMO_DATE });
        return;
      }

      // Serve static SPA if not /api/*
      if (!pathname.startsWith('/api/')) {
        if (options.staticDir && fs.existsSync(options.staticDir)) {
          const clean = pathname === '/' ? '/index.html' : pathname;
          const filePath = path.join(options.staticDir, clean);
          const resolved = fs.existsSync(filePath) && fs.statSync(filePath).isFile()
            ? filePath
            : path.join(options.staticDir, 'index.html');
          if (fs.existsSync(resolved)) {
            const ext = path.extname(resolved);
            const types: Record<string, string> = {
              '.html': 'text/html; charset=utf-8',
              '.js': 'application/javascript; charset=utf-8',
              '.css': 'text/css; charset=utf-8',
              '.svg': 'image/svg+xml',
              '.png': 'image/png',
              '.json': 'application/json',
            };
            res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
            fs.createReadStream(resolved).pipe(res);
            return;
          }
        }
        json(res, 404, { error: 'Not found' });
        return;
      }

      // Require auth for all remaining /api/* routes
      const session = authenticate(req, url);
      if (!session) {
        json(res, 401, { error: 'Authentication required.' });
        return;
      }

      const orgId = session.orgId;
      const canViewPayroll = (targetEmpId: string) =>
        session.role === 'admin' || session.employeeId === targetEmpId || (session.role === 'manager' && session.payrollGrant);
      const canEditHR = () => session.role === 'admin' || session.role === 'manager';

      // Logout
      if (pathname === '/api/auth/logout' && req.method === 'POST') {
        db.prepare('UPDATE sessions SET revoked_at = ? WHERE token = ?').run(new Date().toISOString(), session.token);
        json(res, 200, { ok: true });
        return;
      }

      // Session info
      if (pathname === '/api/auth/me' && req.method === 'GET') {
        json(res, 200, { ...session, noAuth: noAuthMode, defaultDate: todayDate(demoMode), defaultMonth: demoMode ? FIXED_DEMO_MONTH : todayDate(demoMode).slice(0, 7) });
        return;
      }

      // Org GET / PATCH
      if (pathname === '/api/org' && req.method === 'GET') {
        json(res, 200, getOrg(orgId));
        return;
      }
      if (pathname === '/api/org' && req.method === 'PATCH') {
        if (session.role !== 'admin') {
          json(res, 403, { error: 'Admin permission required.' });
          return;
        }
        const b = await readBody(req);
        const cur = getOrg(orgId)!;
        db.prepare(`
          UPDATE organizations SET
            name = ?, address = ?, timezone = ?, divisor_policy = ?, fixed_divisor = ?,
            location_required = ?, live_tracking_enabled = ?, loans_enabled = ?, meetings_enabled = ?,
            grace_late_minutes = ?, grace_early_minutes = ?
          WHERE id = ?
        `).run(
          b.name !== undefined ? String(b.name) : cur.name,
          b.address !== undefined ? String(b.address) : cur.address,
          b.timezone !== undefined ? String(b.timezone) : cur.timezone,
          b.divisorPolicy !== undefined ? String(b.divisorPolicy) : cur.divisorPolicy,
          b.fixedDivisor !== undefined ? Number(b.fixedDivisor) : cur.fixedDivisor,
          b.locationRequired !== undefined ? (b.locationRequired ? 1 : 0) : cur.locationRequired ? 1 : 0,
          b.liveTrackingEnabled !== undefined ? (b.liveTrackingEnabled ? 1 : 0) : cur.liveTrackingEnabled ? 1 : 0,
          b.loansEnabled !== undefined ? (b.loansEnabled ? 1 : 0) : cur.loansEnabled ? 1 : 0,
          b.meetingsEnabled !== undefined ? (b.meetingsEnabled ? 1 : 0) : cur.meetingsEnabled ? 1 : 0,
          b.graceLateMinutes !== undefined ? Number(b.graceLateMinutes) : cur.graceLateMinutes,
          b.graceEarlyMinutes !== undefined ? Number(b.graceEarlyMinutes) : cur.graceEarlyMinutes,
          orgId
        );
        logAudit(orgId, session.userId, session.fullName, 'org.updated', 'organization', orgId, 'Updated org settings');
        json(res, 200, getOrg(orgId));
        return;
      }

      // Metadata bundle
      if (pathname === '/api/meta' && req.method === 'GET') {
        const categories = db.prepare('SELECT * FROM categories WHERE org_id = ? ORDER BY sort_order ASC, name ASC').all(orgId);
        const departments = db.prepare('SELECT * FROM departments WHERE org_id = ? ORDER BY name ASC').all(orgId);
        const shifts = db.prepare('SELECT * FROM shifts WHERE org_id = ? ORDER BY name ASC').all(orgId);
        const holidays = db.prepare('SELECT * FROM holidays WHERE org_id = ? ORDER BY date ASC').all(orgId);
        const templates = db.prepare('SELECT * FROM salary_templates WHERE org_id = ? ORDER BY name ASC').all(orgId);
        json(res, 200, {
          org: getOrg(orgId),
          fixedDate: todayDate(demoMode),
          fixedMonth: demoMode ? FIXED_DEMO_MONTH : todayDate(demoMode).slice(0, 7),
          categories: (categories as Array<Record<string, unknown>>).map((c) => ({
            id: String(c.id), orgId: String(c.org_id), name: String(c.name), color: String(c.color), sortOrder: Number(c.sort_order),
          })),
          departments: (departments as Array<Record<string, unknown>>).map((d) => ({
            id: String(d.id), orgId: String(d.org_id), name: String(d.name),
          })),
          shifts: (shifts as Array<Record<string, unknown>>).map((s) => ({
            id: String(s.id), orgId: String(s.org_id), name: String(s.name), startTime: String(s.start_time),
            endTime: String(s.end_time), isOvernight: Boolean(s.is_overnight),
            graceLateMinutes: Number(s.grace_late_minutes), graceEarlyMinutes: Number(s.grace_early_minutes),
            halfDayMinutes: Number(s.half_day_minutes), fullDayMinutes: Number(s.full_day_minutes),
          })),
          holidays: (holidays as Array<Record<string, unknown>>).map((h) => ({
            id: String(h.id), orgId: String(h.org_id), date: String(h.date), name: String(h.name), isPaid: Boolean(h.is_paid),
          })),
          salaryTemplates: (templates as Array<Record<string, unknown>>).map((t) => ({
            id: String(t.id), orgId: String(t.org_id), name: String(t.name), payType: String(t.pay_type),
            monthlyCtcPaise: Number(t.monthly_ctc_paise), basicPayPaise: Number(t.basic_pay_paise),
            dailyRatePaise: Number(t.daily_rate_paise), hourlyRatePaise: Number(t.hourly_rate_paise),
            overtimeHourlyRatePaise: Number(t.overtime_hourly_rate_paise), divisorPolicy: String(t.divisor_policy),
            fixedDivisor: Number(t.fixed_divisor), effectiveFrom: String(t.effective_from),
          })),
        });
        return;
      }

      // Categories CRUD
      if (pathname === '/api/categories' && req.method === 'POST') {
        if (session.role !== 'admin') { json(res, 403, { error: 'Admin only' }); return; }
        const b = await readBody(req);
        const name = String(b.name || '').trim();
        if (!name) { json(res, 400, { error: 'Category name required' }); return; }
        const id = uid('cat');
        db.prepare('INSERT INTO categories (id, org_id, name, color, sort_order) VALUES (?, ?, ?, ?, ?)').run(
          id, orgId, name, String(b.color || '#2563EB'), Number(b.sortOrder || 99)
        );
        json(res, 201, { id, orgId, name, color: String(b.color || '#2563EB') });
        return;
      }

      // Dashboard Statistics
      if (pathname === '/api/dashboard/stats' && req.method === 'GET') {
        const date = url.searchParams.get('date') || todayDate(demoMode);
        const categoryId = url.searchParams.get('categoryId') || '';

        const allEmps = (db.prepare(`
          SELECT * FROM employees WHERE org_id = ? ${categoryId ? 'AND category_id = ?' : ''}
        `).all(...(categoryId ? [orgId, categoryId] : [orgId])) as Array<Record<string, unknown>>).map(mapEmployee);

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
          const rec = getDayRecordWithPunches(orgId, emp.id, date);
          const bucket = primaryBucketFor(rec);
          if (bucket === 'present') stats.present++;
          else if (bucket === 'absence') stats.absence++;
          else if (bucket === 'leave') stats.leave++;
          else stats.notMarked++;

          if (rec.isLate) stats.late++;
          if (rec.isEarly) stats.early++;
          if (rec.isNotMarkedOut) stats.notMarkedOut++;
        }

        json(res, 200, stats);
        return;
      }

      // List Employees with optional bucket/category/search filtering
      if (pathname === '/api/employees' && req.method === 'GET') {
        const date = url.searchParams.get('date') || todayDate(demoMode);
        const bucket = url.searchParams.get('bucket') || '';
        const categoryId = url.searchParams.get('categoryId') || '';
        const search = (url.searchParams.get('search') || '').trim().toLowerCase();
        const includeArchived = url.searchParams.get('includeArchived') === 'true' || bucket === 'archived';

        let rows = db.prepare(`
          SELECT e.*, d.name AS department_name, c.name AS category_name, s.name AS shift_name, st.name AS salary_template_name
          FROM employees e
          LEFT JOIN departments d ON d.id = e.department_id
          LEFT JOIN categories c ON c.id = e.category_id
          LEFT JOIN shifts s ON s.id = e.shift_id
          LEFT JOIN salary_templates st ON st.id = e.salary_template_id
          WHERE e.org_id = ?
          ORDER BY e.is_archived ASC, e.full_name ASC
        `).all(orgId) as Array<Record<string, unknown>>;

        let emps = rows.map(mapEmployee);

        // Employee role can only ever see self!
        if (session.role === 'employee') {
          emps = emps.filter((e) => e.id === session.employeeId);
        }

        if (categoryId) emps = emps.filter((e) => e.categoryId === categoryId);
        if (search) {
          emps = emps.filter(
            (e) =>
              e.fullName.toLowerCase().includes(search) ||
              e.code.toLowerCase().includes(search) ||
              (session.role !== 'employee' && e.phone.toLowerCase().includes(search))
          );
        }

        const result = [];
        for (const emp of emps) {
          if (bucket === 'archived') {
            if (!emp.isArchived) continue;
          } else if (!includeArchived && emp.isArchived) {
            continue;
          }

          const rec = getDayRecordWithPunches(orgId, emp.id, date);
          const pBucket = primaryBucketFor(rec);

          if (bucket === 'not_marked' && (emp.isArchived || pBucket !== 'not_marked')) continue;
          if (bucket === 'present' && (emp.isArchived || pBucket !== 'present')) continue;
          if (bucket === 'absence' && (emp.isArchived || pBucket !== 'absence')) continue;
          if (bucket === 'leave' && (emp.isArchived || pBucket !== 'leave')) continue;
          if (bucket === 'late' && (emp.isArchived || !rec.isLate)) continue;
          if (bucket === 'early' && (emp.isArchived || !rec.isEarly)) continue;
          if (bucket === 'not_marked_out' && (emp.isArchived || !rec.isNotMarkedOut)) continue;
          if (bucket === 'admin' && (emp.isArchived || emp.role !== 'admin')) continue;
          if (bucket === 'manager' && (emp.isArchived || emp.role !== 'manager')) continue;
          if (bucket === 'employee' && (emp.isArchived || emp.role !== 'employee')) continue;

          result.push({
            employee: sanitizeEmployeeForViewer(emp, session, session.payrollGrant),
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
          });
        }

        json(res, 200, { date, count: result.length, rows: result });
        return;
      }

      // Create Employee (only name + valid unique company phone required!)
      if (pathname === '/api/employees' && req.method === 'POST') {
        if (!canEditHR()) { json(res, 403, { error: 'Permission denied.' }); return; }
        const b = await readBody(req);
        const firstName = String(b.firstName || b.name || '').trim();
        const lastName = String(b.lastName || '').trim();
        const phone = String(b.phone || '').trim();
        if (!firstName || !phone || phone.replace(/\D/g, '').length < 7) {
          json(res, 400, { error: 'Name and valid unique company phone are required.' });
          return;
        }
        const dup = db.prepare('SELECT id FROM employees WHERE org_id = ? AND phone = ?').get(orgId, phone);
        if (dup) { json(res, 409, { error: 'Phone number already exists in this company.' }); return; }

        const id = uid('emp');
        const cnt = Number((db.prepare('SELECT COUNT(*) AS c FROM employees WHERE org_id = ?').get(orgId) as Record<string, unknown>).c);
        const code = String(b.code || `GV-${String(cnt + 1).padStart(4, '0')}`);
        const fullName = `${firstName} ${lastName}`.trim();
        const payType = (b.payType as string) || 'monthly';
        const monthlyPaise = b.monthlyRatePaise !== undefined ? Number(b.monthlyRatePaise) : 0;
        const dailyPaise = b.dailyRatePaise !== undefined ? Number(b.dailyRatePaise) : 0;
        const hourlyPaise = b.hourlyRatePaise !== undefined ? Number(b.hourlyRatePaise) : 0;
        const payrollConfigured = monthlyPaise > 0 || dailyPaise > 0 || hourlyPaise > 0 ? 1 : 0;

        db.prepare(`
          INSERT INTO employees (
            id, org_id, code, first_name, last_name, full_name, phone, email,
            designation, role, department_id, category_id, manager_id, shift_id,
            pay_type, salary_template_id, monthly_rate_paise, basic_pay_paise,
            daily_rate_paise, hourly_rate_paise, overtime_hourly_rate_paise,
            divisor_policy, fixed_divisor, currency, joining_date, effective_date,
            is_archived, avatar_color, access_active, casual_leave_balance,
            payroll_configured, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 12, ?, ?)
        `).run(
          id, orgId, code, firstName, lastName, fullName, phone, String(b.email || ''),
          String(b.designation || 'Staff'), String(b.role || 'employee'),
          b.departmentId ? String(b.departmentId) : null, b.categoryId ? String(b.categoryId) : null, b.managerId ? String(b.managerId) : null, b.shiftId ? String(b.shiftId) : null,
          payType, b.salaryTemplateId ? String(b.salaryTemplateId) : null, monthlyPaise,
          b.basicPayPaise !== undefined ? Number(b.basicPayPaise) : monthlyPaise,
          dailyPaise, hourlyPaise, b.overtimeHourlyRatePaise !== undefined ? Number(b.overtimeHourlyRatePaise) : 0,
          String(b.divisorPolicy || 'fixed_30'), Number(b.fixedDivisor || 30), String(b.currency || 'INR'),
          String(b.joiningDate || todayDate(demoMode)), String(b.effectiveDate || todayDate(demoMode)),
          String(b.avatarColor || '#2563EB'), payrollConfigured, nowIso(demoMode)
        );

        logAudit(orgId, session.userId, session.fullName, 'employee.created', 'employee', id, `${fullName} (${code})`);
        json(res, 201, getEmployeeById(orgId, id));
        return;
      }

      // Single employee routes
      const empMatch = pathname.match(/^\/api\/employees\/([^/]+)(?:\/(.*))?$/);
      if (empMatch) {
        const empId = decodeURIComponent(empMatch[1]);
        const sub = empMatch[2] || '';
        const emp = getEmployeeById(orgId, empId);
        if (!emp) { json(res, 404, { error: 'Employee not found.' }); return; }

        // Employee can only access self
        if (session.role === 'employee' && session.employeeId !== empId) {
          json(res, 403, { error: 'Access denied to another employee record.' });
          return;
        }

        if (sub === '' && req.method === 'GET') {
          json(res, 200, sanitizeEmployeeForViewer(emp, session, session.payrollGrant));
          return;
        }

        if (sub === '' && req.method === 'PATCH') {
          if (!canEditHR()) { json(res, 403, { error: 'Permission denied.' }); return; }
          const b = await readBody(req);
          const firstName = b.firstName !== undefined ? String(b.firstName).trim() : emp.firstName;
          const lastName = b.lastName !== undefined ? String(b.lastName).trim() : emp.lastName;
          const fullName = `${firstName} ${lastName}`.trim();
          const phone = b.phone !== undefined ? String(b.phone).trim() : emp.phone;
          const monthlyPaise = b.monthlyRatePaise !== undefined ? Number(b.monthlyRatePaise) : emp.monthlyRatePaise;
          const basicPaise = b.basicPayPaise !== undefined ? Number(b.basicPayPaise) : emp.basicPayPaise;
          const dailyPaise = b.dailyRatePaise !== undefined ? Number(b.dailyRatePaise) : emp.dailyRatePaise;
          const hourlyPaise = b.hourlyRatePaise !== undefined ? Number(b.hourlyRatePaise) : emp.hourlyRatePaise;
          const payrollConfigured = monthlyPaise > 0 || dailyPaise > 0 || hourlyPaise > 0 ? 1 : 0;

          db.prepare(`
            UPDATE employees SET
              first_name = ?, last_name = ?, full_name = ?, phone = ?, email = ?,
              designation = ?, role = ?, department_id = ?, category_id = ?, shift_id = ?,
              pay_type = ?, monthly_rate_paise = ?, basic_pay_paise = ?, daily_rate_paise = ?,
              hourly_rate_paise = ?, overtime_hourly_rate_paise = ?, divisor_policy = ?,
              fixed_divisor = ?, joining_date = ?, payroll_configured = ?
            WHERE org_id = ? AND id = ?
          `).run(
            firstName, lastName, fullName, phone,
            b.email !== undefined ? String(b.email) : emp.email,
            b.designation !== undefined ? String(b.designation) : emp.designation,
            b.role !== undefined ? String(b.role) : emp.role,
            b.departmentId !== undefined ? (b.departmentId ? String(b.departmentId) : null) : emp.departmentId,
            b.categoryId !== undefined ? (b.categoryId ? String(b.categoryId) : null) : emp.categoryId,
            b.shiftId !== undefined ? (b.shiftId ? String(b.shiftId) : null) : emp.shiftId,
            b.payType !== undefined ? String(b.payType) : emp.payType,
            monthlyPaise, basicPaise, dailyPaise, hourlyPaise,
            b.overtimeHourlyRatePaise !== undefined ? Number(b.overtimeHourlyRatePaise) : emp.overtimeHourlyRatePaise,
            b.divisorPolicy !== undefined ? String(b.divisorPolicy) : emp.divisorPolicy,
            b.fixedDivisor !== undefined ? Number(b.fixedDivisor) : emp.fixedDivisor,
            b.joiningDate !== undefined ? String(b.joiningDate) : emp.joiningDate,
            payrollConfigured, orgId, empId
          );
          logAudit(orgId, session.userId, session.fullName, 'employee.updated', 'employee', empId, fullName);
          json(res, 200, getEmployeeById(orgId, empId));
          return;
        }

        if (sub === 'archive' && req.method === 'POST') {
          if (session.role !== 'admin') { json(res, 403, { error: 'Admin only.' }); return; }
          db.prepare('UPDATE employees SET is_archived = 1, archived_at = ? WHERE org_id = ? AND id = ?').run(nowIso(demoMode), orgId, empId);
          logAudit(orgId, session.userId, session.fullName, 'employee.archived', 'employee', empId, emp.fullName);
          json(res, 200, getEmployeeById(orgId, empId));
          return;
        }

        if (sub === 'restore' && req.method === 'POST') {
          if (session.role !== 'admin') { json(res, 403, { error: 'Admin only.' }); return; }
          db.prepare('UPDATE employees SET is_archived = 0, archived_at = NULL WHERE org_id = ? AND id = ?').run(orgId, empId);
          logAudit(orgId, session.userId, session.fullName, 'employee.restored', 'employee', empId, emp.fullName);
          json(res, 200, getEmployeeById(orgId, empId));
          return;
        }

        if (sub === 'attendance' && req.method === 'GET') {
          const month = url.searchParams.get('month') || (demoMode ? FIXED_DEMO_MONTH : todayDate(demoMode).slice(0, 7));
          const days = getMonthAttendance(orgId, empId, month);
          const summary = {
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
          };
          json(res, 200, { employeeId: empId, month, summary, days });
          return;
        }

        if (sub === 'attendance/correct' && req.method === 'POST') {
          if (!canEditHR()) { json(res, 403, { error: 'Manager/Admin permission required.' }); return; }
          const b = await readBody(req);
          const date = String(b.date || '');
          const newStatus = String(b.status || '') as AttendanceStatus;
          const reason = String(b.reason || '').trim();
          if (!date || !reason) { json(res, 400, { error: 'Date and correction reason are required.' }); return; }

          const prev = getDayRecordWithPunches(orgId, empId, date);
          const hist = [
            ...prev.correctionHistory,
            { at: nowIso(demoMode), by: session.fullName, reason, previousStatus: prev.status, newStatus },
          ];
          db.prepare(`
            INSERT INTO attendance_days (id, org_id, employee_id, date, status, shift_id, worked_minutes, is_paid_leave, is_holiday, is_week_off, correction_history_json)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(org_id, employee_id, date) DO UPDATE SET
              status = excluded.status,
              is_paid_leave = excluded.is_paid_leave,
              is_holiday = excluded.is_holiday,
              is_week_off = excluded.is_week_off,
              is_not_marked_out = 0,
              correction_history_json = excluded.correction_history_json
          `).run(
            `att-${empId}-${date}`, orgId, empId, date, newStatus, emp.shiftId,
            b.workedMinutes !== undefined ? Number(b.workedMinutes) : prev.workedMinutes,
            newStatus === 'leave' && b.isPaidLeave !== false ? 1 : 0,
            newStatus === 'holiday' ? 1 : 0,
            newStatus === 'week_off' ? 1 : 0,
            JSON.stringify(hist)
          );
          logAudit(orgId, session.userId, session.fullName, 'attendance.corrected', 'attendance_day', `${empId}:${date}`, `${prev.status} -> ${newStatus} (${reason})`);
          json(res, 200, getDayRecordWithPunches(orgId, empId, date));
          return;
        }

        if (sub === 'odometer' && req.method === 'GET') {
          const month = url.searchParams.get('month') || '';
          const trips = db.prepare(`
            SELECT * FROM odometer_trips WHERE org_id = ? AND employee_id = ? ${month ? "AND date LIKE ?" : ''} ORDER BY date DESC
          `).all(...(month ? [orgId, empId, `${month}%`] : [orgId, empId])) as Array<Record<string, unknown>>;
          json(res, 200, trips.map((t) => ({
            id: String(t.id), orgId: String(t.org_id), employeeId: String(t.employee_id),
            date: String(t.date), startKm: Number(t.start_km), endKm: Number(t.end_km),
            distanceKm: Number(t.distance_km), notes: String(t.notes), createdAt: String(t.created_at),
          })));
          return;
        }

        if (sub === 'odometer' && req.method === 'POST') {
          const b = await readBody(req);
          const startKm = Number(b.startKm);
          const endKm = Number(b.endKm);
          if (!Number.isFinite(startKm) || !Number.isFinite(endKm) || endKm < startKm) {
            json(res, 400, { error: 'End odometer reading must be >= start reading.' });
            return;
          }
          const id = uid('trip');
          db.prepare('INSERT INTO odometer_trips (id, org_id, employee_id, date, start_km, end_km, distance_km, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
            id, orgId, empId, String(b.date || todayDate(demoMode)), startKm, endKm, Math.round((endKm - startKm) * 100) / 100, String(b.notes || ''), nowIso(demoMode)
          );
          json(res, 201, { id, startKm, endKm, distanceKm: endKm - startKm });
          return;
        }

        if (sub === 'reports/monthly-attendance.pdf' && req.method === 'GET') {
          const month = url.searchParams.get('month') || (demoMode ? FIXED_DEMO_MONTH : todayDate(demoMode).slice(0, 7));
          const days = getMonthAttendance(orgId, empId, month);
          const org = getOrg(orgId)!;
          const bytes = await generateMonthlyAttendancePDF({
            org,
            employee: emp,
            periodMonth: month,
            asOfDate: todayDate(demoMode),
            days,
            phoneMaskedOrFull: canViewPayroll(empId) ? emp.phone : maskPhone(emp.phone),
          });
          binary(res, 200, bytes, 'application/pdf', `GoVyapar-Attendance-${emp.code}-${month}.pdf`);
          return;
        }

        if (sub === 'reports/odometer.pdf' && req.method === 'GET') {
          const month = url.searchParams.get('month') || (demoMode ? FIXED_DEMO_MONTH : todayDate(demoMode).slice(0, 7));
          const rows = db.prepare('SELECT * FROM odometer_trips WHERE org_id = ? AND employee_id = ? AND date LIKE ? ORDER BY date ASC').all(orgId, empId, `${month}%`) as Array<Record<string, unknown>>;
          const trips = rows.map((t) => ({
            id: String(t.id), orgId: String(t.org_id), employeeId: String(t.employee_id),
            date: String(t.date), startKm: Number(t.start_km), endKm: Number(t.end_km),
            distanceKm: Number(t.distance_km), notes: String(t.notes), createdAt: String(t.created_at),
          }));
          const bytes = await generateOdometerPDF({ org: getOrg(orgId)!, employee: emp, periodMonth: month, trips });
          binary(res, 200, bytes, 'application/pdf', `GoVyapar-Odometer-${emp.code}-${month}.pdf`);
          return;
        }

        // Salary & payroll sub-routes (RBAC guarded!)
        if (sub === 'salary' && req.method === 'GET') {
          if (!canViewPayroll(empId)) { json(res, 403, { error: 'Payroll access denied.' }); return; }
          const month = url.searchParams.get('month') || (demoMode ? FIXED_DEMO_MONTH : todayDate(demoMode).slice(0, 7));
          const data = getEmployeeSalaryData(orgId, empId, month, todayDate(demoMode));
          json(res, 200, data);
          return;
        }

        if (sub === 'heads' && req.method === 'POST') {
          if (!canEditHR() || !canViewPayroll(empId)) { json(res, 403, { error: 'Payroll edit permission required.' }); return; }
          const b = await readBody(req);
          const id = uid('head');
          const type = String(b.type || 'benefit') === 'deduction' ? 'deduction' : 'benefit';
          const calcMode = String(b.calcMode || 'fixed') === 'percentage' ? 'percentage' : 'fixed';
          const basisMode = String(b.basisMode || 'flat') === 'on_attendance' ? 'on_attendance' : 'flat';
          const amountPaise = Number(b.amountPaise || 0);
          const percentage = Number(b.percentage || 0);
          const name = String(b.name || '').trim();
          if (!name) { json(res, 400, { error: 'Payroll head name is required.' }); return; }
          const months = Array.isArray(b.applicableMonths) ? b.applicableMonths.map(String) : [demoMode ? FIXED_DEMO_MONTH : todayDate(demoMode).slice(0, 7)];
          db.prepare(`
            INSERT INTO payroll_heads (id, org_id, employee_id, type, name, calc_mode, amount_paise, percentage, percentage_basis, basis_mode, applicable_months_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(id, orgId, empId, type, name, calcMode, amountPaise, percentage, String(b.percentageBasis || 'basic'), basisMode, JSON.stringify(months), nowIso(demoMode));
          logAudit(orgId, session.userId, session.fullName, 'payroll_head.added', 'payroll_head', id, `${type}: ${name}`);
          json(res, 201, { id, type, name, calcMode, amountPaise, percentage, basisMode, applicableMonths: months });
          return;
        }

        const headDelMatch = sub.match(/^heads\/([^/]+)$/);
        if (headDelMatch && req.method === 'DELETE') {
          if (!canEditHR() || !canViewPayroll(empId)) { json(res, 403, { error: 'Permission denied.' }); return; }
          db.prepare('DELETE FROM payroll_heads WHERE org_id = ? AND employee_id = ? AND id = ?').run(orgId, empId, headDelMatch[1]);
          json(res, 200, { ok: true });
          return;
        }

        if (sub === 'incentives' && req.method === 'POST') {
          if (!canEditHR() || !canViewPayroll(empId)) { json(res, 403, { error: 'Permission denied.' }); return; }
          const b = await readBody(req);
          const amountPaise = Number(b.amountPaise || 0);
          if (amountPaise <= 0) { json(res, 400, { error: 'Incentive amount must be positive.' }); return; }
          const date = String(b.date || todayDate(demoMode));
          const periodMonth = date.slice(0, 7);
          const id = uid('inc');
          db.prepare(`
            INSERT INTO incentives (id, org_id, employee_id, date, period_month, amount_paise, remark, status, created_by, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'Approved', ?, ?)
          `).run(id, orgId, empId, date, periodMonth, amountPaise, String(b.remark || ''), session.userId, nowIso(demoMode));
          logAudit(orgId, session.userId, session.fullName, 'incentive.added', 'incentive', id, `${amountPaise} paise for ${periodMonth}`);
          json(res, 201, { id, date, periodMonth, amountPaise, remark: String(b.remark || ''), status: 'Approved' });
          return;
        }

        if (sub === 'payments' && req.method === 'POST') {
          if (!canEditHR() || !canViewPayroll(empId)) { json(res, 403, { error: 'Permission denied.' }); return; }
          const b = await readBody(req);
          const amountPaise = Number(b.amountPaise || 0);
          if (amountPaise <= 0) { json(res, 400, { error: 'Payment amount must be positive.' }); return; }
          const status = ['Pending', 'Paid', 'Partially Paid'].includes(String(b.status)) ? String(b.status) : 'Paid';
          const paymentDate = String(b.paymentDate || todayDate(demoMode));
          const periodMonth = String(b.periodMonth || paymentDate.slice(0, 7));
          const id = uid('pay');
          db.prepare(`
            INSERT INTO salary_payments (id, org_id, employee_id, period_month, payment_date, amount_paise, status, remark, created_by, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(id, orgId, empId, periodMonth, paymentDate, amountPaise, status, String(b.remark || ''), session.userId, nowIso(demoMode));
          logAudit(orgId, session.userId, session.fullName, 'payment.recorded', 'salary_payment', id, `${status} ${amountPaise} paise`);
          json(res, 201, { id, paymentDate, periodMonth, amountPaise, status, remark: String(b.remark || '') });
          return;
        }

        if (sub === 'loans' && req.method === 'POST') {
          if (!canEditHR() || !canViewPayroll(empId)) { json(res, 403, { error: 'Permission denied.' }); return; }
          const org = getOrg(orgId)!;
          if (!org.loansEnabled) { json(res, 403, { error: 'Loans and advances are currently disabled for this organization.' }); return; }
          const b = await readBody(req);
          const requestedPaise = Number(b.requestedPaise || 0);
          const givenPaise = b.givenPaise !== undefined ? Number(b.givenPaise) : requestedPaise;
          const mode = String(b.mode || 'emi') === 'one_time' ? 'one_time' : 'emi';
          const startMonth = String(b.startMonth || (demoMode ? FIXED_DEMO_MONTH : todayDate(demoMode).slice(0, 7)));
          const monthlyEmiPaise = mode === 'one_time' ? givenPaise : Number(b.monthlyEmiPaise || 0);
          if (givenPaise <= 0 || monthlyEmiPaise <= 0) { json(res, 400, { error: 'Loan amount and EMI must be positive.' }); return; }

          const id = uid('loan');
          const installments: Array<{ id: string; month: string; due: number }> = [];
          let rem = givenPaise;
          let m = startMonth;
          let safety = 0;
          while (rem > 0 && safety < 60) {
            const due = Math.min(monthlyEmiPaise, rem); // Cap final installment at remaining principal!
            installments.push({ id: uid('inst'), month: m, due });
            rem -= due;
            m = shiftMonth(m, 1);
            safety++;
          }
          const endMonth = installments[installments.length - 1].month;

          transaction(() => {
            db.prepare(`
              INSERT INTO loans (id, org_id, employee_id, title, mode, requested_paise, given_paise, monthly_emi_paise, start_month, end_month, details, status, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
            `).run(id, orgId, empId, String(b.title || 'Staff Loan'), mode, requestedPaise, givenPaise, monthlyEmiPaise, startMonth, endMonth, String(b.details || ''), nowIso(demoMode));
            for (const ins of installments) {
              db.prepare('INSERT INTO loan_installments (id, loan_id, period_month, due_paise, deducted_paise, status, deducted_at) VALUES (?, ?, ?, ?, 0, ?, NULL)').run(
                ins.id, id, ins.month, ins.due, 'scheduled'
              );
            }
          });
          logAudit(orgId, session.userId, session.fullName, 'loan.created', 'loan', id, `${givenPaise} paise (${installments.length} installments)`);
          json(res, 201, { id, startMonth, endMonth, installments });
          return;
        }

        if (sub === 'payslips' && req.method === 'GET') {
          if (!canViewPayroll(empId)) { json(res, 403, { error: 'Access denied.' }); return; }
          const rows = db.prepare(`
            SELECT p.*, e.full_name, e.code, e.designation, d.name AS department_name
            FROM payslip_versions p
            JOIN employees e ON e.id = p.employee_id
            LEFT JOIN departments d ON d.id = e.department_id
            WHERE p.org_id = ? AND p.employee_id = ?
            ORDER BY p.period_month DESC, p.version DESC
          `).all(orgId, empId) as Array<Record<string, unknown>>;
          json(res, 200, rows.map((r) => ({
            id: String(r.id), orgId: String(r.org_id), employeeId: String(r.employee_id),
            periodMonth: String(r.period_month), version: Number(r.version),
            status: String(r.status), asOfDate: String(r.as_of_date),
            snapshotJson: JSON.parse(String(r.snapshot_json)),
            employeeName: String(r.full_name), employeeCode: String(r.code),
            designation: String(r.designation), departmentName: String(r.department_name || '-'),
            issuedAt: r.issued_at ? String(r.issued_at) : null,
            reopenReason: r.reopen_reason ? String(r.reopen_reason) : null,
            createdBy: String(r.created_by), createdAt: String(r.created_at),
          })));
          return;
        }

        if (sub === 'payslips/generate' && req.method === 'POST') {
          if (!canViewPayroll(empId)) { json(res, 403, { error: 'Access denied.' }); return; }
          const b = await readBody(req);
          const month = String(b.month || (demoMode ? FIXED_DEMO_MONTH : todayDate(demoMode).slice(0, 7)));
          const data = getEmployeeSalaryData(orgId, empId, month, todayDate(demoMode))!;
          if (data.calculation.validationErrors.length > 0 && b.status === 'Issued') {
            json(res, 400, { error: data.calculation.validationErrors.join(' ') });
            return;
          }

          // Check latest version for this period
          const latest = db.prepare(`
            SELECT * FROM payslip_versions WHERE org_id = ? AND employee_id = ? AND period_month = ? ORDER BY version DESC LIMIT 1
          `).get(orgId, empId, month) as Record<string, unknown> | undefined;

          // Previewing/regenerating an Issued snapshot returns the immutable snapshot WITHOUT altering loans/incentives/payments
          if (latest && latest.status === 'Issued' && !b.forceNewVersion) {
            const deptRow = emp.departmentId ? (db.prepare('SELECT name FROM departments WHERE id = ?').get(emp.departmentId) as Record<string, unknown> | undefined) : undefined;
            json(res, 200, {
              id: String(latest.id), orgId, employeeId: empId, periodMonth: month,
              version: Number(latest.version), status: 'Issued', asOfDate: String(latest.as_of_date),
              snapshotJson: JSON.parse(String(latest.snapshot_json)),
              employeeName: emp.fullName, employeeCode: emp.code, designation: emp.designation,
              departmentName: String(deptRow?.name || '-'), issuedAt: String(latest.issued_at),
              reopenReason: latest.reopen_reason ? String(latest.reopen_reason) : null,
              createdBy: String(latest.created_by), createdAt: String(latest.created_at),
            });
            return;
          }

          const nextVersion = latest && latest.status === 'Reopened' ? Number(latest.version) + 1 : latest ? Number(latest.version) : 1;
          const id = latest && latest.status === 'Draft' ? String(latest.id) : uid('slip');
          const status = b.issue === true && session.role === 'admin' ? 'Issued' : 'Draft';

          if (latest && latest.status === 'Draft') {
            db.prepare('UPDATE payslip_versions SET snapshot_json = ?, as_of_date = ?, status = ?, issued_at = ? WHERE id = ?').run(
              JSON.stringify(data.calculation), data.calculation.asOfDate, status, status === 'Issued' ? nowIso(demoMode) : null, id
            );
          } else {
            db.prepare(`
              INSERT INTO payslip_versions (id, org_id, employee_id, period_month, version, status, as_of_date, snapshot_json, issued_at, created_by, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(id, orgId, empId, month, nextVersion, status, data.calculation.asOfDate, JSON.stringify(data.calculation), status === 'Issued' ? nowIso(demoMode) : null, session.userId, nowIso(demoMode));
          }

          logAudit(orgId, session.userId, session.fullName, 'payslip.generated', 'payslip', id, `${emp.code} ${month} v${nextVersion} (${status})`);
          json(res, 200, {
            id, orgId, employeeId: empId, periodMonth: month, version: nextVersion, status,
            asOfDate: data.calculation.asOfDate, snapshotJson: data.calculation,
            employeeName: emp.fullName, employeeCode: emp.code, designation: emp.designation,
            departmentName: emp.departmentName || '-', issuedAt: status === 'Issued' ? nowIso(demoMode) : null,
            reopenReason: null, createdBy: session.userId, createdAt: nowIso(demoMode),
          });
          return;
        }
      }

      // Payslip PDF & Reopen
      const slipPdfMatch = pathname.match(/^\/api\/payslips\/([^/]+)\/pdf$/);
      if (slipPdfMatch && req.method === 'GET') {
        const slipId = slipPdfMatch[1];
        const r = db.prepare(`
          SELECT p.*, d.name AS department_name
          FROM payslip_versions p
          JOIN employees e ON e.id = p.employee_id
          LEFT JOIN departments d ON d.id = e.department_id
          WHERE p.org_id = ? AND p.id = ?
        `).get(orgId, slipId) as Record<string, unknown> | undefined;
        if (!r) { json(res, 404, { error: 'Payslip not found.' }); return; }
        const empId = String(r.employee_id);
        if (!canViewPayroll(empId)) { json(res, 403, { error: 'Forbidden: cannot access another employee payslip.' }); return; }
        const emp = getEmployeeById(orgId, empId)!;
        const snapshot: PayslipSnapshot = {
          id: String(r.id), orgId, employeeId: empId, periodMonth: String(r.period_month),
          version: Number(r.version), status: r.status as PayslipSnapshot['status'],
          asOfDate: String(r.as_of_date), snapshotJson: JSON.parse(String(r.snapshot_json)),
          employeeName: emp.fullName, employeeCode: emp.code, designation: emp.designation,
          departmentName: String(r.department_name || '-'),
          issuedAt: r.issued_at ? String(r.issued_at) : null,
          reopenReason: r.reopen_reason ? String(r.reopen_reason) : null,
          createdBy: String(r.created_by), createdAt: String(r.created_at),
        };
        const bytes = await generatePayslipPDF({ org: getOrg(orgId)!, employee: emp, snapshot });
        binary(res, 200, bytes, 'application/pdf', `GoVyapar-Payslip-${emp.code}-${snapshot.periodMonth}-v${snapshot.version}.pdf`);
        return;
      }

      const slipReopenMatch = pathname.match(/^\/api\/payslips\/([^/]+)\/reopen$/);
      if (slipReopenMatch && req.method === 'POST') {
        if (session.role !== 'admin') { json(res, 403, { error: 'Admin only.' }); return; }
        const b = await readBody(req);
        const reason = String(b.reason || '').trim();
        if (!reason) { json(res, 400, { error: 'Reason required to reopen issued payslip.' }); return; }
        db.prepare("UPDATE payslip_versions SET status = 'Reopened', reopen_reason = ? WHERE org_id = ? AND id = ?").run(reason, orgId, slipReopenMatch[1]);
        logAudit(orgId, session.userId, session.fullName, 'payslip.reopened', 'payslip', slipReopenMatch[1], reason);
        json(res, 200, { ok: true });
        return;
      }

      // Self Punch In / Punch Out (with idempotency key for offline retries & duplicate guard!)
      if (pathname === '/api/attendance/punch' && req.method === 'POST') {
        const b = await readBody(req);
        const targetEmpId = b.employeeId && canEditHR() ? String(b.employeeId) : session.employeeId;
        const action = String(b.action || '').toLowerCase(); // 'in' | 'out'
        const idempotencyKey = b.idempotencyKey ? String(b.idempotencyKey) : null;
        const date = String(b.date || todayDate(demoMode));
        const serverTs = String(b.timestamp || nowIso(demoMode)); // server timestamp authoritative
        const location = b.location ? String(b.location) : null;

        if (!['in', 'out'].includes(action)) { json(res, 400, { error: 'Invalid punch action.' }); return; }

        // Idempotent retry check
        if (idempotencyKey) {
          const existingPunch = db.prepare('SELECT id FROM attendance_punches WHERE org_id = ? AND idempotency_key = ?').get(orgId, idempotencyKey);
          if (existingPunch) {
            json(res, 200, { duplicate: true, dayRecord: getDayRecordWithPunches(orgId, targetEmpId, date) });
            return;
          }
        }

        const dayRec = getDayRecordWithPunches(orgId, targetEmpId, date);
        const lastPunch = dayRec.punches.length > 0 ? dayRec.punches[dayRec.punches.length - 1] : null;
        const hasOpenPunch = Boolean(lastPunch && !lastPunch.outTime);

        if (action === 'in' && hasOpenPunch) {
          json(res, 409, { error: 'Already punched IN. Punch OUT before starting a new session.' });
          return;
        }
        if (action === 'out' && !hasOpenPunch) {
          json(res, 409, { error: 'Cannot punch OUT without an active punch IN.' });
          return;
        }

        const dayId = `att-${targetEmpId}-${date}`;
        transaction(() => {
          if (action === 'in') {
            db.prepare(`
              INSERT INTO attendance_days (id, org_id, employee_id, date, status, worked_minutes, is_not_marked_out, correction_history_json)
              VALUES (?, ?, ?, ?, 'present', ?, 1, '[]')
              ON CONFLICT(org_id, employee_id, date) DO UPDATE SET status = 'present', is_not_marked_out = 1
            `).run(dayId, orgId, targetEmpId, date, dayRec.workedMinutes);
            db.prepare(`
              INSERT INTO attendance_punches (id, org_id, employee_id, attendance_day_id, in_time, out_time, in_location, duration_minutes, source, idempotency_key, note)
              VALUES (?, ?, ?, ?, ?, NULL, ?, 0, 'mobile', ?, ?)
            `).run(uid('p'), orgId, targetEmpId, dayId, serverTs, location, idempotencyKey, String(b.note || ''));
          } else if (lastPunch) {
            const inMs = Date.parse(lastPunch.inTime);
            const outMs = Date.parse(serverTs);
            const durMin = Math.max(0, Math.round((outMs - inMs) / 60000));
            const newTotal = dayRec.workedMinutes + durMin;
            db.prepare('UPDATE attendance_punches SET out_time = ?, out_location = ?, duration_minutes = ? WHERE id = ?').run(
              serverTs, location, durMin, lastPunch.id
            );
            db.prepare('UPDATE attendance_days SET worked_minutes = ?, is_not_marked_out = 0, status = ? WHERE id = ?').run(
              newTotal, newTotal >= 240 ? 'present' : 'half_day', dayId
            );
          }
        });

        logAudit(orgId, session.userId, session.fullName, `punch.${action}`, 'attendance_day', dayId, `${serverTs}`);
        json(res, 200, { duplicate: false, dayRecord: getDayRecordWithPunches(orgId, targetEmpId, date) });
        return;
      }

      // Desktop Payroll List
      if (pathname === '/api/payroll/list' && req.method === 'GET') {
        if (session.role === 'employee') { json(res, 403, { error: 'Permission denied.' }); return; }
        const month = url.searchParams.get('month') || (demoMode ? FIXED_DEMO_MONTH : todayDate(demoMode).slice(0, 7));
        const categoryId = url.searchParams.get('categoryId') || '';
        const search = (url.searchParams.get('search') || '').trim().toLowerCase();

        const rows = db.prepare(`
          SELECT e.*, d.name AS department_name, c.name AS category_name, st.name AS salary_template_name
          FROM employees e
          LEFT JOIN departments d ON d.id = e.department_id
          LEFT JOIN categories c ON c.id = e.category_id
          LEFT JOIN salary_templates st ON st.id = e.salary_template_id
          WHERE e.org_id = ?
          ORDER BY e.is_archived ASC, e.full_name ASC
        `).all(orgId) as Array<Record<string, unknown>>;

        const items = [];
        for (const r of rows) {
          const emp = mapEmployee(r);
          if (categoryId && emp.categoryId !== categoryId) continue;
          if (search && !emp.fullName.toLowerCase().includes(search) && !emp.code.toLowerCase().includes(search)) continue;
          const sal = getEmployeeSalaryData(orgId, emp.id, month, todayDate(demoMode))!;
          items.push({ employee: emp, calculation: sal.calculation });
        }
        json(res, 200, { month, count: items.length, rows: items });
        return;
      }

      // Incentives org-wide list
      if (pathname === '/api/payroll/incentives' && req.method === 'GET') {
        if (session.role === 'employee') { json(res, 403, { error: 'Permission denied.' }); return; }
        const month = url.searchParams.get('month') || '';
        const rows = db.prepare(`
          SELECT i.*, e.full_name, e.code FROM incentives i
          JOIN employees e ON e.id = i.employee_id
          WHERE i.org_id = ? ${month ? 'AND i.period_month = ?' : ''}
          ORDER BY i.date DESC
        `).all(...(month ? [orgId, month] : [orgId]));
        json(res, 200, rows);
        return;
      }

      // Excel Export: Payslip Report (3 modes: month / single_date / weekly <= 7 days!)
      if (pathname === '/api/exports/payslips-xlsx' && req.method === 'POST') {
        if (session.role === 'employee' || (session.role === 'manager' && !session.exportGrant)) {
          json(res, 403, { error: 'Export permission required.' });
          return;
        }
        const b = await readBody(req);
        const mode = (String(b.mode || 'month') as PayslipExportMode);
        const employeeIds = Array.isArray(b.employeeIds) ? b.employeeIds.map(String) : [];
        if (employeeIds.length === 0) {
          json(res, 400, { error: 'Select at least one employee to export.' });
          return;
        }

        let periodMonth = String(b.month || (demoMode ? FIXED_DEMO_MONTH : todayDate(demoMode).slice(0, 7)));
        let periodHeading = periodMonth;
        let factor = 1;

        if (mode === 'single_date') {
          const singleDate = String(b.date || todayDate(demoMode));
          periodMonth = singleDate.slice(0, 7);
          periodHeading = singleDate;
          factor = 1 / daysInMonth(periodMonth);
        } else if (mode === 'weekly') {
          const startDate = String(b.startDate || '');
          const endDate = String(b.endDate || '');
          if (!startDate || !endDate || endDate < startDate) {
            json(res, 400, { error: 'Valid inclusive start and end dates are required.' });
            return;
          }
          const span = inclusiveDayCount(startDate, endDate);
          if (span > 7) {
            json(res, 400, { error: `Weekly export range cannot exceed 7 inclusive days (got ${span} days).` });
            return;
          }
          periodMonth = endDate.slice(0, 7);
          periodHeading = `${startDate} to ${endDate} (${span} days)`;
          factor = span / daysInMonth(periodMonth);
        }

        const exportRows = [];
        for (const empId of employeeIds) {
          const sal = getEmployeeSalaryData(orgId, empId, periodMonth, todayDate(demoMode));
          if (!sal) continue;
          exportRows.push({
            employee: sal.employee,
            calc: sal.calculation,
            categoryName: sal.employee.categoryName || '-',
            departmentName: sal.employee.departmentName || '-',
            periodLabel: periodHeading,
            factor,
          });
        }

        if (exportRows.length === 0) {
          json(res, 400, { error: 'No eligible employees found for selection.' });
          return;
        }

        const xlsxBuffer = await generatePayslipXLSX({
          org: getOrg(orgId)!,
          mode,
          periodHeading,
          rows: exportRows,
        });

        logAudit(orgId, session.userId, session.fullName, 'export.payslips_xlsx', 'export', mode, `${exportRows.length} employees (${periodHeading})`);
        binary(
          res,
          200,
          xlsxBuffer,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          `GoVyapar-Payslips-${mode}-${periodHeading.replace(/[^0-9A-Za-z-]/g, '_')}.xlsx`
        );
        return;
      }

      // Generic Report XLSX Export (for Reports hub cards)
      if (pathname === '/api/exports/report-xlsx' && req.method === 'POST') {
        if (session.role === 'employee') { json(res, 403, { error: 'Permission denied.' }); return; }
        const b = await readBody(req);
        const reportKey = String(b.reportKey || 'daywise');
        const date = String(b.date || todayDate(demoMode));
        const month = String(b.month || date.slice(0, 7));

        const emps = (db.prepare(`
          SELECT e.*, d.name AS department_name, c.name AS category_name
          FROM employees e
          LEFT JOIN departments d ON d.id = e.department_id
          LEFT JOIN categories c ON c.id = e.category_id
          WHERE e.org_id = ? AND e.is_archived = 0
          ORDER BY e.full_name ASC
        `).all(orgId) as Array<Record<string, unknown>>).map(mapEmployee);

        let title = 'Attendance Report';
        let headers: string[] = [];
        const dataRows: Array<Array<string | number | null>> = [];

        if (reportKey === 'directory') {
          title = 'Employee Directory';
          headers = ['Code', 'Name', 'Role', 'Designation', 'Department', 'Category', 'Phone', 'Joining Date', 'Pay Type'];
          for (const e of emps) {
            dataRows.push([e.code, e.fullName, e.role, e.designation, e.departmentName || '-', e.categoryName || '-', e.phone, e.joiningDate, e.payType]);
          }
        } else if (reportKey === 'odometer') {
          title = 'Odometer Field Tracking Report';
          headers = ['Employee', 'Code', 'Date', 'Start km', 'End km', 'Distance km', 'Notes'];
          const trips = db.prepare(`
            SELECT t.*, e.full_name, e.code FROM odometer_trips t JOIN employees e ON e.id = t.employee_id WHERE t.org_id = ? ORDER BY t.date DESC
          `).all(orgId) as Array<Record<string, unknown>>;
          for (const t of trips) {
            dataRows.push([String(t.full_name), String(t.code), String(t.date), Number(t.start_km), Number(t.end_km), Number(t.distance_km), String(t.notes)]);
          }
        } else if (reportKey === 'overtime') {
          title = 'Overtime Hours Report';
          headers = ['Code', 'Name', 'Department', 'Month', 'OT Hours', 'OT Rate (INR)'];
          for (const e of emps) {
            const sal = getEmployeeSalaryData(orgId, e.id, month, todayDate(demoMode))!;
            dataRows.push([e.code, e.fullName, e.departmentName || '-', month, formatDurationHHMM(sal.calculation.overtimeMinutes), e.overtimeHourlyRatePaise / 100]);
          }
        } else if (reportKey === 'payments') {
          title = 'Salary Payments Report';
          headers = ['Employee', 'Code', 'Period', 'Payment Date', 'Amount (INR)', 'Status', 'Remark'];
          const pays = db.prepare(`
            SELECT p.*, e.full_name, e.code FROM salary_payments p JOIN employees e ON e.id = p.employee_id WHERE p.org_id = ? ORDER BY p.payment_date DESC
          `).all(orgId) as Array<Record<string, unknown>>;
          for (const p of pays) {
            dataRows.push([String(p.full_name), String(p.code), String(p.period_month), String(p.payment_date), Number(p.amount_paise) / 100, String(p.status), String(p.remark)]);
          }
        } else {
          title = reportKey === 'multi_punch'
            ? 'Daywise Attendance (Multiple Punch)'
            : reportKey === 'working_hours'
            ? 'Working Hours Report'
            : reportKey === 'overall'
            ? 'Overall Attendance Report'
            : reportKey === 'detailed'
            ? 'Detailed Attendance Report'
            : 'Daywise Attendance Report';
          headers = ['Code', 'Name', 'Date', 'Status', 'First IN', 'Last OUT', 'Punches', 'Worked Hrs', 'Late', 'Early'];
          for (const e of emps) {
            const rec = getDayRecordWithPunches(orgId, e.id, date);
            dataRows.push([
              e.code, e.fullName, date, rec.status.toUpperCase(),
              rec.firstIn ? format12Hour(rec.firstIn) : '--',
              rec.lastOut ? format12Hour(rec.lastOut) : '--',
              rec.punches.length,
              formatDurationHHMM(rec.workedMinutes),
              rec.isLate ? `${rec.lateMinutes}m` : '-',
              rec.isEarly ? `${rec.earlyMinutes}m` : '-',
            ]);
          }
        }

        const buf = await generateGenericReportXLSX({ org: getOrg(orgId)!, title, periodHeading: month, headers, dataRows });
        logAudit(orgId, session.userId, session.fullName, 'export.report_xlsx', 'export', reportKey, `${dataRows.length} rows`);
        binary(res, 200, buf, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `GoVyapar-${reportKey}-${month}.xlsx`);
        return;
      }

      // Work Tasks
      if (pathname === '/api/work' && req.method === 'GET') {
        const rows = db.prepare(`
          SELECT w.*, e.full_name AS assignee_name
          FROM work_tasks w LEFT JOIN employees e ON e.id = w.assignee_id
          WHERE w.org_id = ?
          ORDER BY w.due_date ASC
        `).all(orgId) as Array<Record<string, unknown>>;
        json(res, 200, rows.map((w) => ({
          id: String(w.id), orgId: String(w.org_id), title: String(w.title), description: String(w.description),
          assigneeId: String(w.assignee_id || ''), assigneeName: String(w.assignee_name || 'Unassigned'),
          dueDate: String(w.due_date), status: String(w.status),
          meetingDate: w.meeting_date ? String(w.meeting_date) : null,
          meetingTime: w.meeting_time ? String(w.meeting_time) : null,
          meetingUrl: w.meeting_url ? String(w.meeting_url) : null,
          comments: JSON.parse(String(w.comments_json || '[]')),
          createdAt: String(w.created_at),
        })));
        return;
      }

      if (pathname === '/api/work' && req.method === 'POST') {
        const b = await readBody(req);
        const title = String(b.title || '').trim();
        if (!title) { json(res, 400, { error: 'Task title required.' }); return; }
        let meetingUrl: string | null = null;
        if (b.meetingUrl && String(b.meetingUrl).trim()) {
          if (!isValidMeetUrl(String(b.meetingUrl).trim())) {
            json(res, 400, { error: 'Meeting URL must be HTTPS on the exact meet.google.com host.' });
            return;
          }
          meetingUrl = String(b.meetingUrl).trim();
        }
        const id = uid('task');
        db.prepare(`
          INSERT INTO work_tasks (id, org_id, title, description, assignee_id, due_date, status, meeting_date, meeting_time, meeting_url, comments_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 'Open', ?, ?, ?, '[]', ?)
        `).run(id, orgId, title, String(b.description || ''), b.assigneeId ? String(b.assigneeId) : session.employeeId, String(b.dueDate || todayDate(demoMode)), b.meetingDate ? String(b.meetingDate) : null, b.meetingTime ? String(b.meetingTime) : null, meetingUrl, nowIso(demoMode));
        json(res, 201, { id, title, meetingUrl });
        return;
      }

      const workPatch = pathname.match(/^\/api\/work\/([^/]+)$/);
      if (workPatch && req.method === 'PATCH') {
        const b = await readBody(req);
        db.prepare('UPDATE work_tasks SET status = ? WHERE org_id = ? AND id = ?').run(String(b.status || 'Done'), orgId, workPatch[1]);
        json(res, 200, { ok: true });
        return;
      }

      // Requests & Approvals (with self-approval prevention + applied_once idempotency!)
      if (pathname === '/api/requests' && req.method === 'GET') {
        const rows = db.prepare(`
          SELECT r.*, e.full_name AS employee_name, rv.full_name AS reviewer_name
          FROM app_requests r
          JOIN employees e ON e.id = r.employee_id
          LEFT JOIN employees rv ON rv.id = r.reviewer_id
          WHERE r.org_id = ? ${session.role === 'employee' ? 'AND r.employee_id = ?' : ''}
          ORDER BY CASE r.status WHEN 'Pending' THEN 0 ELSE 1 END, r.created_at DESC
        `).all(...(session.role === 'employee' ? [orgId, session.employeeId] : [orgId])) as Array<Record<string, unknown>>;
        json(res, 200, rows.map((r) => ({
          id: String(r.id), orgId: String(r.org_id), employeeId: String(r.employee_id),
          employeeName: String(r.employee_name), type: String(r.type), date: String(r.date),
          endDate: r.end_date ? String(r.end_date) : null, title: String(r.title),
          reason: String(r.reason), amountPaise: r.amount_paise ? Number(r.amount_paise) : undefined,
          requestedStatus: r.requested_status ? String(r.requested_status) : undefined,
          requestedIn: r.requested_in ? String(r.requested_in) : undefined,
          requestedOut: r.requested_out ? String(r.requested_out) : undefined,
          status: String(r.status), reviewerId: r.reviewer_id ? String(r.reviewer_id) : null,
          reviewerName: r.reviewer_name ? String(r.reviewer_name) : null,
          reviewedAt: r.reviewed_at ? String(r.reviewed_at) : null,
          reviewNote: r.review_note ? String(r.review_note) : null,
          appliedOnce: Boolean(r.applied_once), createdAt: String(r.created_at),
        })));
        return;
      }

      if (pathname === '/api/requests' && req.method === 'POST') {
        const b = await readBody(req);
        const type = String(b.type || 'leave');
        if (!['leave', 'correction', 'expense'].includes(type)) { json(res, 400, { error: 'Invalid request type.' }); return; }
        const id = uid('req');
        db.prepare(`
          INSERT INTO app_requests (id, org_id, employee_id, type, date, end_date, title, reason, amount_paise, requested_status, requested_in, requested_out, status, applied_once, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 0, ?)
        `).run(
          id, orgId, session.employeeId, type, String(b.date || todayDate(demoMode)), b.endDate ? String(b.endDate) : null,
          String(b.title || `${type} request`), String(b.reason || ''),
          b.amountPaise ? Number(b.amountPaise) : null,
          b.requestedStatus ? String(b.requestedStatus) : null, b.requestedIn ? String(b.requestedIn) : null, b.requestedOut ? String(b.requestedOut) : null, nowIso(demoMode)
        );
        json(res, 201, { id, status: 'Pending' });
        return;
      }

      const reqReview = pathname.match(/^\/api\/requests\/([^/]+)\/review$/);
      if (reqReview && req.method === 'POST') {
        if (!canEditHR()) { json(res, 403, { error: 'Approval permission required.' }); return; }
        const b = await readBody(req);
        const decision = String(b.decision || '') === 'Approved' ? 'Approved' : 'Rejected';
        const note = String(b.note || '').trim();
        const reqId = reqReview[1];

        const outcome = transaction(() => {
          const r = db.prepare('SELECT * FROM app_requests WHERE org_id = ? AND id = ?').get(orgId, reqId) as Record<string, unknown> | undefined;
          if (!r) return { status: 404, body: { error: 'Request not found.' } };
          if (String(r.employee_id) === session.employeeId) {
            return { status: 403, body: { error: 'Self-approval is not permitted.' } };
          }
          if (String(r.status) !== 'Pending' || Number(r.applied_once) === 1) {
            return { status: 409, body: { error: 'Request has already been processed.' } };
          }

          db.prepare('UPDATE app_requests SET status = ?, reviewer_id = ?, reviewed_at = ?, review_note = ?, applied_once = 1 WHERE id = ?').run(
            decision, session.employeeId, nowIso(demoMode), note, reqId
          );

          if (decision === 'Approved') {
            if (r.type === 'leave') {
              const d = String(r.date);
              db.prepare(`
                INSERT INTO attendance_days (id, org_id, employee_id, date, status, is_paid_leave, correction_history_json)
                VALUES (?, ?, ?, ?, 'leave', 1, '[]')
                ON CONFLICT(org_id, employee_id, date) DO UPDATE SET status = 'leave', is_paid_leave = 1
              `).run(`att-${r.employee_id}-${d}`, orgId, String(r.employee_id), d);
              db.prepare('UPDATE employees SET casual_leave_balance = MAX(0, casual_leave_balance - 1) WHERE id = ?').run(String(r.employee_id));
            } else if (r.type === 'correction') {
              const d = String(r.date);
              db.prepare(`
                INSERT INTO attendance_days (id, org_id, employee_id, date, status, is_not_marked_out, correction_history_json)
                VALUES (?, ?, ?, ?, ?, 0, ?)
                ON CONFLICT(org_id, employee_id, date) DO UPDATE SET status = excluded.status, is_not_marked_out = 0, correction_history_json = excluded.correction_history_json
              `).run(
                `att-${r.employee_id}-${d}`, orgId, String(r.employee_id), d,
                String(r.requested_status || 'present'),
                JSON.stringify([{ at: nowIso(demoMode), by: session.fullName, reason: String(r.reason), previousStatus: 'not_marked', newStatus: String(r.requested_status || 'present') }])
              );
            } else if (r.type === 'expense') {
              db.prepare(`
                INSERT INTO expenses (id, org_id, employee_id, date, period_month, title, amount_paise, receipt_note, status, include_in_payroll, reimbursed, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Approved', 0, 0, ?)
              `).run(uid('exp'), orgId, String(r.employee_id), String(r.date), String(r.date).slice(0, 7), String(r.title), Number(r.amount_paise || 0), String(r.reason), nowIso(demoMode));
            }
          }
          logAudit(orgId, session.userId, session.fullName, `request.${decision.toLowerCase()}`, 'request', reqId, note || decision);
          return { status: 200, body: { ok: true, id: reqId, decision } };
        });

        json(res, outcome.status, outcome.body);
        return;
      }

      // Roster
      if (pathname === '/api/roster' && req.method === 'GET') {
        const month = url.searchParams.get('month') || (demoMode ? FIXED_DEMO_MONTH : todayDate(demoMode).slice(0, 7));
        const rows = db.prepare('SELECT * FROM roster_assignments WHERE org_id = ? AND date LIKE ?').all(orgId, `${month}%`);
        json(res, 200, { month, assignments: rows });
        return;
      }
      if (pathname === '/api/roster' && req.method === 'POST') {
        if (!canEditHR()) { json(res, 403, { error: 'Permission denied.' }); return; }
        const b = await readBody(req);
        const empId = String(b.employeeId || '');
        const date = String(b.date || '');
        if (!empId || !date) { json(res, 400, { error: 'employeeId and date required.' }); return; }
        db.prepare(`
          INSERT INTO roster_assignments (id, org_id, employee_id, date, shift_id, is_week_off, published)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(org_id, employee_id, date) DO UPDATE SET shift_id = excluded.shift_id, is_week_off = excluded.is_week_off
        `).run(`ros-${empId}-${date}`, orgId, empId, date, b.shiftId ? String(b.shiftId) : null, b.isWeekOff ? 1 : 0, b.published ? 1 : 0);
        json(res, 200, { ok: true });
        return;
      }

      // Notifications & Audit
      if (pathname === '/api/notifications' && req.method === 'GET') {
        const rows = db.prepare('SELECT * FROM notifications WHERE org_id = ? AND user_id = ? ORDER BY created_at DESC').all(orgId, session.userId);
        json(res, 200, rows);
        return;
      }
      if (pathname === '/api/audit' && req.method === 'GET') {
        if (session.role !== 'admin') { json(res, 403, { error: 'Admin only.' }); return; }
        const rows = db.prepare('SELECT * FROM audit_events WHERE org_id = ? ORDER BY created_at DESC LIMIT 100').all(orgId);
        json(res, 200, rows);
        return;
      }

      json(res, 404, { error: `Unknown endpoint: ${pathname}` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Internal server error';
      json(res, 500, { error: msg });
    }
  });

  return server;
}
