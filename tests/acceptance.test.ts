import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type http from 'node:http';
import ExcelJS from 'exceljs';
import { openDatabase } from '../apps/server/src/db.ts';
import { seedDatabase, FIXED_DEMO_DATE, FIXED_DEMO_MONTH } from '../apps/server/src/seed.ts';
import { createApiServer } from '../apps/server/src/app.ts';
import {
  amountInWordsINR,
  daysInMonth,
  formatDurationHHMM,
  formatINR,
  isValidMeetUrl,
  sanitizeSpreadsheetText,
} from '../packages/shared/src/index.ts';

let server: http.Server;
let baseUrl = '';
let adminToken = '';
let managerToken = '';
let empToken = '';
let otherOrgToken = '';

async function reqJson<T = Record<string, unknown>>(path: string, opts: RequestInit = {}, token = ''): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...((opts.headers as Record<string, string>) || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, { ...opts, headers });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

before(async () => {
  const ctx = openDatabase(':memory:');
  seedDatabase(ctx, true);
  server = createApiServer({ ctx, demoMode: true, enableTestLogins: true });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;

  adminToken = (await reqJson<{ token: string }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ demoRole: 'admin' }) })).data.token;
  managerToken = (await reqJson<{ token: string }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ demoRole: 'manager' }) })).data.token;
  empToken = (await reqJson<{ token: string }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ demoRole: 'employee' }) })).data.token;
  otherOrgToken = (await reqJson<{ token: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: 'other@othercorp.local', password: 'GoVyapar@2026' }),
  })).data.token;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('GoVyapar Acceptance & Security Suite', () => {
  test('1. Fixed clock 2026-12-23 exact synthetic org counts', async () => {
    const { status, data } = await reqJson<Record<string, number>>(`/api/dashboard/stats?date=${FIXED_DEMO_DATE}`, {}, adminToken);
    assert.equal(status, 200);
    assert.equal(data.totalRecords, 70);
    assert.equal(data.archived, 28);
    assert.equal(data.heads, 42);
    assert.equal(data.admin, 9);
    assert.equal(data.manager, 4);
    assert.equal(data.employee, 29);
    assert.equal(data.notMarked, 17);
    assert.equal(data.present, 13);
    assert.equal(data.absence, 12);
    assert.equal(data.leave, 0);
    assert.equal(data.late, 5);
    assert.equal(data.early, 5);
    assert.equal(data.notMarkedOut, 0);
  });

  test('2. Drill-down Present returns exactly 13 distinct people including Ravi Kumar', async () => {
    const { status, data } = await reqJson<{ count: number; rows: Array<{ employee: { id: string; fullName: string } }> }>(
      `/api/employees?date=${FIXED_DEMO_DATE}&bucket=present`, {}, adminToken
    );
    assert.equal(status, 200);
    assert.equal(data.count, 13);
    const ids = new Set(data.rows.map((r) => r.employee.id));
    assert.equal(ids.size, 13);
    assert.ok(ids.has('emp-ravi-014'));
  });

  test('3. Exact monthly salary arithmetic for Ravi Kumar through day 23', async () => {
    const { status, data } = await reqJson<{ calculation: Record<string, number | string> }>(
      `/api/employees/emp-ravi-014/salary?month=${FIXED_DEMO_MONTH}`, {}, adminToken
    );
    assert.equal(status, 200);
    const c = data.calculation;
    assert.equal(c.calendarPresentDays, 20); // 19 full + 1 half
    assert.equal(c.fullPresentDays, 19);
    assert.equal(c.halfDays, 1);
    assert.equal(c.paidLeaveDays, 1);
    assert.equal(c.weekOffs, 1);
    assert.equal(c.absentDays, 1);
    assert.equal(c.payableUnits, 21.5);
    assert.equal(c.divisorDays, 30);
    assert.equal(c.earnedBasePaise, 1791667);        // ₹17,916.67
    assert.equal(c.totalBenefitsPaise, 50000);       // ₹500.00
    assert.equal(c.totalIncentivePaise, 20000);      // ₹200.00
    assert.equal(c.overtimeMinutes, 120);            // 2 hours
    assert.equal(c.overtimeEarningsPaise, 40000);    // ₹400.00
    assert.equal(c.grossEarningsPaise, 1901667);     // ₹19,016.67
    assert.equal(c.totalDeductionsPaise, 12500);     // ₹125.00
    assert.equal(c.netSalaryPaise, 1889167);         // ₹18,891.67
    assert.equal(c.totalPaymentMadePaise, 1000000);  // ₹10,000.00 (Pending ₹3,000 excluded!)
    assert.equal(c.totalPendingPaymentsPaise, 300000);
    assert.equal(c.remainingBalancePaise, 889167);   // ₹8,891.67
  });

  test('4. Generate Payslip PDF twice yields identical snapshot & valid %PDF binary', async () => {
    const s1 = await reqJson<{ id: string; snapshotJson: { remainingBalancePaise: number; grossEarningsPaise: number } }>(
      '/api/employees/emp-ravi-014/payslips/generate',
      { method: 'POST', body: JSON.stringify({ month: FIXED_DEMO_MONTH }) },
      adminToken
    );
    const s2 = await reqJson<{ id: string; snapshotJson: { remainingBalancePaise: number; grossEarningsPaise: number } }>(
      '/api/employees/emp-ravi-014/payslips/generate',
      { method: 'POST', body: JSON.stringify({ month: FIXED_DEMO_MONTH }) },
      adminToken
    );
    assert.equal(s1.status, 200);
    assert.equal(s1.data.snapshotJson.grossEarningsPaise, 1901667);
    assert.equal(s2.data.snapshotJson.remainingBalancePaise, 889167);

    const pdfRes = await fetch(`${baseUrl}/api/payslips/${s1.data.id}/pdf`, { headers: { Authorization: `Bearer ${adminToken}` } });
    assert.equal(pdfRes.status, 200);
    const bytes = new Uint8Array(await pdfRes.arrayBuffer());
    assert.equal(String.fromCharCode(...bytes.slice(0, 5)), '%PDF-');
    assert.ok(bytes.length > 1500);
  });

  test('5. Monthly Attendance Report & Odometer Report PDFs generate cleanly', async () => {
    const attPdf = await fetch(`${baseUrl}/api/employees/emp-ravi-014/reports/monthly-attendance.pdf?month=${FIXED_DEMO_MONTH}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(attPdf.status, 200);
    const attBytes = new Uint8Array(await attPdf.arrayBuffer());
    assert.equal(String.fromCharCode(...attBytes.slice(0, 5)), '%PDF-');

    const odoPdf = await fetch(`${baseUrl}/api/employees/emp-ravi-014/reports/odometer.pdf?month=${FIXED_DEMO_MONTH}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(odoPdf.status, 200);
    const odoBytes = new Uint8Array(await odoPdf.arrayBuffer());
    assert.equal(String.fromCharCode(...odoBytes.slice(0, 5)), '%PDF-');
  });

  test('6. Excel Payslip Export: all 3 modes valid, 8-day weekly range rejected (400)', async () => {
    // Reject 8-day weekly range
    const bad = await reqJson('/api/exports/payslips-xlsx', {
      method: 'POST',
      body: JSON.stringify({ mode: 'weekly', startDate: '2026-12-16', endDate: '2026-12-23', employeeIds: ['emp-ravi-014'] }),
    }, adminToken);
    assert.equal(bad.status, 400);

    // Valid month mode XLSX reconciles to Ravi's ₹19,016.67 gross & ₹8,891.67 remaining!
    const ok = await fetch(`${baseUrl}/api/exports/payslips-xlsx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ mode: 'month', month: FIXED_DEMO_MONTH, employeeIds: ['emp-ravi-014'] }),
    });
    assert.equal(ok.status, 200);
    const buf = Buffer.from(await ok.arrayBuffer());
    assert.equal(buf[0], 0x50); // 'P' of PK zip
    assert.equal(buf[1], 0x4b); // 'K'

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet('Payslip Report')!;
    const row5 = ws.getRow(5);
    assert.equal(row5.getCell(1).value, 'Ravi Kumar');
    assert.equal(row5.getCell(32).value, 19016.67); // Gross Earnings
    assert.equal(row5.getCell(33).value, 18891.67); // Net Salary
    assert.equal(row5.getCell(35).value, 8891.67);  // Remaining Balance

    // Valid single_date mode
    const sd = await fetch(`${baseUrl}/api/exports/payslips-xlsx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ mode: 'single_date', date: '2026-12-23', employeeIds: ['emp-ravi-014'] }),
    });
    assert.equal(sd.status, 200);

    // Valid 7-day weekly mode
    const wk = await fetch(`${baseUrl}/api/exports/payslips-xlsx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ mode: 'weekly', startDate: '2026-12-17', endDate: '2026-12-23', employeeIds: ['emp-ravi-014'] }),
    });
    assert.equal(wk.status, 200);
  });

  test('7. RBAC & Cross-org isolation: employee cannot view coworker salary/payslip', async () => {
    const deny = await reqJson(`/api/employees/emp-001/salary?month=${FIXED_DEMO_MONTH}`, {}, empToken);
    assert.equal(deny.status, 403);
    const cross = await reqJson('/api/employees/emp-ravi-014', {}, otherOrgToken);
    assert.equal(cross.status, 404);
  });

  test('8. Punch duplicate & idempotency retry guards', async () => {
    // Punch OUT without open IN on Ravi (already closed on Dec 23) -> 409
    const badOut = await reqJson('/api/attendance/punch', {
      method: 'POST',
      body: JSON.stringify({ action: 'out', date: '2026-12-24', idempotencyKey: 'k-bad-out' }),
    }, empToken);
    assert.equal(badOut.status, 409);

    // Punch IN on 2026-12-24
    const p1 = await reqJson<{ duplicate: boolean }>('/api/attendance/punch', {
      method: 'POST',
      body: JSON.stringify({ action: 'in', date: '2026-12-24', idempotencyKey: 'k-in-1', timestamp: '2026-12-24T09:30:00+05:30' }),
    }, empToken);
    assert.equal(p1.status, 200);
    assert.equal(p1.data.duplicate, false);

    // Retry same idempotencyKey -> duplicate: true (safe offline retry!)
    const retry = await reqJson<{ duplicate: boolean }>('/api/attendance/punch', {
      method: 'POST',
      body: JSON.stringify({ action: 'in', date: '2026-12-24', idempotencyKey: 'k-in-1', timestamp: '2026-12-24T09:30:00+05:30' }),
    }, empToken);
    assert.equal(retry.status, 200);
    assert.equal(retry.data.duplicate, true);

    // Duplicate IN with new key while still open -> 409
    const dupIn = await reqJson('/api/attendance/punch', {
      method: 'POST',
      body: JSON.stringify({ action: 'in', date: '2026-12-24', idempotencyKey: 'k-in-2', timestamp: '2026-12-24T09:45:00+05:30' }),
    }, empToken);
    assert.equal(dupIn.status, 409);
  });

  test('9. Self-approval & double-approval guards', async () => {
    // Manager creates own leave request
    const created = await reqJson<{ id: string }>('/api/requests', {
      method: 'POST',
      body: JSON.stringify({ type: 'leave', date: '2026-12-29', title: 'Own Leave', reason: 'Test' }),
    }, managerToken);
    assert.equal(created.status, 201);

    // Manager tries to self-approve -> 403
    const selfRev = await reqJson(`/api/requests/${created.data.id}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'Approved' }),
    }, managerToken);
    assert.equal(selfRev.status, 403);

    // Admin approves once -> 200
    const admRev = await reqJson(`/api/requests/${created.data.id}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'Approved' }),
    }, adminToken);
    assert.equal(admRev.status, 200);

    // Second approval blocked -> 409
    const repeat = await reqJson(`/api/requests/${created.data.id}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'Approved' }),
    }, adminToken);
    assert.equal(repeat.status, 409);
  });

  test('10. Utility & Loan EMI capping checks', async () => {
    assert.equal(formatDurationHHMM(10387), '173:07');
    assert.equal(formatINR(1791667), '₹17,916.67');
    assert.equal(daysInMonth('2028-02'), 29); // leap year
    assert.equal(daysInMonth('2026-02'), 28);
    assert.equal(sanitizeSpreadsheetText('=SUM(A1)'), "'=SUM(A1)");
    assert.equal(isValidMeetUrl('https://meet.google.com/abc-defg-hij'), true);
    assert.equal(isValidMeetUrl('https://evil.meet.google.com.phish.test/x'), false);
    assert.ok(amountInWordsINR(889167).includes('Eight Thousand Eight Hundred Ninety One'));

    // Loan EMI capping verified on seeded Bhavna Sharma (₹10,000 over 3,500 EMI -> 3500, 3500, 3000)
    const sal = await reqJson<{ loans: Array<{ installments: Array<{ duePaise: number }> }> }>(
      '/api/employees/emp-021/salary?month=2026-12', {}, adminToken
    );
    assert.deepEqual(sal.data.loans[0].installments.map((x) => x.duePaise), [350000, 350000, 300000]);
  });
});
