-- GoVyapar Production PostgreSQL Schema (Supabase-ready)
-- Migration: 001_initial_schema.sql
-- Independent schema with organization-scoped RLS, constraints, indexes, and audit trail.

create extension if not exists "pgcrypto";

-- Organizations
create table if not exists organizations (
  id text primary key,
  name text not null,
  display_brand text not null default 'GoVyapar',
  address text not null default '',
  timezone text not null default 'Asia/Kolkata',
  currency text not null default 'INR',
  pay_cycle_day int not null default 1 check (pay_cycle_day between 1 and 28),
  divisor_policy text not null default 'fixed_30' check (divisor_policy in ('fixed_30', 'calendar_days', 'working_days')),
  fixed_divisor int not null default 30 check (fixed_divisor between 1 and 31),
  location_required boolean not null default false,
  live_tracking_enabled boolean not null default false,
  loans_enabled boolean not null default false,
  meetings_enabled boolean not null default false,
  grace_late_minutes int not null default 15,
  grace_early_minutes int not null default 15,
  auto_absent_after_minutes int not null default 720,
  overtime_eligible_after_minutes int not null default 30,
  demo_mode boolean not null default false,
  created_at timestamptz not null default now()
);

-- Memberships (links Supabase auth.users to orgs and roles)
create table if not exists org_memberships (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references organizations(id) on delete cascade,
  user_id uuid not null,
  employee_id text not null,
  role text not null check (role in ('admin', 'manager', 'employee')),
  payroll_grant boolean not null default false,
  export_grant boolean not null default false,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (org_id, user_id)
);

-- Categories & Departments
create table if not exists categories (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  name text not null,
  color text not null default '#2563EB',
  sort_order int not null default 0,
  unique (org_id, name)
);

create table if not exists departments (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  name text not null,
  unique (org_id, name)
);

-- Shifts & Holidays
create table if not exists shifts (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  name text not null,
  start_time text not null,
  end_time text not null,
  is_overnight boolean not null default false,
  grace_late_minutes int not null default 15,
  grace_early_minutes int not null default 15,
  half_day_minutes int not null default 240,
  full_day_minutes int not null default 480
);

create table if not exists holidays (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  date date not null,
  name text not null,
  is_paid boolean not null default true,
  unique (org_id, date)
);

-- Salary Templates
create table if not exists salary_templates (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  name text not null,
  pay_type text not null check (pay_type in ('monthly', 'daily', 'hourly')),
  monthly_ctc_paise bigint not null default 0 check (monthly_ctc_paise >= 0),
  basic_pay_paise bigint not null default 0 check (basic_pay_paise >= 0),
  daily_rate_paise bigint not null default 0 check (daily_rate_paise >= 0),
  hourly_rate_paise bigint not null default 0 check (hourly_rate_paise >= 0),
  overtime_hourly_rate_paise bigint not null default 0 check (overtime_hourly_rate_paise >= 0),
  divisor_policy text not null default 'fixed_30' check (divisor_policy in ('fixed_30', 'calendar_days', 'working_days')),
  fixed_divisor int not null default 30,
  paid_leave_allowed int not null default 12,
  paid_holidays_enabled boolean not null default true,
  paid_week_off_enabled boolean not null default true,
  extra_holiday_multiplier numeric(5,2) not null default 1.00,
  extra_week_off_multiplier numeric(5,2) not null default 1.00,
  overtime_eligible_after_minutes int not null default 30,
  effective_from date not null default current_date
);

-- Employees
create table if not exists employees (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  code text not null,
  first_name text not null,
  last_name text not null default '',
  full_name text not null,
  phone text not null,
  email text not null default '',
  designation text not null default '',
  role text not null default 'employee' check (role in ('admin', 'manager', 'employee')),
  department_id text references departments(id) on delete set null,
  category_id text references categories(id) on delete set null,
  manager_id text references employees(id) on delete set null,
  shift_id text references shifts(id) on delete set null,
  pay_type text not null default 'monthly' check (pay_type in ('monthly', 'daily', 'hourly')),
  salary_template_id text references salary_templates(id) on delete set null,
  monthly_rate_paise bigint not null default 0,
  basic_pay_paise bigint not null default 0,
  daily_rate_paise bigint not null default 0,
  hourly_rate_paise bigint not null default 0,
  overtime_hourly_rate_paise bigint not null default 0,
  divisor_policy text not null default 'fixed_30',
  fixed_divisor int not null default 30,
  currency text not null default 'INR',
  joining_date date not null default current_date,
  effective_date date not null default current_date,
  is_archived boolean not null default false,
  archived_at timestamptz,
  avatar_color text not null default '#2563EB',
  access_active boolean not null default false,
  casual_leave_balance numeric(5,2) not null default 12.00,
  payroll_configured boolean not null default false,
  created_at timestamptz not null default now(),
  unique (org_id, phone),
  unique (org_id, code)
);
create index if not exists idx_employees_org_archived on employees(org_id, is_archived);

