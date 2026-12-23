import crypto from 'node:crypto';
import type { DbContext } from './db.ts';
import { format12Hour } from '../../../packages/shared/src/utils.ts';

export const DEMO_ORG_ID = 'govyapar-demo';
export const OTHER_ORG_ID = 'other-org-test';
export const FIXED_DEMO_DATE = '2026-12-23';
export const FIXED_DEMO_MONTH = '2026-12';
export const FIXED_DEMO_NOW = '2026-12-23T14:30:00+05:30';

export function hashPassword(password: string): string {
  const salt = 'govyapar_scrypt_v1';
  return crypto.scryptSync(password, salt, 32).toString('hex');
}

const AVATAR_COLORS = [
  '#2563EB', '#059669', '#D97706', '#7C3AED', '#DC2626',
  '#0891B2', '#4F46E5', '#EA580C', '#0D9488', '#BE185D',
];

const FIRST_NAMES = [
  'Aarav', 'Priya', 'Vikram', 'Ananya', 'Karthik', 'Sneha', 'Rohan', 'Divya', 'Suresh',
  'Meera', 'Arjun', 'Kavya', 'Nikhil', 'Pooja', 'Ravi', 'Deepika', 'Manoj', 'Swathi',
  'Harish', 'Nandini', 'Prasad', 'Bhavna', 'Venkat', 'Radhika', 'Gopal', 'Shilpa',
  'Ramesh', 'Lakshmi', 'Sanjay', 'Keerthi', 'Teja', 'Varun', 'Aishwarya', 'Kiran',
  'Mahesh', 'Padma', 'Naveen', 'Sailaja', 'Chandra', 'Revathi', 'Ajay', 'Sravani',
];

const LAST_NAMES = [
  'Reddy', 'Sharma', 'Nair', 'Patel', 'Rao', 'Iyer', 'Verma', 'Menon', 'Kumar',
  'Gupta', 'Naidu', 'Choudhary', 'Desai', 'Joshi', 'Kulkarni', 'Varma', 'Babu', 'Devi',
];

const ARCHIVED_NAMES = [
  'Mohan Das', 'Sita Ram', 'Pawan Kumar', 'Rekha Devi', 'Kishore Babu', 'Anitha Rao',
  'Dinesh Patel', 'Geetha Nair', 'Lokesh Sharma', 'Uma Mahesh', 'Sunil Verma', 'Vani Reddy',
  'Prakash Iyer', 'Hema Latha', 'Ashok Gupta', 'Sujatha Menon', 'Vijay Naidu', 'Latha Devi',
  'Rajesh Kumar', 'Shobha Rani', 'Girish Joshi', 'Aruna Sri', 'Balaji Rao', 'Kalyani Devi',
  'Naveen Babu', 'Vimala Rao', 'Srinivas Reddy', 'Padmaja Iyer',
];

