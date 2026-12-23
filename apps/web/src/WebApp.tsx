import React, { useEffect, useState } from 'react';
import {
  Briefcase, Calendar, ClipboardList, Clock, Download, FileBarChart2,
  FileSpreadsheet, MapPin, Plus, Search, Settings, Smartphone, Users, Wallet, X,
} from 'lucide-react';
import {
  formatDateShort, formatDurationHHMM, formatINR, getInitials,
  type AppRequest, type Category, type DailyEmployeeRow, type DashboardStats,
  type Department, type Employee, type Organization, type Role, type SalaryCalculationResult,
  type SalaryTemplate, type Shift, type WorkTask,
} from '@govyapar/shared';
import { downloadFile, getWebToken, setWebToken, webApi } from './api';
import { PayslipExportModal } from './components/PayslipExportModal';
import { EmployeeSheet } from '../../mobile/src/components/EmployeeSheet';
import { EmployeeEditor } from '../../mobile/src/components/EmployeeEditor';

type Section =
  | 'attendances'
  | 'category'
  | 'requests'
  | 'payslips'
  | 'incentives'
  | 'templates'
  | 'live_tracking'
  | 'works'
  | 'reports'
  | 'roster'
  | 'settings';

interface MetaData {
  org: Organization;
  fixedDate: string;
  fixedMonth: string;
  categories: Category[];
  departments: Department[];
  shifts: Shift[];
  salaryTemplates: SalaryTemplate[];
}

const ATTENDANCE_REPORT_CARDS = [
  { key: 'daywise', title: 'Daywise Attendance Report', desc: 'Daily IN, OUT, status and worked duration summary across staff.' },
  { key: 'multi_punch', title: 'Daywise Attendance Report with multiple Punch in/out', desc: 'Includes every punch session count for shift and break verification.' },
  { key: 'overall', title: 'Overall Attendance Report', desc: 'Consolidated period matrix for present, absent, leave and half days.' },
  { key: 'detailed', title: 'Detailed Attendance Report', desc: 'Granular shift timing, grace minutes, late and early flags per employee.' },
  { key: 'working_hours', title: 'Working Hours Report', desc: 'Total worked hours in HH:MM format without 24-hour wrapping.' },
  { key: 'overtime', title: 'Overtime Hours Report', desc: 'Eligible approved overtime minutes and configured hourly rates.' },
];