-- Roster assignments
create table if not exists roster_assignments (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references organizations(id) on delete cascade,
  employee_id text not null references employees(id) on delete cascade,
  date date not null,
  shift_id text references shifts(id) on delete set null,
  is_week_off boolean not null default false,
  published boolean not null default false,
  unique (org_id, employee_id, date)
);

-- Attendance day summary & punches
create table if not exists attendance_days (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  employee_id text not null references employees(id) on delete cascade,
  date date not null,
  status text not null check (status in ('present','absent','half_day','leave','week_off','holiday','not_marked')),
  shift_id text references shifts(id) on delete set null,
  worked_minutes int not null default 0 check (worked_minutes >= 0),
  break_minutes int not null default 0 check (break_minutes >= 0),
  late_minutes int not null default 0 check (late_minutes >= 0),
  early_minutes int not null default 0 check (early_minutes >= 0),
  overtime_minutes int not null default 0 check (overtime_minutes >= 0),
  is_late boolean not null default false,
  is_early boolean not null default false,
  is_not_marked_out boolean not null default false,
  is_paid_leave boolean not null default false,
  is_holiday boolean not null default false,
  is_week_off boolean not null default false,
  correction_history jsonb not null default '[]'::jsonb,
  unique (org_id, employee_id, date)
);
create index if not exists idx_att_days_org_date on attendance_days(org_id, date);

create table if not exists attendance_punches (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  employee_id text not null references employees(id) on delete cascade,
  attendance_day_id text not null references attendance_days(id) on delete cascade,
  in_time timestamptz not null,
  out_time timestamptz,
  in_location text,
  out_location text,
  duration_minutes int not null default 0 check (duration_minutes >= 0),
  source text not null default 'mobile',
  idempotency_key text,
  note text,
  unique (org_id, idempotency_key)
);

