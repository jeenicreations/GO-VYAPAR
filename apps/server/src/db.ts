import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export interface DbContext {
  db: DatabaseSync;
  dbPath: string;
  transaction<T>(fn: () => T): T;
}

export function openDatabase(dbPath?: string): DbContext {
  const resolved = dbPath || process.env.GOVYAPAR_DB_PATH || path.resolve(process.cwd(), 'data', 'govyapar.sqlite');
  const dir = path.dirname(resolved);
  if (resolved !== ':memory:' && !fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const db = new DatabaseSync(resolved);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  initSchema(db);

  const transaction = <T>(fn: () => T): T => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  };

  return { db, dbPath: resolved, transaction };
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS organizations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      display_brand TEXT NOT NULL DEFAULT 'GoVyapar',
      address TEXT NOT NULL DEFAULT '',
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      currency TEXT NOT NULL DEFAULT 'INR',
      pay_cycle_day INTEGER NOT NULL DEFAULT 1,
      divisor_policy TEXT NOT NULL DEFAULT 'fixed_30',
      fixed_divisor INTEGER NOT NULL DEFAULT 30,
      location_required INTEGER NOT NULL DEFAULT 0,
      live_tracking_enabled INTEGER NOT NULL DEFAULT 0,
      loans_enabled INTEGER NOT NULL DEFAULT 1,
      meetings_enabled INTEGER NOT NULL DEFAULT 1,
      grace_late_minutes INTEGER NOT NULL DEFAULT 15,
      grace_early_minutes INTEGER NOT NULL DEFAULT 15,
      auto_absent_after_minutes INTEGER NOT NULL DEFAULT 720,
      overtime_eligible_after_minutes INTEGER NOT NULL DEFAULT 30,
      demo_mode INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      employee_id TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin','manager','employee')),
      payroll_grant INTEGER NOT NULL DEFAULT 0,
      export_grant INTEGER NOT NULL DEFAULT 0,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_users_org_phone ON users(org_id, phone);

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      employee_id TEXT NOT NULL,
      role TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#2563EB',
      sort_order INTEGER NOT NULL DEFAULT 0,
      UNIQUE(org_id, name)
    );

    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      UNIQUE(org_id, name)
    );

    CREATE TABLE IF NOT EXISTS shifts (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      is_overnight INTEGER NOT NULL DEFAULT 0,
      grace_late_minutes INTEGER NOT NULL DEFAULT 15,
      grace_early_minutes INTEGER NOT NULL DEFAULT 15,
      half_day_minutes INTEGER NOT NULL DEFAULT 240,
      full_day_minutes INTEGER NOT NULL DEFAULT 480
    );

    CREATE TABLE IF NOT EXISTS holidays (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      name TEXT NOT NULL,
      is_paid INTEGER NOT NULL DEFAULT 1,
      UNIQUE(org_id, date)
    );

    CREATE TABLE IF NOT EXISTS salary_templates (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      pay_type TEXT NOT NULL CHECK(pay_type IN ('monthly','daily','hourly')),
      monthly_ctc_paise INTEGER NOT NULL DEFAULT 0,
      basic_pay_paise INTEGER NOT NULL DEFAULT 0,
      daily_rate_paise INTEGER NOT NULL DEFAULT 0,
      hourly_rate_paise INTEGER NOT NULL DEFAULT 0,
      overtime_hourly_rate_paise INTEGER NOT NULL DEFAULT 0,
      divisor_policy TEXT NOT NULL DEFAULT 'fixed_30',
      fixed_divisor INTEGER NOT NULL DEFAULT 30,
      paid_leave_allowed INTEGER NOT NULL DEFAULT 12,
      paid_holidays_enabled INTEGER NOT NULL DEFAULT 1,
      paid_week_off_enabled INTEGER NOT NULL DEFAULT 1,
      extra_holiday_multiplier REAL NOT NULL DEFAULT 1,
      extra_week_off_multiplier REAL NOT NULL DEFAULT 1,
      overtime_eligible_after_minutes INTEGER NOT NULL DEFAULT 30,
      effective_from TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL DEFAULT '',
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      designation TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'employee' CHECK(role IN ('admin','manager','employee')),
      department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      manager_id TEXT,
      shift_id TEXT REFERENCES shifts(id) ON DELETE SET NULL,
      pay_type TEXT NOT NULL DEFAULT 'monthly' CHECK(pay_type IN ('monthly','daily','hourly')),
      salary_template_id TEXT REFERENCES salary_templates(id) ON DELETE SET NULL,
      monthly_rate_paise INTEGER NOT NULL DEFAULT 0,
      basic_pay_paise INTEGER NOT NULL DEFAULT 0,
      daily_rate_paise INTEGER NOT NULL DEFAULT 0,
      hourly_rate_paise INTEGER NOT NULL DEFAULT 0,
      overtime_hourly_rate_paise INTEGER NOT NULL DEFAULT 0,
      divisor_policy TEXT NOT NULL DEFAULT 'fixed_30',
      fixed_divisor INTEGER NOT NULL DEFAULT 30,
      currency TEXT NOT NULL DEFAULT 'INR',
      joining_date TEXT NOT NULL,
      effective_date TEXT NOT NULL,
      is_archived INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT,
      avatar_color TEXT NOT NULL DEFAULT '#2563EB',
      access_active INTEGER NOT NULL DEFAULT 0,
      casual_leave_balance REAL NOT NULL DEFAULT 12,
      payroll_configured INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE(org_id, phone),
      UNIQUE(org_id, code)
    );
    CREATE INDEX IF NOT EXISTS idx_emp_org_arch ON employees(org_id, is_archived);

    CREATE TABLE IF NOT EXISTS attendance_days (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      status TEXT NOT NULL,
      shift_id TEXT,
      worked_minutes INTEGER NOT NULL DEFAULT 0,
      break_minutes INTEGER NOT NULL DEFAULT 0,
      late_minutes INTEGER NOT NULL DEFAULT 0,
      early_minutes INTEGER NOT NULL DEFAULT 0,
      overtime_minutes INTEGER NOT NULL DEFAULT 0,
      is_late INTEGER NOT NULL DEFAULT 0,
      is_early INTEGER NOT NULL DEFAULT 0,
      is_not_marked_out INTEGER NOT NULL DEFAULT 0,
      is_paid_leave INTEGER NOT NULL DEFAULT 0,
      is_holiday INTEGER NOT NULL DEFAULT 0,
      is_week_off INTEGER NOT NULL DEFAULT 0,
      correction_history_json TEXT NOT NULL DEFAULT '[]',
      UNIQUE(org_id, employee_id, date)
    );
    CREATE INDEX IF NOT EXISTS idx_att_org_date ON attendance_days(org_id, date);

    CREATE TABLE IF NOT EXISTS attendance_punches (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      attendance_day_id TEXT NOT NULL REFERENCES attendance_days(id) ON DELETE CASCADE,
      in_time TEXT NOT NULL,
      out_time TEXT,
      in_location TEXT,
      out_location TEXT,
      duration_minutes INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'mobile',
      idempotency_key TEXT,
      note TEXT,
      UNIQUE(org_id, idempotency_key)
    );

    CREATE TABLE IF NOT EXISTS roster_assignments (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      shift_id TEXT,
      is_week_off INTEGER NOT NULL DEFAULT 0,
      published INTEGER NOT NULL DEFAULT 0,
      UNIQUE(org_id, employee_id, date)
    );

    CREATE TABLE IF NOT EXISTS odometer_trips (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      start_km REAL NOT NULL CHECK(start_km >= 0),
      end_km REAL NOT NULL CHECK(end_km >= start_km),
      distance_km REAL NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payroll_heads (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK(type IN ('benefit','deduction')),
      name TEXT NOT NULL,
      calc_mode TEXT NOT NULL CHECK(calc_mode IN ('fixed','percentage')),
      amount_paise INTEGER NOT NULL DEFAULT 0,
      percentage REAL NOT NULL DEFAULT 0,
      percentage_basis TEXT NOT NULL DEFAULT 'basic',
      basis_mode TEXT NOT NULL DEFAULT 'flat',
      applicable_months_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS incentives (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      period_month TEXT NOT NULL,
      amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
      remark TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Approved',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS salary_payments (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      period_month TEXT NOT NULL,
      payment_date TEXT NOT NULL,
      amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
      status TEXT NOT NULL CHECK(status IN ('Pending','Paid','Partially Paid')),
      remark TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS loans (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      mode TEXT NOT NULL CHECK(mode IN ('one_time','emi')),
      requested_paise INTEGER NOT NULL CHECK(requested_paise > 0),
      given_paise INTEGER NOT NULL DEFAULT 0,
      monthly_emi_paise INTEGER NOT NULL CHECK(monthly_emi_paise > 0),
      start_month TEXT NOT NULL,
      end_month TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS loan_installments (
      id TEXT PRIMARY KEY,
      loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
      period_month TEXT NOT NULL,
      due_paise INTEGER NOT NULL CHECK(due_paise > 0),
      deducted_paise INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'scheduled',
      deducted_at TEXT,
      UNIQUE(loan_id, period_month)
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      period_month TEXT NOT NULL,
      title TEXT NOT NULL,
      amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
      receipt_note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending',
      include_in_payroll INTEGER NOT NULL DEFAULT 0,
      reimbursed INTEGER NOT NULL DEFAULT 0,
      reimbursed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payslip_versions (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      period_month TEXT NOT NULL,
      version INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Draft','Issued','Reopened')),
      as_of_date TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      issued_at TEXT,
      reopen_reason TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(org_id, employee_id, period_month, version)
    );

    CREATE TABLE IF NOT EXISTS work_tasks (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      assignee_id TEXT,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open',
      meeting_date TEXT,
      meeting_time TEXT,
      meeting_url TEXT,
      comments_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_requests (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK(type IN ('leave','correction','expense')),
      date TEXT NOT NULL,
      end_date TEXT,
      title TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      amount_paise INTEGER,
      requested_status TEXT,
      requested_in TEXT,
      requested_out TEXT,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','Approved','Rejected')),
      reviewer_id TEXT,
      reviewed_at TEXT,
      review_note TEXT,
      receipt_ref TEXT,
      applied_once INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      deep_link TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_org_created ON audit_events(org_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS export_tokens (
      token TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      content_type TEXT NOT NULL,
      filename TEXT NOT NULL,
      file_path TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
  `);
}