export function WebApp({ onSwitchMobile }: { onSwitchMobile?: () => void } = {}) {
  const [session, setSession] = useState<{ token: string; employeeId?: string; fullName: string; role: string; email: string; payrollGrant?: boolean; noAuth?: boolean } | null>(null);
  const [booting, setBooting] = useState(true);
  const [section, setSection] = useState<Section>('attendances');
  const [meta, setMeta] = useState<MetaData | null>(null);
  const [date, setDate] = useState('2026-12-23');
  const [month, setMonth] = useState('2026-12');
  const [categoryId, setCategoryId] = useState('');
  const [search, setSearch] = useState('');
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [rows, setRows] = useState<DailyEmployeeRow[]>([]);
  const [payrollRows, setPayrollRows] = useState<Array<{ employee: Employee; calculation: SalaryCalculationResult }>>([]);
  const [requests, setRequests] = useState<AppRequest[]>([]);
  const [tasks, setTasks] = useState<WorkTask[]>([]);
  const [incentives, setIncentives] = useState<Array<Record<string, unknown>>>([]);
  const [reportTab, setReportTab] = useState<'attendance' | 'field' | 'finance' | 'hr'>('attendance');

  const [statModal, setStatModal] = useState<{ key: string; title: string; items: DailyEmployeeRow[] } | null>(null);
  const [statSearch, setStatSearch] = useState('');
  const [showExportModal, setShowExportModal] = useState(false);
  const [selectedEmpIds, setSelectedEmpIds] = useState<Set<string>>(new Set());
  const [detailEmp, setDetailEmp] = useState<Employee | null>(null);
  const [editingEmp, setEditingEmp] = useState<Employee | 'new' | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (m: string) => {
    setToast(m);
    setTimeout(() => setToast((c) => (c === m ? null : c)), 3000);
  };

  useEffect(() => {
    webApi<{ token: string; employeeId?: string; fullName: string; role: string; email: string; payrollGrant?: boolean; noAuth?: boolean; defaultDate: string; defaultMonth: string }>('/api/auth/me')
      .then((s) => { setSession(s); setDate(s.defaultDate); setMonth(s.defaultMonth); })
      .catch(() => setWebToken(null))
      .finally(() => setBooting(false));
  }, []);

  const loadAll = async () => {
    if (!session) return;
    const m = await webApi<MetaData>('/api/meta');
    setMeta(m);
    const s = await webApi<DashboardStats>(`/api/dashboard/stats?date=${date}${categoryId ? `&categoryId=${categoryId}` : ''}`);
    setStats(s);
    const list = await webApi<{ rows: DailyEmployeeRow[] }>(`/api/employees?date=${date}${categoryId ? `&categoryId=${categoryId}` : ''}${search ? `&search=${encodeURIComponent(search)}` : ''}`);
    setRows(list.rows);
    if (section === 'payslips') {
      const p = await webApi<{ rows: Array<{ employee: Employee; calculation: SalaryCalculationResult }> }>(`/api/payroll/list?month=${month}${categoryId ? `&categoryId=${categoryId}` : ''}${search ? `&search=${encodeURIComponent(search)}` : ''}`);
      setPayrollRows(p.rows);
    }
    if (section === 'requests') setRequests(await webApi<AppRequest[]>('/api/requests'));
    if (section === 'works') setTasks(await webApi<WorkTask[]>('/api/work'));
    if (section === 'incentives') setIncentives(await webApi<Array<Record<string, unknown>>>(`/api/payroll/incentives?month=${month}`));
  };

  useEffect(() => { loadAll(); }, [session, section, date, month, categoryId, search]);

  const handleDemoAdminLogin = async () => {
    const s = await webApi<{ token: string; fullName: string; role: string; email: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ demoRole: 'admin' }),
    });
    setWebToken(s.token);
    setSession(s);
  };

  const openStatDialog = async (key: string, title: string) => {
    const res = await webApi<{ rows: DailyEmployeeRow[] }>(`/api/employees?date=${date}&bucket=${key}${categoryId ? `&categoryId=${categoryId}` : ''}`);
    setStatSearch('');
    setStatModal({ key, title, items: res.rows });
  };

  const openEmployeeDetail = (emp: Employee) => {
    setDetailEmp(emp);
  };

  const handleInlineCategoryChange = async (empId: string, newCatId: string) => {
    await webApi(`/api/employees/${empId}`, {
      method: 'PATCH',
      body: JSON.stringify({ categoryId: newCatId || null }),
    });
    showToast('Category updated');
    loadAll();
  };

  if (booting) return <div style={{ padding: 40, textAlign: 'center' }}>Loading GoVyapar Admin…</div>;

  if (!session) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg, #0F172A 0%, #103D68 100%)', padding: 20 }}>
        <div className="w-card" style={{ width: '100%', maxWidth: 400, padding: 28, textAlign: 'center' }}>
          <div className="gv-mark" style={{ width: 52, height: 52, fontSize: 20, marginBottom: 12 }}>GV</div>
          <h1 style={{ margin: '0 0 6px', fontSize: 22 }}>GoVyapar</h1>
          <p style={{ margin: '0 0 20px', color: '#64748B' }}>Desktop Administration Console</p>
          <button className="w-btn w-btn-primary" style={{ width: '100%', justifyContent: 'center', height: 42 }} onClick={handleDemoAdminLogin}>
            Sign In as Demo Admin
          </button>
          <p style={{ marginTop: 14, fontSize: 11.5, color: '#64748B' }}>Shares the exact same backend, database, employees and calculations as the GoVyapar mobile app.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="web-shell">
      {/* Near-black Top Bar */}
      <header className="web-topbar">
        <div className="web-brand">
          <span className="gv-mark">GV</span>
          <span>GoVyapar</span>
        </div>
        <div style={{ position: 'relative', flex: 1, maxWidth: 440, display: 'flex', alignItems: 'center' }}>
          <Search size={15} color="#94A3B8" style={{ position: 'absolute', left: 10 }} />
          <input
            className="web-global-search"
            placeholder="Global search employees, code or phone…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12.5 }}>
          {onSwitchMobile && (
            <button className="w-btn" style={{ height: 30, fontSize: 11.5, background: '#2264EC', color: '#FFF', borderColor: '#2264EC' }} onClick={onSwitchMobile}>
              <Smartphone size={13} /> Mobile View
            </button>
          )}
          {!session.noAuth && (
            <>
              <span>{session.fullName}</span>
              <button className="w-btn" style={{ height: 30, fontSize: 11.5 }} onClick={async () => { try { await webApi('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ } setWebToken(null); setSession(null); }}>Sign out</button>
            </>
          )}
        </div>
      </header>

      <div className="web-body">
        {/* Dark Sidebar (exact required order) */}
        <aside className="web-sidebar">
          <div className="web-org-pill">{meta?.org.name || 'GoVyapar'}</div>

          <div className="nav-group-label">Employees</div>
          <button className={`side-btn side-sub ${section === 'attendances' ? 'active' : ''}`} onClick={() => setSection('attendances')}>
            <Users size={15} /> Attendances
          </button>
          <button className={`side-btn side-sub ${section === 'category' ? 'active' : ''}`} onClick={() => setSection('category')}>
            <Users size={15} /> Category
          </button>

          <button className={`side-btn ${section === 'requests' ? 'active' : ''}`} onClick={() => setSection('requests')} style={{ marginTop: 6 }}>
            <ClipboardList size={15} /> Requests
          </button>

          <div className="nav-group-label">Payroll</div>
          <button className={`side-btn side-sub ${section === 'payslips' ? 'active' : ''}`} onClick={() => setSection('payslips')}>
            <Wallet size={15} /> Payslips
          </button>
          <button className={`side-btn side-sub ${section === 'incentives' ? 'active' : ''}`} onClick={() => setSection('incentives')}>
            <Wallet size={15} /> Incentives
          </button>
          <button className={`side-btn side-sub ${section === 'templates' ? 'active' : ''}`} onClick={() => setSection('templates')}>
            <Wallet size={15} /> Templates
          </button>

          <button className={`side-btn ${section === 'live_tracking' ? 'active' : ''}`} onClick={() => setSection('live_tracking')} style={{ marginTop: 6 }}>
            <MapPin size={15} /> Live Tracking (Beta)
          </button>
          <button className={`side-btn ${section === 'works' ? 'active' : ''}`} onClick={() => setSection('works')}>
            <Briefcase size={15} /> Works (Beta)
          </button>
          <button className={`side-btn ${section === 'reports' ? 'active' : ''}`} onClick={() => setSection('reports')}>
            <FileBarChart2 size={15} /> Reports
          </button>
          <button className={`side-btn ${section === 'roster' ? 'active' : ''}`} onClick={() => setSection('roster')}>
            <Calendar size={15} /> Monthly Roster
          </button>

          <div style={{ marginTop: 'auto' }}>
            <button className={`side-btn ${section === 'settings' ? 'active' : ''}`} onClick={() => setSection('settings')}>
              <Settings size={15} /> Settings
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="web-main">
          {/* ── EMPLOYEES -> ATTENDANCES ── */}
          {section === 'attendances' && (
            <>
              <div className="page-head">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <h1>Good afternoon, {session.fullName.split(' ')[0]}</h1>
                    <span className="live-pill"><span className="live-dot" /> Live</span>
                  </div>
                  <div style={{ color: '#64748B', fontSize: 12.5, marginTop: 2 }}>{meta?.org.name} · {formatDateShort(date)}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input className="w-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                  <button className="w-btn" onClick={() => setSection('live_tracking')}>Live View</button>
                  <button className="w-btn w-btn-primary" onClick={() => setEditingEmp('new')}><Plus size={14} /> Add employee</button>
                </div>
              </div>

              {/* Horizontal Stats Card (Row 1 = 6 items, Row 2 = 5 items) */}
              <div className="w-card">
                <div className="stats-row-6">
                  {[
                    { k: 'present', l: 'Present', v: stats?.present ?? 0, c: '#16A34A' },
                    { k: 'absence', l: 'Absent', v: stats?.absence ?? 0, c: '#DC2626' },
                    { k: 'not_marked', l: 'Not Marked', v: stats?.notMarked ?? 0, c: '#6B7280' },
                    { k: 'late', l: 'Late', v: stats?.late ?? 0, c: '#D97706' },
                    { k: 'leave', l: 'Leave', v: stats?.leave ?? 0, c: '#7C3AED' },
                    { k: 'early', l: 'Early', v: stats?.early ?? 0, c: '#EA580C' },
                  ].map((s) => (
                    <button key={s.k} className="w-stat" style={{ '--c': s.c } as React.CSSProperties} onClick={() => openStatDialog(s.k, s.l)}>
                      <strong>{s.v}</strong>
                      <span>{s.l}</span>
                    </button>
                  ))}
                </div>
                <div className="stats-row-5">
                  {[
                    { k: 'heads', l: 'Total Heads', v: stats?.heads ?? 0, c: '#2563EB' },
                    { k: 'admin', l: 'Admin', v: stats?.admin ?? 0, c: '#059669' },
                    { k: 'manager', l: 'Manager', v: stats?.manager ?? 0, c: '#CA8A04' },
                    { k: 'employee', l: 'Employee', v: stats?.employee ?? 0, c: '#1D4ED8' },
                    { k: 'archived', l: 'Archived', v: stats?.archived ?? 0, c: '#475569' },
                  ].map((s) => (
                    <button key={s.k} className="w-stat" style={{ '--c': s.c } as React.CSSProperties} onClick={() => openStatDialog(s.k, s.l)}>
                      <strong>{s.v}</strong>
                      <span>{s.l}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Category Tabs & Controls */}
              <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                <button className={`w-btn ${categoryId === '' ? 'w-btn-dark' : ''}`} onClick={() => setCategoryId('')}>All Categories</button>
                {(meta?.categories || []).map((c) => (
                  <button key={c.id} className={`w-btn ${categoryId === c.id ? 'w-btn-dark' : ''}`} onClick={() => setCategoryId(c.id)}>{c.name}</button>
                ))}
              </div>

              {/* Dense Employee Table */}
              <div className="table-wrap">
                <table className="w-table">
                  <thead>
                    <tr>
                      <th style={{ width: 34 }}><input type="checkbox" checked={rows.length > 0 && selectedEmpIds.size === rows.length} onChange={(e) => setSelectedEmpIds(e.target.checked ? new Set(rows.map((r) => r.employee.id)) : new Set())} /></th>
                      <th>Name</th>
                      <th>Designation</th>
                      <th>Phone</th>
                      <th>Department</th>
                      <th>Category</th>
                      <th>Attendance ({formatDateShort(date)})</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.employee.id} style={{ cursor: 'pointer' }} onClick={() => openEmployeeDetail(r.employee)}>
                        <td onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={selectedEmpIds.has(r.employee.id)}
                            onChange={() => {
                              setSelectedEmpIds((p) => {
                                const n = new Set(p);
                                if (n.has(r.employee.id)) n.delete(r.employee.id); else n.add(r.employee.id);
                                return n;
                              });
                            }}
                          />
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                            <span style={{ width: 30, height: 30, borderRadius: '50%', background: r.employee.avatarColor, color: '#FFF', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 11 }}>{getInitials(r.employee.fullName)}</span>
                            <div>
                              <div style={{ fontWeight: 600 }}>{r.employee.fullName}</div>
                              <div style={{ fontSize: 11, color: '#64748B' }}>{r.employee.code} · {r.employee.role}</div>
                            </div>
                          </div>
                        </td>
                        <td>{r.employee.designation}</td>
                        <td>{r.employee.phone}</td>
                        <td>{r.employee.departmentName || '-'}</td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <select
                            className="w-input"
                            style={{ height: 30, fontSize: 12 }}
                            value={r.employee.categoryId || ''}
                            onChange={(e) => handleInlineCategoryChange(r.employee.id, e.target.value)}
                          >
                            <option value="">None</option>
                            {(meta?.categories || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                        </td>
                        <td>
                          <span className="badge" style={{
                            background: r.primaryBucket === 'present' ? '#DCFCE7' : r.primaryBucket === 'absence' ? '#FEE2E2' : '#F1F5F9',
                            color: r.primaryBucket === 'present' ? '#166534' : r.primaryBucket === 'absence' ? '#991B1B' : '#475569',
                          }}>{r.displayStatus}</span>
                          {r.inLabel && <span style={{ marginLeft: 8, fontSize: 11.5, color: '#475569' }}>IN {r.inLabel} · OUT {r.outLabel || '--'}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* ── REPORTS ── */}
          {section === 'reports' && (
            <>
              <div className="page-head">
                <h1>Reports</h1>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="w-input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
                  <input className="w-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                {[
                  { id: 'attendance', label: 'Attendance & Hours' },
                  { id: 'field', label: 'Field Tracking' },
                  { id: 'finance', label: 'Finance & Payroll' },
                  { id: 'hr', label: 'HR & Master Data' },
                ].map((tb) => (
                  <button key={tb.id} className={`w-btn ${reportTab === tb.id ? 'w-btn-dark' : ''}`} onClick={() => setReportTab(tb.id as typeof reportTab)}>{tb.label}</button>
                ))}
              </div>

              {reportTab === 'attendance' && (
                <div className="reports-grid">
                  {ATTENDANCE_REPORT_CARDS.map((card) => (
                    <div key={card.key} className="report-card">
                      <div>
                        <div className="amber-icon"><Clock size={18} /></div>
                        <h3 style={{ margin: '10px 0 4px', fontSize: 14.5 }}>{card.title}</h3>
                        <p style={{ margin: 0, fontSize: 12, color: '#64748B', lineHeight: 1.4 }}>{card.desc}</p>
                      </div>
                      <div>
                        <button
                          className="w-btn w-btn-dark"
                          onClick={async () => {
                            const fn = await downloadFile('/api/exports/report-xlsx', {
                              method: 'POST',
                              body: JSON.stringify({ reportKey: card.key, date, month }),
                            });
                            showToast(`Generated ${fn}`);
                          }}
                        >
                          <Download size={14} /> Generate
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {reportTab === 'field' && (
                <div className="reports-grid">
                  <div className="report-card">
                    <div>
                      <div className="amber-icon"><MapPin size={18} /></div>
                      <h3 style={{ margin: '10px 0 4px' }}>Odometer Field Report</h3>
                      <p style={{ margin: 0, fontSize: 12, color: '#64748B' }}>Recorded start, end, total distance (km) and trip notes.</p>
                    </div>
                    <button className="w-btn w-btn-dark" onClick={async () => showToast(`Generated ${await downloadFile('/api/exports/report-xlsx', { method: 'POST', body: JSON.stringify({ reportKey: 'odometer', date, month }) })}`)}>Generate</button>
                  </div>
                </div>
              )}

              {reportTab === 'finance' && (
                <div className="reports-grid">
                  <div className="report-card">
                    <div>
                      <div className="amber-icon"><FileSpreadsheet size={18} /></div>
                      <h3 style={{ margin: '10px 0 4px' }}>Payslip Report (Excel)</h3>
                      <p style={{ margin: 0, fontSize: 12, color: '#64748B' }}>Full month, single date or weekly (up to 7 days) payroll export.</p>
                    </div>
                    <button className="w-btn w-btn-dark" onClick={() => setShowExportModal(true)}>Generate</button>
                  </div>
                  <div className="report-card">
                    <div>
                      <div className="amber-icon"><Wallet size={18} /></div>
                      <h3 style={{ margin: '10px 0 4px' }}>Salary Payments Export</h3>
                      <p style={{ margin: 0, fontSize: 12, color: '#64748B' }}>All Paid, Partially Paid and Pending payment records.</p>
                    </div>
                    <button className="w-btn w-btn-dark" onClick={async () => showToast(`Generated ${await downloadFile('/api/exports/report-xlsx', { method: 'POST', body: JSON.stringify({ reportKey: 'payments', date, month }) })}`)}>Generate</button>
                  </div>
                </div>
              )}

              {reportTab === 'hr' && (
                <div className="reports-grid">
                  <div className="report-card">
                    <div>
                      <div className="amber-icon"><Users size={18} /></div>
                      <h3 style={{ margin: '10px 0 4px' }}>Employee Directory Export</h3>
                      <p style={{ margin: 0, fontSize: 12, color: '#64748B' }}>Complete master roster with role, department, category and pay type.</p>
                    </div>
                    <button className="w-btn w-btn-dark" onClick={async () => showToast(`Generated ${await downloadFile('/api/exports/report-xlsx', { method: 'POST', body: JSON.stringify({ reportKey: 'directory', date, month }) })}`)}>Generate</button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* ── PAYROLL -> PAYSLIPS ── */}
          {section === 'payslips' && (
            <>
              <div className="page-head">
                <h1>Payslip List</h1>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="w-input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
                  <button className="w-btn w-btn-primary" onClick={() => setShowExportModal(true)}>
                    <FileSpreadsheet size={15} /> Generate Payslip Report (Excel)
                  </button>
                </div>
              </div>

              <div className="table-wrap">
                <table className="w-table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Status</th>
                      <th>ID</th>
                      <th>Designation</th>
                      <th>DOJ</th>
                      <th>Pay Type</th>
                      <th>Worked Hrs</th>
                      <th>Present / Half</th>
                      <th>Payable</th>
                      <th>Earned Base</th>
                      <th>Gross</th>
                      <th>Deductions</th>
                      <th>Net Salary</th>
                      <th>Paid</th>
                      <th>Remaining</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payrollRows.map(({ employee: e, calculation: c }) => (
                      <tr key={e.id} style={{ cursor: 'pointer' }} onClick={() => setDetailEmp(e)}>
                        <td style={{ fontWeight: 600 }}>{e.fullName}</td>
                        <td><span className="badge" style={{ background: e.isArchived ? '#E2E8F0' : '#DCFCE7', color: e.isArchived ? '#475569' : '#166534' }}>{e.isArchived ? 'Archived' : 'Active'}</span></td>
                        <td>{e.code}</td>
                        <td>{e.designation}</td>
                        <td>{e.joiningDate}</td>
                        <td style={{ textTransform: 'uppercase' }}>{e.payType}</td>
                        <td>{formatDurationHHMM(c.totalWorkedMinutes)}</td>
                        <td>{c.fullPresentDays} / {c.halfDays}</td>
                        <td style={{ fontWeight: 700, color: '#2264EC' }}>{c.payableUnits}</td>
                        <td>{formatINR(c.earnedBasePaise)}</td>
                        <td style={{ fontWeight: 700 }}>{formatINR(c.grossEarningsPaise)}</td>
                        <td style={{ color: '#DC2626' }}>{formatINR(c.totalDeductionsPaise + c.loanDeductionPaise)}</td>
                        <td style={{ fontWeight: 700 }}>{formatINR(c.netSalaryPaise)}</td>
                        <td>{formatINR(c.totalPaymentMadePaise)}</td>
                        <td style={{ fontWeight: 700, color: '#2264EC' }}>{formatINR(c.remainingBalancePaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* ── OTHER SECTIONS ── */}
          {section === 'category' && (
            <div className="w-card">
              <h2 style={{ marginTop: 0 }}>Categories</h2>
              {(meta?.categories || []).map((c) => (
                <div key={c.id} style={{ padding: '10px 0', borderBottom: '1px solid #F1F5F9', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ width: 12, height: 12, borderRadius: '50%', background: c.color }} />
                  <strong>{c.name}</strong>
                </div>
              ))}
            </div>
          )}

          {section === 'requests' && (
            <div className="table-wrap">
              <table className="w-table">
                <thead><tr><th>Employee</th><th>Type</th><th>Date</th><th>Title</th><th>Reason</th><th>Status</th></tr></thead>
                <tbody>
                  {requests.map((r) => (
                    <tr key={r.id}>
                      <td style={{ fontWeight: 600 }}>{r.employeeName}</td>
                      <td style={{ textTransform: 'uppercase' }}>{r.type}</td>
                      <td>{r.date}</td>
                      <td>{r.title}</td>
                      <td>{r.reason}</td>
                      <td><span className="badge" style={{ background: r.status === 'Approved' ? '#DCFCE7' : r.status === 'Rejected' ? '#FEE2E2' : '#FEF3C7', color: r.status === 'Approved' ? '#166534' : r.status === 'Rejected' ? '#991B1B' : '#92400E' }}>{r.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {section === 'incentives' && (
            <div className="table-wrap">
              <table className="w-table">
                <thead><tr><th>Employee</th><th>Code</th><th>Date</th><th>Period</th><th>Amount</th><th>Remark</th></tr></thead>
                <tbody>
                  {incentives.map((inc, idx) => (
                    <tr key={idx}>
                      <td style={{ fontWeight: 600 }}>{String(inc.full_name)}</td>
                      <td>{String(inc.code)}</td>
                      <td>{String(inc.date)}</td>
                      <td>{String(inc.period_month)}</td>
                      <td style={{ color: '#16A34A', fontWeight: 700 }}>{formatINR(Number(inc.amount_paise))}</td>
                      <td>{String(inc.remark)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {section === 'templates' && (
            <div className="reports-grid">
              {(meta?.salaryTemplates || []).map((t) => (
                <div key={t.id} className="w-card">
                  <strong style={{ fontSize: 15 }}>{t.name}</strong>
                  <div style={{ fontSize: 12.5, color: '#64748B', marginTop: 6 }}>
                    Type: {t.payType.toUpperCase()} · Divisor: {t.divisorPolicy} ({t.fixedDivisor})<br />
                    Monthly: {formatINR(t.monthlyCtcPaise)} · OT: {formatINR(t.overtimeHourlyRatePaise)}/hr
                  </div>
                </div>
              ))}
            </div>
          )}

          {section === 'works' && (
            <div className="reports-grid">
              {tasks.map((t) => (
                <div key={t.id} className="w-card">
                  <strong>{t.title}</strong>
                  <p style={{ fontSize: 12, color: '#64748B' }}>{t.description}</p>
                  <span className="badge" style={{ background: '#DBEAFE', color: '#1E40AF' }}>{t.status} · Due {t.dueDate}</span>
                </div>
              ))}
            </div>
          )}

          {section === 'live_tracking' && (
            <div className="w-card">
              <h2 style={{ marginTop: 0 }}>Live Tracking (Beta)</h2>
              <p style={{ color: '#64748B' }}>Opt-in field tracking is disabled by default for privacy. Enable it in Settings only for active field sessions.</p>
            </div>
          )}

          {section === 'roster' && (
            <div className="w-card">
              <h2 style={{ marginTop: 0 }}>Monthly Roster · {month}</h2>
              <p style={{ color: '#64748B' }}>Assign shifts, copy previous week, review conflict warnings and publish schedules for {rows.length} active employees.</p>
              <button className="w-btn w-btn-primary" onClick={() => showToast('Roster published for ' + month)}>Publish Roster</button>
            </div>
          )}

          {section === 'settings' && meta && (
            <div className="w-card" style={{ maxWidth: 640 }}>
              <h2 style={{ marginTop: 0 }}>Company Settings</h2>
              <p><strong>{meta.org.name}</strong></p>
              <p style={{ color: '#64748B' }}>{meta.org.address}</p>
              <p>Timezone: <strong>{meta.org.timezone}</strong> · Divisor: <strong>{meta.org.divisorPolicy} ({meta.org.fixedDivisor})</strong></p>
              <p>Loans Enabled: <strong>{meta.org.loansEnabled ? 'Yes' : 'No'}</strong> · Meetings Enabled: <strong>{meta.org.meetingsEnabled ? 'Yes' : 'No'}</strong></p>
            </div>
          )}
        </main>
      </div>

      {/* Centered Searchable Statistics Dialog */}
      {statModal && (
        <div className="w-modal-backdrop" onClick={() => setStatModal(null)}>
          <div className="w-modal" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
            <div className="w-modal-head">
              <strong>{statModal.title} ({statModal.items.length}) · {formatDateShort(date)}</strong>
              <button className="w-btn" onClick={() => setStatModal(null)}><X size={15} /></button>
            </div>
            <div className="w-modal-body">
              <input className="w-input" style={{ width: '100%', marginBottom: 12 }} placeholder="Search employee…" value={statSearch} onChange={(e) => setStatSearch(e.target.value)} />
              <div className="table-wrap">
                <table className="w-table">
                  <thead><tr><th>Employee</th><th>Role</th><th>IN</th><th>OUT</th><th>Flags</th></tr></thead>
                  <tbody>
                    {statModal.items
                      .filter((x) => x.employee.fullName.toLowerCase().includes(statSearch.toLowerCase()))
                      .map((x) => (
                        <tr key={x.employee.id}>
                          <td style={{ fontWeight: 600 }}>{x.employee.fullName}</td>
                          <td>{x.employee.role}</td>
                          <td>{x.inLabel || '--'}</td>
                          <td>{x.outLabel || '--'}</td>
                          <td>
                            {x.isLate && <span className="badge" style={{ background: '#FEE2E2', color: '#991B1B', marginRight: 4 }}>Late</span>}
                            {x.isEarly && <span className="badge" style={{ background: '#FFEDD5', color: '#9A3412' }}>Early</span>}
                            {!x.isLate && !x.isEarly && '-'}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full Interactive Employee Sheet (reused from Mobile App!) */}
      {detailEmp && (
        <EmployeeSheet
          employee={detailEmp}
          org={meta?.org || null}
          viewerRole={(session.role as Role) || 'admin'}
          payrollGrant={Boolean(session.payrollGrant ?? true)}
          viewerEmployeeId={session.employeeId || 'emp-001'}
          initialMonth={month}
          fixedDate={meta?.fixedDate || date}
          lang="en"
          onClose={() => { setDetailEmp(null); loadAll(); }}
          onEdit={(e) => setEditingEmp(e)}
          onEmployeeUpdated={(e) => { setDetailEmp(e); loadAll(); }}
          onToast={showToast}
        />
      )}

      {/* Full Interactive Add / Edit Employee Sheet */}
      {editingEmp && (
        <EmployeeEditor
          employee={editingEmp === 'new' ? null : editingEmp}
          categories={meta?.categories || []}
          departments={meta?.departments || []}
          shifts={meta?.shifts || []}
          templates={meta?.salaryTemplates || []}
          onClose={() => setEditingEmp(null)}
          onSaved={(emp) => {
            setEditingEmp(null);
            if (detailEmp && detailEmp.id === emp.id) setDetailEmp(emp);
            loadAll();
          }}
          onToast={showToast}
        />
      )}

      {/* 3-Column Excel Export Modal */}
      {showExportModal && meta && (
        <PayslipExportModal
          month={month}
          defaultDate={date}
          categories={meta.categories}
          employees={payrollRows.length > 0 ? payrollRows.map((p) => p.employee) : rows.map((r) => r.employee)}
          onClose={() => setShowExportModal(false)}
          onToast={showToast}
        />
      )}

      {toast && (
        <div style={{ position: 'fixed', bottom: 24, right: 24, background: '#0F172A', color: '#FFF', padding: '10px 16px', borderRadius: 10, fontWeight: 600, zIndex: 120, boxShadow: '0 10px 30px rgba(0,0,0,0.25)' }}>
          {toast}
        </div>
      )}
    </div>
  );
}