-- Field odometer trips
create table if not exists odometer_trips (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  employee_id text not null references employees(id) on delete cascade,
  date date not null,
  start_km numeric(10,2) not null check (start_km >= 0),
  end_km numeric(10,2) not null check (end_km >= start_km),
  distance_km numeric(10,2) generated always as (end_km - start_km) stored,
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- Payroll heads, incentives, payments, expenses, loans
create table if not exists payroll_heads (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  employee_id text not null references employees(id) on delete cascade,
  type text not null check (type in ('benefit', 'deduction')),
  name text not null,
  calc_mode text not null check (calc_mode in ('fixed', 'percentage')),
  amount_paise bigint not null default 0 check (amount_paise >= 0),
  percentage numeric(7,4) not null default 0 check (percentage >= 0),
  percentage_basis text not null default 'basic' check (percentage_basis in ('basic', 'gross', 'monthly_ctc')),
  basis_mode text not null default 'flat' check (basis_mode in ('on_attendance', 'flat')),
  applicable_months text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists incentives (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  employee_id text not null references employees(id) on delete cascade,
  date date not null,
  period_month text not null,
  amount_paise bigint not null check (amount_paise > 0),
  remark text not null default '',
  status text not null default 'Approved' check (status in ('Pending','Approved','Rejected')),
  created_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists salary_payments (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  employee_id text not null references employees(id) on delete cascade,
  period_month text not null,
  payment_date date not null,
  amount_paise bigint not null check (amount_paise > 0),
  status text not null check (status in ('Pending','Paid','Partially Paid')),
  remark text not null default '',
  created_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists loans (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  employee_id text not null references employees(id) on delete cascade,
  title text not null,
  mode text not null check (mode in ('one_time', 'emi')),
  requested_paise bigint not null check (requested_paise > 0),
  given_paise bigint not null check (given_paise >= 0),
  monthly_emi_paise bigint not null check (monthly_emi_paise > 0),
  start_month text not null,
  end_month text not null,
  details text not null default '',
  status text not null default 'active' check (status in ('active','closed','cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists loan_installments (
  id text primary key,
  loan_id text not null references loans(id) on delete cascade,
  period_month text not null,
  due_paise bigint not null check (due_paise > 0),
  deducted_paise bigint not null default 0 check (deducted_paise >= 0),
  status text not null default 'scheduled' check (status in ('scheduled','deducted','skipped')),
  deducted_at timestamptz,
  unique (loan_id, period_month)
);

create table if not exists expenses (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  employee_id text not null references employees(id) on delete cascade,
  date date not null,
  period_month text not null,
  title text not null,
  amount_paise bigint not null check (amount_paise > 0),
  receipt_ref text,
  status text not null default 'Pending' check (status in ('Pending','Approved','Rejected')),
  include_in_payroll boolean not null default false,
  reimbursed boolean not null default false,
  reimbursed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Immutable Payslip Versions
create table if not exists payslip_versions (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  employee_id text not null references employees(id) on delete cascade,
  period_month text not null,
  version int not null check (version >= 1),
  status text not null check (status in ('Draft','Issued','Reopened')),
  as_of_date date not null,
  snapshot_json jsonb not null,
  issued_at timestamptz,
  reopen_reason text,
  created_by text not null,
  created_at timestamptz not null default now(),
  unique (org_id, employee_id, period_month, version)
);

-- Tasks / Work & Requests
create table if not exists work_tasks (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  title text not null,
  description text not null default '',
  assignee_id text references employees(id) on delete set null,
  due_date date not null,
  status text not null default 'Open' check (status in ('Open','In Progress','Done')),
  meeting_date date,
  meeting_time text,
  meeting_url text check (meeting_url is null or meeting_url ~ '^https://meet\.google\.com/'),
  comments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists app_requests (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  employee_id text not null references employees(id) on delete cascade,
  type text not null check (type in ('leave','correction','expense')),
  date date not null,
  end_date date,
  title text not null,
  reason text not null default '',
  amount_paise bigint,
  requested_status text,
  requested_in text,
  requested_out text,
  status text not null default 'Pending' check (status in ('Pending','Approved','Rejected')),
  reviewer_id text references employees(id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  receipt_ref text,
  applied_once boolean not null default false,
  created_at timestamptz not null default now()
);

-- Exports & Audit Events
create table if not exists export_logs (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references organizations(id) on delete cascade,
  actor_id text not null,
  export_type text not null,
  format text not null check (format in ('pdf','xlsx')),
  filters_json jsonb not null default '{}'::jsonb,
  storage_path text,
  created_at timestamptz not null default now()
);

create table if not exists audit_events (
  id text primary key,
  org_id text not null references organizations(id) on delete cascade,
  actor_id text not null,
  actor_name text not null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  details text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists idx_audit_org_created on audit_events(org_id, created_at desc);

-- Row Level Security (enable on all tenant tables)
alter table organizations enable row level security;
alter table org_memberships enable row level security;
alter table employees enable row level security;
alter table attendance_days enable row level security;
alter table attendance_punches enable row level security;
alter table payroll_heads enable row level security;
alter table incentives enable row level security;
alter table salary_payments enable row level security;
alter table loans enable row level security;
alter table expenses enable row level security;
alter table payslip_versions enable row level security;
alter table app_requests enable row level security;
alter table audit_events enable row level security;

-- Helper policies (enforce strict org isolation via active membership)
create policy "org_member_select_employees" on employees
  for select using (
    exists (
      select 1 from org_memberships m
      where m.org_id = employees.org_id
        and m.user_id = auth.uid()
        and m.revoked_at is null
        and (m.role in ('admin', 'manager') or m.employee_id = employees.id)
    )
  );

create policy "self_or_admin_select_payslips" on payslip_versions
  for select using (
    exists (
      select 1 from org_memberships m
      where m.org_id = payslip_versions.org_id
        and m.user_id = auth.uid()
        and m.revoked_at is null
        and (m.role = 'admin' or m.payroll_grant = true or m.employee_id = payslip_versions.employee_id)
    )
  );