export function seedDatabase(ctx: DbContext, forceReset = false): void {
  const { db, transaction } = ctx;
  const existing = db.prepare('SELECT id FROM organizations WHERE id = ?').get(DEMO_ORG_ID);
  if (existing && !forceReset) return;

  transaction(() => {
    if (forceReset) {
      const tables = [
        'export_tokens', 'audit_events', 'notifications', 'app_requests', 'work_tasks',
        'payslip_versions', 'expenses', 'loan_installments', 'loans', 'salary_payments',
        'incentives', 'payroll_heads', 'odometer_trips', 'roster_assignments',
        'attendance_punches', 'attendance_days', 'employees', 'salary_templates',
        'holidays', 'shifts', 'departments', 'categories', 'sessions', 'users', 'organizations',
      ];
      for (const t of tables) {
        db.exec(`DELETE FROM ${t}`);
      }
    }

    // 1. Primary Demo Organization (fixed clock 2026-12-23)
    db.prepare(`
      INSERT INTO organizations (
        id, name, display_brand, address, timezone, currency, pay_cycle_day,
        divisor_policy, fixed_divisor, location_required, live_tracking_enabled,
        loans_enabled, meetings_enabled, grace_late_minutes, grace_early_minutes,
        auto_absent_after_minutes, overtime_eligible_after_minutes, demo_mode, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      DEMO_ORG_ID,
      'GoVyapar Demo Pvt. Ltd.',
      'GoVyapar',
      'Plot 42, Jubilee Enclave, Hitech City, Hyderabad, Telangana 500081',
      'Asia/Kolkata',
      'INR',
      1,
      'fixed_30',
      30,
      0,
      0,
      1, // enabled in demo org for full Loan / EMI verification
      1,
      15,
      15,
      720,
      30,
      1,
      FIXED_DEMO_NOW
    );

    // 2. Second Isolated Organization (for cross-org security tests)
    db.prepare(`
      INSERT INTO organizations (
        id, name, display_brand, address, timezone, currency, pay_cycle_day,
        divisor_policy, fixed_divisor, demo_mode, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      OTHER_ORG_ID,
      'Other Isolated Corp',
      'OtherCorp',
      '99 Test Road, Bengaluru 560001',
      'Asia/Kolkata',
      'INR',
      1,
      'fixed_30',
      30,
      1,
      FIXED_DEMO_NOW
    );

    // Categories
    const categories = [
      { id: 'cat-field', name: 'Field Staff', color: '#2563EB', order: 1 },
      { id: 'cat-office', name: 'Office', color: '#059669', order: 2 },
      { id: 'cat-sales', name: 'Sales', color: '#D97706', order: 3 },
      { id: 'cat-ops', name: 'Operations', color: '#7C3AED', order: 4 },
      { id: 'cat-support', name: 'Support', color: '#0891B2', order: 5 },
    ];
    for (const c of categories) {
      db.prepare('INSERT INTO categories (id, org_id, name, color, sort_order) VALUES (?, ?, ?, ?, ?)').run(
        c.id, DEMO_ORG_ID, c.name, c.color, c.order
      );
    }

    // Departments
    const departments = [
      { id: 'dept-mgmt', name: 'Management' },
      { id: 'dept-sales', name: 'Sales & Marketing' },
      { id: 'dept-ops', name: 'Operations' },
      { id: 'dept-field', name: 'Field Service' },
      { id: 'dept-hr', name: 'HR & Finance' },
    ];
    for (const d of departments) {
      db.prepare('INSERT INTO departments (id, org_id, name) VALUES (?, ?, ?)').run(d.id, DEMO_ORG_ID, d.name);
    }

    // Shifts
    db.prepare(`
      INSERT INTO shifts (id, org_id, name, start_time, end_time, is_overnight, grace_late_minutes, grace_early_minutes, half_day_minutes, full_day_minutes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('shift-day', DEMO_ORG_ID, 'General Day Shift', '09:30', '18:30', 0, 15, 15, 240, 480);
    db.prepare(`
      INSERT INTO shifts (id, org_id, name, start_time, end_time, is_overnight, grace_late_minutes, grace_early_minutes, half_day_minutes, full_day_minutes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('shift-night', DEMO_ORG_ID, 'Overnight Shift', '22:00', '06:00', 1, 15, 15, 240, 480);

    // Holidays
    db.prepare('INSERT INTO holidays (id, org_id, date, name, is_paid) VALUES (?, ?, ?, ?, ?)').run(
      'hol-xmas-2026', DEMO_ORG_ID, '2026-12-25', 'Christmas Day', 1
    );
    db.prepare('INSERT INTO holidays (id, org_id, date, name, is_paid) VALUES (?, ?, ?, ?, ?)').run(
      'hol-newyear-2027', DEMO_ORG_ID, '2027-01-01', 'New Year Day', 1
    );

    // Salary Templates
    db.prepare(`
      INSERT INTO salary_templates (
        id, org_id, name, pay_type, monthly_ctc_paise, basic_pay_paise,
        daily_rate_paise, hourly_rate_paise, overtime_hourly_rate_paise,
        divisor_policy, fixed_divisor, paid_leave_allowed, paid_holidays_enabled,
        paid_week_off_enabled, extra_holiday_multiplier, extra_week_off_multiplier,
        overtime_eligible_after_minutes, effective_from
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'tpl-monthly-25k', DEMO_ORG_ID, 'Monthly Standard ₹25,000', 'monthly',
      2500000, 1500000, 83333, 10417, 20000, 'fixed_30', 30, 12, 1, 1, 1, 1, 30, '2026-01-01'
    );
    db.prepare(`
      INSERT INTO salary_templates (
        id, org_id, name, pay_type, monthly_ctc_paise, basic_pay_paise,
        daily_rate_paise, hourly_rate_paise, overtime_hourly_rate_paise,
        divisor_policy, fixed_divisor, paid_leave_allowed, paid_holidays_enabled,
        paid_week_off_enabled, extra_holiday_multiplier, extra_week_off_multiplier,
        overtime_eligible_after_minutes, effective_from
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'tpl-monthly-45k', DEMO_ORG_ID, 'Manager Monthly ₹45,000', 'monthly',
      4500000, 2700000, 150000, 18750, 25000, 'fixed_30', 30, 15, 1, 1, 1, 1, 30, '2026-01-01'
    );
    db.prepare(`
      INSERT INTO salary_templates (
        id, org_id, name, pay_type, monthly_ctc_paise, basic_pay_paise,
        daily_rate_paise, hourly_rate_paise, overtime_hourly_rate_paise,
        divisor_policy, fixed_divisor, paid_leave_allowed, paid_holidays_enabled,
        paid_week_off_enabled, extra_holiday_multiplier, extra_week_off_multiplier,
        overtime_eligible_after_minutes, effective_from
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'tpl-daily-800', DEMO_ORG_ID, 'Daily Field ₹800/day', 'daily',
      2400000, 2400000, 80000, 10000, 15000, 'fixed_30', 30, 0, 1, 0, 1, 1, 30, '2026-01-01'
    );
    db.prepare(`
      INSERT INTO salary_templates (
        id, org_id, name, pay_type, monthly_ctc_paise, basic_pay_paise,
        daily_rate_paise, hourly_rate_paise, overtime_hourly_rate_paise,
        divisor_policy, fixed_divisor, paid_leave_allowed, paid_holidays_enabled,
        paid_week_off_enabled, extra_holiday_multiplier, extra_week_off_multiplier,
        overtime_eligible_after_minutes, effective_from
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'tpl-hourly-200', DEMO_ORG_ID, 'Hourly Support ₹200/hr', 'hourly',
      3200000, 3200000, 160000, 20000, 25000, 'calendar_days', 31, 0, 0, 0, 1, 1, 30, '2026-01-01'
    );

    const insertEmp = db.prepare(`
      INSERT INTO employees (
        id, org_id, code, first_name, last_name, full_name, phone, email,
        designation, role, department_id, category_id, manager_id, shift_id,
        pay_type, salary_template_id, monthly_rate_paise, basic_pay_paise,
        daily_rate_paise, hourly_rate_paise, overtime_hourly_rate_paise,
        divisor_policy, fixed_divisor, currency, joining_date, effective_date,
        is_archived, archived_at, avatar_color, access_active, casual_leave_balance,
        payroll_configured, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertAtt = db.prepare(`
      INSERT INTO attendance_days (
        id, org_id, employee_id, date, status, shift_id,
        worked_minutes, break_minutes, late_minutes, early_minutes, overtime_minutes,
        is_late, is_early, is_not_marked_out, is_paid_leave, is_holiday, is_week_off,
        correction_history_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertPunch = db.prepare(`
      INSERT INTO attendance_punches (
        id, org_id, employee_id, attendance_day_id, in_time, out_time,
        in_location, out_location, duration_minutes, source, idempotency_key, note
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    // ------------------------------------------------------------------
    // Build EXACTLY 42 active employees:
    //   Indices 0..8   -> 9 admins
    //   Indices 9..12  -> 4 managers
    //   Indices 13..41 -> 29 employees (Index 13 is Ravi Kumar, exact acceptance employee!)
    //
    // Attendance on 2026-12-23 (42 active total):
    //   Present:    13 people  (indices: 0, 1, 2, 9, 10, 13, 14, 15, 16, 17, 18, 19, 20)
    //     Late (5):  indices 1, 14, 15, 16, 17
    //     Early (5): indices 2, 16, 17, 18, 19  (notice 16, 17 are BOTH Late & Early!)
    //   Absence:    12 people  (indices: 3, 4, 11, 21, 22, 23, 24, 25, 26, 27, 28, 29)
    //   Not marked: 17 people  (indices: 5, 6, 7, 8, 12, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41)
    //   Leave:      0 people
    //   NotMarkedOut: 0 people
    // Check: 13 + 12 + 17 = 42 active!
    // ------------------------------------------------------------------
    const presentSet = new Set([0, 1, 2, 9, 10, 13, 14, 15, 16, 17, 18, 19, 20]);
    const lateSet = new Set([1, 14, 15, 16, 17]);
    const earlySet = new Set([2, 16, 17, 18, 19]);
    const absenceSet = new Set([3, 4, 11, 21, 22, 23, 24, 25, 26, 27, 28, 29]);

    const activeIds: string[] = [];

    for (let i = 0; i < 42; i++) {
      const id = i === 13 ? 'emp-ravi-014' : `emp-${String(i + 1).padStart(3, '0')}`;
      activeIds.push(id);
      const code = `GV-${String(i + 1).padStart(4, '0')}`;

      const role: 'admin' | 'manager' | 'employee' =
        i < 9 ? 'admin' : i < 13 ? 'manager' : 'employee';

      let firstName = FIRST_NAMES[i % FIRST_NAMES.length];
      let lastName = LAST_NAMES[i % LAST_NAMES.length];
      let designation =
        role === 'admin' ? 'Administrator' : role === 'manager' ? 'Team Manager' : 'Field Executive';
      let catId = categories[i % categories.length].id;
      let deptId = departments[i % departments.length].id;
      let shiftId = 'shift-day';
      let payType: 'monthly' | 'daily' | 'hourly' = 'monthly';
      let tplId = role === 'employee' ? 'tpl-monthly-25k' : 'tpl-monthly-45k';
      let monthlyPaise = role === 'employee' ? 2500000 : 4500000;
      let basicPaise = role === 'employee' ? 1500000 : 2700000;
      let dailyPaise = role === 'employee' ? 83333 : 150000;
      let hourlyPaise = role === 'employee' ? 10417 : 18750;
      let otPaise = role === 'employee' ? 20000 : 25000;
      let joiningDate = '2025-04-01';
      let divisorPolicy = 'fixed_30';
      let fixedDivisor = 30;

      // Exact acceptance employee: Ravi Kumar
      if (i === 13) {
        firstName = 'Ravi';
        lastName = 'Kumar';
        designation = 'Senior Field Executive';
        catId = 'cat-field';
        deptId = 'dept-field';
        monthlyPaise = 2500000;
        basicPaise = 1500000;
        dailyPaise = 83333;
        hourlyPaise = 10417;
        otPaise = 20000; // ₹200/hr exact
      } else if (i === 0) {
        firstName = 'Aarav';
        lastName = 'Reddy';
        designation = 'Operations Director';
        deptId = 'dept-mgmt';
        catId = 'cat-office';
      } else if (i === 9) {
        firstName = 'Meera';
        lastName = 'Iyer';
        designation = 'Regional Manager';
        deptId = 'dept-sales';
        catId = 'cat-sales';
      } else if (i === 14) {
        // Telugu script name verification employee
        firstName = 'లక్ష్మీ';
        lastName = 'నారాయణ (Lakshmi)';
        designation = 'Field Associate';
        catId = 'cat-field';
      } else if (i === 15) {
        // Long name wrapping test employee
        firstName = 'Venkatasubramanian';
        lastName = 'Krishnamurthy';
        designation = 'Senior Operations Coordinator';
        catId = 'cat-ops';
      } else if (i === 16) {
        // Daily pay employee
        payType = 'daily';
        tplId = 'tpl-daily-800';
        monthlyPaise = 2400000;
        basicPaise = 2400000;
        dailyPaise = 80000;
        hourlyPaise = 10000;
        otPaise = 15000;
        designation = 'Delivery Specialist';
      } else if (i === 17) {
        // Hourly pay employee
        payType = 'hourly';
        tplId = 'tpl-hourly-200';
        monthlyPaise = 3200000;
        basicPaise = 3200000;
        dailyPaise = 160000;
        hourlyPaise = 20000;
        otPaise = 25000;
        divisorPolicy = 'calendar_days';
        fixedDivisor = 31;
        designation = 'Support Analyst';
        catId = 'cat-support';
      } else if (i === 18) {
        // Overnight shift employee
        shiftId = 'shift-night';
        designation = 'Night Shift Supervisor';
        catId = 'cat-ops';
      } else if (i === 19) {
        // Mid-month joiner
        joiningDate = '2026-12-10';
        designation = 'Junior Associate';
      } else if (i === 20) {
        // Employee with Loan / EMI example
        firstName = 'Bhavna';
        lastName = 'Sharma';
        designation = 'Account Executive';
        catId = 'cat-sales';
      }

      const fullName = `${firstName} ${lastName}`.trim();
      const phone = `+9198765${String(10000 + i).slice(-5)}`;
      const email = `emp${i + 1}@govyapar.local`;
      const managerId = role === 'employee' ? activeIds[9] : null;

      insertEmp.run(
        id, DEMO_ORG_ID, code, firstName, lastName, fullName, phone, email,
        designation, role, deptId, catId, managerId, shiftId,
        payType, tplId, monthlyPaise, basicPaise, dailyPaise, hourlyPaise, otPaise,
        divisorPolicy, fixedDivisor, 'INR', joiningDate, '2026-01-01',
        0, null, AVATAR_COLORS[i % AVATAR_COLORS.length], 1, 12,
        1, FIXED_DEMO_NOW
      );

      // Attendance for 2026-12-01 .. 2026-12-23
      if (i === 13) {
        // EXACT ACCEPTANCE FIXTURE for Ravi Kumar (23 days):
        //   19 full present days
        //   1 half day: 2026-12-14
        //   1 paid leave: 2026-12-16
        //   1 paid week off: 2026-12-20 (Sunday)
        //   1 absence: 2026-12-10
        //   Overtime: EXACTLY 120 minutes (2 hrs) total on 2026-12-23 via 2 punch pairs!
        for (let d = 1; d <= 23; d++) {
          const date = `2026-12-${String(d).padStart(2, '0')}`;
          const dayId = `att-${id}-${date}`;
          if (d === 20) {
            insertAtt.run(dayId, DEMO_ORG_ID, id, date, 'week_off', shiftId, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, '[]');
          } else if (d === 16) {
            insertAtt.run(dayId, DEMO_ORG_ID, id, date, 'leave', shiftId, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, '[]');
          } else if (d === 10) {
            insertAtt.run(dayId, DEMO_ORG_ID, id, date, 'absent', shiftId, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, '[]');
          } else if (d === 14) {
            insertAtt.run(dayId, DEMO_ORG_ID, id, date, 'half_day', shiftId, 240, 0, 0, 240, 0, 0, 1, 0, 0, 0, 0, '[]');
            insertPunch.run(
              `p-${id}-${date}-1`, DEMO_ORG_ID, id, dayId,
              `${date}T09:30:00+05:30`, `${date}T13:30:00+05:30`,
              'Hitech City Hub', 'Hitech City Hub', 240, 'seed', `seed-${id}-${date}-1`, 'Half day approved'
            );
          } else if (d === 23) {
            // 2 punch pairs on Dec 23 totaling 600 min (10 hrs -> 8h normal + 2h OT = 120 min)
            insertAtt.run(dayId, DEMO_ORG_ID, id, date, 'present', shiftId, 600, 30, 0, 0, 120, 0, 0, 0, 0, 0, 0, '[]');
            insertPunch.run(
              `p-${id}-${date}-1`, DEMO_ORG_ID, id, dayId,
              `${date}T09:00:00+05:30`, `${date}T13:00:00+05:30`,
              'Jubilee Enclave Office', 'Madhapur Client Site', 240, 'seed', `seed-${id}-${date}-1`, 'Morning shift'
            );
            insertPunch.run(
              `p-${id}-${date}-2`, DEMO_ORG_ID, id, dayId,
              `${date}T13:30:00+05:30`, `${date}T19:30:00+05:30`,
              'Madhapur Client Site', 'Jubilee Enclave Office', 360, 'seed', `seed-${id}-${date}-2`, 'Afternoon + 2h approved OT'
            );
          } else {
            insertAtt.run(dayId, DEMO_ORG_ID, id, date, 'present', shiftId, 540, 30, 0, 0, 0, 0, 0, 0, 0, 0, 0, '[]');
            insertPunch.run(
              `p-${id}-${date}-1`, DEMO_ORG_ID, id, dayId,
              `${date}T09:30:00+05:30`, `${date}T18:30:00+05:30`,
              'Hitech City Office', 'Hitech City Office', 540, 'seed', `seed-${id}-${date}-1`, ''
            );
          }
        }
      } else {
        // Seed prior days 1..22 for other employees
        for (let d = 1; d <= 22; d++) {
          const date = `2026-12-${String(d).padStart(2, '0')}`;
          if (date < joiningDate) continue;
          const dayId = `att-${id}-${date}`;
          const dow = new Date(Date.UTC(2026, 11, d)).getUTCDay();
          if (dow === 0) {
            insertAtt.run(dayId, DEMO_ORG_ID, id, date, 'week_off', shiftId, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, '[]');
          } else if (d === 18 && i === 15) {
            // Prior day Not Marked Out example (does NOT affect Dec 23 count!)
            insertAtt.run(dayId, DEMO_ORG_ID, id, date, 'present', shiftId, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, '[]');
            insertPunch.run(
              `p-${id}-${date}-1`, DEMO_ORG_ID, id, dayId,
              `${date}T09:40:00+05:30`, null,
              'Site B Gate', null, 0, 'seed', `seed-${id}-${date}-1`, 'Missing out punch'
            );
          } else if ((d + i) % 17 === 0) {
            insertAtt.run(dayId, DEMO_ORG_ID, id, date, 'absent', shiftId, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, '[]');
          } else if ((d + i) % 13 === 0) {
            insertAtt.run(dayId, DEMO_ORG_ID, id, date, 'leave', shiftId, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, '[]');
          } else if ((d + i) % 19 === 0) {
            insertAtt.run(dayId, DEMO_ORG_ID, id, date, 'half_day', shiftId, 240, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, '[]');
            insertPunch.run(
              `p-${id}-${date}-1`, DEMO_ORG_ID, id, dayId,
              `${date}T09:30:00+05:30`, `${date}T13:30:00+05:30`,
              'Main Office', 'Main Office', 240, 'seed', `seed-${id}-${date}-1`, ''
            );
          } else {
            const isOvernight = shiftId === 'shift-night';
            insertAtt.run(dayId, DEMO_ORG_ID, id, date, 'present', shiftId, 540, 30, 0, 0, 0, 0, 0, 0, 0, 0, 0, '[]');
            insertPunch.run(
              `p-${id}-${date}-1`, DEMO_ORG_ID, id, dayId,
              isOvernight ? `${date}T22:00:00+05:30` : `${date}T09:30:00+05:30`,
              isOvernight ? `2026-12-${String(d + 1).padStart(2, '0')}T06:00:00+05:30` : `${date}T18:30:00+05:30`,
              isOvernight ? 'Warehouse Gate' : 'Main Office',
              isOvernight ? 'Warehouse Gate' : 'Main Office',
              isOvernight ? 480 : 540,
              'seed', `seed-${id}-${date}-1`, isOvernight ? 'Overnight shift' : ''
            );
          }
        }

        // Fixed date 2026-12-23 exact status assignment
        const date = FIXED_DEMO_DATE;
        const dayId = `att-${id}-${date}`;
        if (presentSet.has(i)) {
          const isLate = lateSet.has(i);
          const isEarly = earlySet.has(i);
          const inTime = isLate ? `${date}T10:12:00+05:30` : `${date}T09:26:00+05:30`;
          const outTime = isEarly ? `${date}T17:45:00+05:30` : `${date}T18:32:00+05:30`;
          const workedMin = (isEarly ? 17 * 60 + 45 : 18 * 60 + 32) - (isLate ? 10 * 60 + 12 : 9 * 60 + 26);
          insertAtt.run(
            dayId, DEMO_ORG_ID, id, date, 'present', shiftId,
            workedMin, 0, isLate ? 42 : 0, isEarly ? 45 : 0, 0,
            isLate ? 1 : 0, isEarly ? 1 : 0, 0, 0, 0, 0, '[]'
          );
          insertPunch.run(
            `p-${id}-${date}-1`, DEMO_ORG_ID, id, dayId,
            inTime, outTime,
            'Jubilee Enclave Office', 'Jubilee Enclave Office',
            workedMin, 'seed', `seed-${id}-${date}-1`,
            isLate && isEarly ? 'Late IN & Early OUT' : isLate ? 'Late arrival' : isEarly ? 'Early departure' : ''
          );
        } else if (absenceSet.has(i)) {
          insertAtt.run(dayId, DEMO_ORG_ID, id, date, 'absent', shiftId, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, '[]');
        } else {
          // Not marked (17 people)
          insertAtt.run(dayId, DEMO_ORG_ID, id, date, 'not_marked', shiftId, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, '[]');
        }
      }
    }

    // ------------------------------------------------------------------
    // 28 Archived employees (42 active + 28 archived = 70 total records)
    // ------------------------------------------------------------------
    for (let j = 0; j < 28; j++) {
      const idx = 42 + j;
      const id = `emp-arch-${String(j + 1).padStart(3, '0')}`;
      const code = `GV-${String(idx + 1).padStart(4, '0')}`;
      const parts = ARCHIVED_NAMES[j].split(' ');
      insertEmp.run(
        id, DEMO_ORG_ID, code, parts[0], parts.slice(1).join(' '), ARCHIVED_NAMES[j],
        `+9198766${String(10000 + j).slice(-5)}`, `archived${j + 1}@govyapar.local`,
        'Former Executive', 'employee', 'dept-ops', 'cat-ops', null, 'shift-day',
        'monthly', 'tpl-monthly-25k', 2500000, 1500000, 83333, 10417, 20000,
        'fixed_30', 30, 'INR', '2024-02-01', '2024-02-01',
        1, '2026-10-31T18:00:00+05:30', '#64748B', 0, 0, 1, FIXED_DEMO_NOW
      );
    }

    // ------------------------------------------------------------------
    // Ravi Kumar exact payroll heads, incentive, payments & odometer trips
    // ------------------------------------------------------------------
    // Benefit: ₹500 flat
    db.prepare(`
      INSERT INTO payroll_heads (id, org_id, employee_id, type, name, calc_mode, amount_paise, percentage, percentage_basis, basis_mode, applicable_months_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('head-ravi-ben-1', DEMO_ORG_ID, 'emp-ravi-014', 'benefit', 'Travel Allowance', 'fixed', 50000, 0, 'basic', 'flat', JSON.stringify([FIXED_DEMO_MONTH]), FIXED_DEMO_NOW);

    // Deduction: ₹125 flat
    db.prepare(`
      INSERT INTO payroll_heads (id, org_id, employee_id, type, name, calc_mode, amount_paise, percentage, percentage_basis, basis_mode, applicable_months_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('head-ravi-ded-1', DEMO_ORG_ID, 'emp-ravi-014', 'deduction', 'Uniform Recovery', 'fixed', 12500, 0, 'basic', 'flat', JSON.stringify([FIXED_DEMO_MONTH]), FIXED_DEMO_NOW);

    // Incentive: ₹200 approved
    db.prepare(`
      INSERT INTO incentives (id, org_id, employee_id, date, period_month, amount_paise, remark, status, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('inc-ravi-1', DEMO_ORG_ID, 'emp-ravi-014', '2026-12-21', FIXED_DEMO_MONTH, 20000, 'Customer satisfaction bonus', 'Approved', 'emp-001', FIXED_DEMO_NOW);

    // Payment Made: ₹10,000 Paid
    db.prepare(`
      INSERT INTO salary_payments (id, org_id, employee_id, period_month, payment_date, amount_paise, status, remark, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('pay-ravi-1', DEMO_ORG_ID, 'emp-ravi-014', FIXED_DEMO_MONTH, '2026-12-18', 1000000, 'Paid', 'Mid-month advance transfer', 'emp-001', FIXED_DEMO_NOW);

    // Pending payment: ₹3,000 Pending (must NOT reduce remaining balance!)
    db.prepare(`
      INSERT INTO salary_payments (id, org_id, employee_id, period_month, payment_date, amount_paise, status, remark, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('pay-ravi-2', DEMO_ORG_ID, 'emp-ravi-014', FIXED_DEMO_MONTH, '2026-12-28', 300000, 'Pending', 'Planned settlement tranche', 'emp-001', FIXED_DEMO_NOW);

    // Odometer trips for Ravi Kumar
    db.prepare(`
      INSERT INTO odometer_trips (id, org_id, employee_id, date, start_km, end_km, distance_km, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('trip-ravi-1', DEMO_ORG_ID, 'emp-ravi-014', '2026-12-22', 14210, 14258, 48, 'Madhapur to Gachibowli client visits', FIXED_DEMO_NOW);
    db.prepare(`
      INSERT INTO odometer_trips (id, org_id, employee_id, date, start_km, end_km, distance_km, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('trip-ravi-2', DEMO_ORG_ID, 'emp-ravi-014', '2026-12-23', 14258, 14292, 34, 'Kondapur branch inspection', FIXED_DEMO_NOW);

    // Expense for Ravi (approved, separate reimbursement — does NOT alter Ravi's exact remaining balance ₹8,891.67)
    db.prepare(`
      INSERT INTO expenses (id, org_id, employee_id, date, period_month, title, amount_paise, receipt_note, status, include_in_payroll, reimbursed, reimbursed_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('exp-ravi-1', DEMO_ORG_ID, 'emp-ravi-014', '2026-12-19', FIXED_DEMO_MONTH, 'Fuel Receipt - Dec 19', 45000, 'Receipt #FL-204', 'Approved', 0, 0, null, FIXED_DEMO_NOW);

    // Loan / EMI example for Bhavna Sharma (emp-021) — ₹10,000 over 3 months: 3500, 3500, 3000 capped!
    db.prepare(`
      INSERT INTO loans (id, org_id, employee_id, title, mode, requested_paise, given_paise, monthly_emi_paise, start_month, end_month, details, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('loan-bhavna-1', DEMO_ORG_ID, 'emp-021', 'Two-Wheeler Repair Advance', 'emi', 1000000, 1000000, 350000, '2026-12', '2027-02', 'Final installment capped at remaining ₹3,000.00', 'active', FIXED_DEMO_NOW);
    db.prepare(`INSERT INTO loan_installments (id, loan_id, period_month, due_paise, deducted_paise, status, deducted_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).run('inst-b-1', 'loan-bhavna-1', '2026-12', 350000, 0, 'scheduled', null);
    db.prepare(`INSERT INTO loan_installments (id, loan_id, period_month, due_paise, deducted_paise, status, deducted_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).run('inst-b-2', 'loan-bhavna-1', '2027-01', 350000, 0, 'scheduled', null);
    db.prepare(`INSERT INTO loan_installments (id, loan_id, period_month, due_paise, deducted_paise, status, deducted_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).run('inst-b-3', 'loan-bhavna-1', '2027-02', 300000, 0, 'scheduled', null);

    // Work Tasks (with one optional Google Meet link on exact meet.google.com host)
    db.prepare(`
      INSERT INTO work_tasks (id, org_id, title, description, assignee_id, due_date, status, meeting_date, meeting_time, meeting_url, comments_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'task-1', DEMO_ORG_ID, 'December Retail Stock Audit',
      'Complete SKU verification across Jubilee Hills and Kondapur outlets.',
      'emp-ravi-014', '2026-12-26', 'In Progress', null, null, null,
      JSON.stringify([{ id: 'c1', by: 'Meera Iyer', at: FIXED_DEMO_NOW, text: 'Please attach photo counts for aisle 4.' }]),
      FIXED_DEMO_NOW
    );
    db.prepare(`
      INSERT INTO work_tasks (id, org_id, title, description, assignee_id, due_date, status, meeting_date, meeting_time, meeting_url, comments_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'task-2', DEMO_ORG_ID, 'Weekly Payroll Readiness Sync',
      'Review attendance anomalies and approve pending overtime before month close.',
      'emp-010', '2026-12-24', 'Open', '2026-12-24', '11:00', 'https://meet.google.com/abc-defg-hij',
      '[]', FIXED_DEMO_NOW
    );

    // Requests (Pending Leave, Pending Correction, Pending Expense, Rejected Leave)
    db.prepare(`
      INSERT INTO app_requests (id, org_id, employee_id, type, date, end_date, title, reason, status, applied_once, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('req-1', DEMO_ORG_ID, 'emp-015', 'leave', '2026-12-29', '2026-12-30', 'Casual Leave Request', 'Family function in Vijayawada', 'Pending', 0, FIXED_DEMO_NOW);
    db.prepare(`
      INSERT INTO app_requests (id, org_id, employee_id, type, date, title, reason, requested_status, requested_in, requested_out, status, applied_once, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('req-2', DEMO_ORG_ID, 'emp-016', 'correction', '2026-12-18', 'Missing Out Punch Correction', 'Battery died during site checkout', 'present', '09:40', '18:30', 'Pending', 0, FIXED_DEMO_NOW);
    db.prepare(`
      INSERT INTO app_requests (id, org_id, employee_id, type, date, title, reason, amount_paise, status, applied_once, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('req-3', DEMO_ORG_ID, 'emp-021', 'expense', '2026-12-20', 'Client Lunch Reimbursement', 'Quarterly renewal discussion', 125000, 'Pending', 0, FIXED_DEMO_NOW);
    db.prepare(`
      INSERT INTO app_requests (id, org_id, employee_id, type, date, title, reason, status, reviewer_id, reviewed_at, review_note, applied_once, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('req-4', DEMO_ORG_ID, 'emp-017', 'leave', '2026-12-11', 'Urgent Personal Leave', 'Overlap with audit window', 'Rejected', 'emp-001', FIXED_DEMO_NOW, 'Coverage unavailable on Dec 11', 0, FIXED_DEMO_NOW);

    // Local Test Users (1 admin, 1 manager, 1 employee — Ravi, plus 1 user in OTHER_ORG_ID)
    const demoPass = hashPassword('GoVyapar@2026');
    const insertUser = db.prepare(`
      INSERT INTO users (id, org_id, employee_id, email, phone, password_hash, role, payroll_grant, export_grant, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertUser.run('usr-admin', DEMO_ORG_ID, 'emp-001', 'admin@govyapar.local', '+919876510000', demoPass, 'admin', 1, 1, FIXED_DEMO_NOW);
    insertUser.run('usr-manager', DEMO_ORG_ID, 'emp-010', 'manager@govyapar.local', '+919876510009', demoPass, 'manager', 1, 0, FIXED_DEMO_NOW);
    insertUser.run('usr-employee', DEMO_ORG_ID, 'emp-ravi-014', 'ravi@govyapar.local', '+919876510013', demoPass, 'employee', 0, 0, FIXED_DEMO_NOW);
    insertUser.run('usr-other-emp', OTHER_ORG_ID, 'other-emp-1', 'other@othercorp.local', '+919999900001', demoPass, 'employee', 0, 0, FIXED_DEMO_NOW);

    // Seed an employee inside OTHER_ORG_ID to test cross-org isolation
    db.prepare(`
      INSERT INTO employees (
        id, org_id, code, first_name, last_name, full_name, phone, email, designation, role,
        pay_type, monthly_rate_paise, basic_pay_paise, joining_date, effective_date,
        is_archived, avatar_color, access_active, payroll_configured, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'other-emp-1', OTHER_ORG_ID, 'OC-0001', 'Other', 'User', 'Other User',
      '+919999900001', 'other@othercorp.local', 'Staff', 'employee',
      'monthly', 3000000, 1800000, '2026-01-01', '2026-01-01',
      0, '#DC2626', 1, 1, FIXED_DEMO_NOW
    );

    // Notification
    db.prepare(`
      INSERT INTO notifications (id, org_id, user_id, title, body, deep_link, read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'notif-1', DEMO_ORG_ID, 'usr-admin', '3 Pending Approvals',
      'Leave, missing out-punch correction and expense requests awaiting review.',
      '/requests', 0, FIXED_DEMO_NOW
    );

    // Audit seed marker
    db.prepare(`
      INSERT INTO audit_events (id, org_id, actor_id, actor_name, action, entity_type, entity_id, details, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'aud-seed-1', DEMO_ORG_ID, 'system', 'GoVyapar Seed', 'seed.initialized', 'organization', DEMO_ORG_ID,
      `Initialized synthetic demo org (70 total: 42 active, 28 archived) at fixed clock ${FIXED_DEMO_DATE}`,
      FIXED_DEMO_NOW
    );

    // Suppress unused helper lint
    void format12Hour;
  });
}
