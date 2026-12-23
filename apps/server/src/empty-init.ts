import type { DbContext } from './db.ts';

export const MAIN_ORG_ID = 'govyapar-main';

/**
 * Initializes a completely clean, empty GoVyapar workspace.
 * Zero example employees, clients, categories, departments, tasks, requests, loans, or logins.
 */
export function initEmptyWorkspace(ctx: DbContext, forceReset = false): void {
  const { db, transaction } = ctx;
  const existing = db.prepare('SELECT id FROM organizations WHERE id = ?').get(MAIN_ORG_ID);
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

    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO organizations (
        id, name, display_brand, address, timezone, currency, pay_cycle_day,
        divisor_policy, fixed_divisor, location_required, live_tracking_enabled,
        loans_enabled, meetings_enabled, grace_late_minutes, grace_early_minutes,
        auto_absent_after_minutes, overtime_eligible_after_minutes, demo_mode, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      MAIN_ORG_ID,
      'GoVyapar',
      'GoVyapar',
      '',
      'Asia/Kolkata',
      'INR',
      1,
      'fixed_30',
      30,
      0,
      0,
      1,
      0,
      15,
      15,
      720,
      30,
      0,
      now
    );
  });
}
