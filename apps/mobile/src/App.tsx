import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, Briefcase, Calendar, ChevronDown, ChevronUp, ClipboardList,
  Hand, Plus, Search, Settings, Users,
} from 'lucide-react';
import {
  formatDateShort, getGreetingKey, getInitials, t,
  type Category, type DailyEmployeeRow, type DashboardStats, type Department,
  type Employee, type Language, type Organization, type Role,
  type SalaryTemplate, type Shift,
} from '@govyapar/shared';
import { api, getToken, setToken } from './api';
import { EmployeeSheet } from './components/EmployeeSheet';
import { EmployeeEditor } from './components/EmployeeEditor';
import { PersonalPunchView, RequestsTab, SettingsTab, WorkTab } from './components/OtherTabs';

interface SessionState {
  token: string;
  userId: string;
  orgId: string;
  employeeId: string;
  role: Role;
  fullName: string;
  email: string;
  designation: string;
  payrollGrant: boolean;
  exportGrant: boolean;
  noAuth?: boolean;
  defaultDate: string;
  defaultMonth: string;
}

interface MetaResponse {
  org: Organization;
  fixedDate: string;
  fixedMonth: string;
  categories: Category[];
  departments: Department[];
  shifts: Shift[];
  salaryTemplates: SalaryTemplate[];
}

type BottomTab = 'staff' | 'work' | 'requests' | 'settings';

const STAT_TILES = [
  { key: 'not_marked', labelKey: 'notMarked' as const, stat: 'notMarked' as const, color: '#6B7280' },
  { key: 'present', labelKey: 'present' as const, stat: 'present' as const, color: '#16A34A' },
  { key: 'absence', labelKey: 'absence' as const, stat: 'absence' as const, color: '#DC2626' },
  { key: 'late', labelKey: 'late' as const, stat: 'late' as const, color: '#D97706' },
  { key: 'leave', labelKey: 'leave' as const, stat: 'leave' as const, color: '#7C3AED' },
  { key: 'early', labelKey: 'early' as const, stat: 'early' as const, color: '#EA580C' },
  { key: 'heads', labelKey: 'heads' as const, stat: 'heads' as const, color: '#2563EB' },
  { key: 'archived', labelKey: 'archived' as const, stat: 'archived' as const, color: '#475569' },
  { key: 'not_marked_out', labelKey: 'notMarkedOut' as const, stat: 'notMarkedOut' as const, color: '#F43F5E' },
  { key: 'admin', labelKey: 'admin' as const, stat: 'admin' as const, color: '#059669' },
  { key: 'manager', labelKey: 'manager' as const, stat: 'manager' as const, color: '#CA8A04' },
  { key: 'employee', labelKey: 'employee' as const, stat: 'employee' as const, color: '#1D4ED8' },
];

export function App() {
  const [session, setSession] = useState<SessionState | null>(null);
  const [booting, setBooting] = useState(true);
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [lang, setLang] = useState<Language>('en');
  const [tab, setTab] = useState<BottomTab>('staff');
  const [showPersonal, setShowPersonal] = useState(false);

  // Staff home state (preserved when returning from drill-down / employee sheet!)
  const [date, setDate] = useState('2026-12-23');
  const [categoryId, setCategoryId] = useState('');
  const [search, setSearch] = useState('');
  const [expandedStats, setExpandedStats] = useState(true);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [rows, setRows] = useState<DailyEmployeeRow[]>([]);
  const [drillBucket, setDrillBucket] = useState<{ key: string; title: string } | null>(null);
  const [drillRows, setDrillRows] = useState<DailyEmployeeRow[]>([]);
  const [selectedEmp, setSelectedEmp] = useState<Employee | null>(null);
  const [editingEmp, setEditingEmp] = useState<Employee | 'new' | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Login form state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loginErr, setLoginErr] = useState('');

  const drillScrollRef = useRef<number>(0);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2800);
  };

  // Restore session OR enter directly in no-auth empty mode
  useEffect(() => {
    api<SessionState>('/api/auth/me')
      .then((s) => {
        setSession(s);
        setDate(s.defaultDate || new Date().toISOString().slice(0, 10));
      })
      .catch(() => setToken(null))
      .finally(() => setBooting(false));
  }, []);

  const loadMeta = async () => {
    const m = await api<MetaResponse>('/api/meta');
    setMeta(m);
  };

  const loadDashboard = async () => {
    if (!session) return;
    const qs = new URLSearchParams({ date });
    if (categoryId) qs.set('categoryId', categoryId);
    const s = await api<DashboardStats>(`/api/dashboard/stats?${qs}`);
    setStats(s);
    const empQs = new URLSearchParams({ date });
    if (categoryId) empQs.set('categoryId', categoryId);
    if (search.trim()) empQs.set('search', search.trim());
    const list = await api<{ rows: DailyEmployeeRow[] }>(`/api/employees?${empQs}`);
    setRows(list.rows);
  };

  const loadDrill = async (bucketKey: string) => {
    const qs = new URLSearchParams({ date, bucket: bucketKey });
    if (categoryId) qs.set('categoryId', categoryId);
    const list = await api<{ rows: DailyEmployeeRow[] }>(`/api/employees?${qs}`);
    setDrillRows(list.rows);
  };

  useEffect(() => {
    if (session) {
      loadMeta();
      loadDashboard();
    }
  }, [session, date, categoryId, search]);

  useEffect(() => {
    if (session && drillBucket) {
      loadDrill(drillBucket.key);
    }
  }, [drillBucket, date, categoryId]);

  const handleLogin = async (demoRole?: Role) => {
    setLoginErr('');
    try {
      const payload = demoRole ? { demoRole } : { identifier, password };
      const s = await api<SessionState>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setToken(s.token);
      setSession(s);
      setDrillBucket(null);
      setSelectedEmp(null);
      setShowPersonal(s.role === 'employee' && Boolean(s.employeeId));
      setTab('staff');
    } catch (err) {
      setLoginErr(err instanceof Error ? err.message : 'Sign-in failed');
    }
  };

  const handleLogout = async () => {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    setToken(null);
    setSession(null);
    setStats(null);
    setRows([]);
    setDrillBucket(null);
    setSelectedEmp(null);
  };

  const openDrill = (key: string, label: string) => {
    const prefix = date === (meta?.fixedDate || '2026-12-23') ? "Today's" : formatDateShort(date);
    setDrillBucket({ key, title: `${prefix} ${label} Users` });
    window.scrollTo({ top: 0 });
  };

  if (booting) {
    return <div className="gv-shell" style={{ justifyContent: 'center', alignItems: 'center', padding: 30 }}>Loading GoVyapar…</div>;
  }

  /* ── LOGIN SCREEN ── */
  if (!session) {
    return (
      <div className="gv-shell">
        <div className="login-page">
          <div className="login-brand">
            <img src="/icon.svg" alt="GoVyapar" width={54} height={54} style={{ borderRadius: 14 }} />
            <div>
              <h1>GoVyapar</h1>
              <p>Attendance, Payroll & Staff Management</p>
            </div>
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {loginErr && <div style={{ background: '#FEF2F2', color: '#B91C1C', padding: 10, borderRadius: 10, fontSize: 12.5 }}>{loginErr}</div>}
            <div>
              <label className="field-label">Email or Phone</label>
              <input className="input" placeholder="demo@govyapar.local" value={identifier} onChange={(e) => setIdentifier(e.target.value)} />
            </div>
            <div>
              <label className="field-label">Password</label>
              <input className="input" type="password" placeholder="Enter password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <button className="btn btn-primary" onClick={() => handleLogin()}>Sign In to GoVyapar</button>
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#5C6B82', textTransform: 'uppercase' }}>
              Demo Login Credentials
            </div>
            <div style={{ fontSize: 12.5, background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 10, padding: '8px 10px', lineHeight: 1.6 }}>
              <div><strong>Email:</strong> <code>demo@govyapar.local</code></div>
              <div><strong>Password:</strong> <code>GoVyapar@123</code></div>
            </div>
            <button className="btn btn-dark" onClick={() => handleLogin('admin')}>One-Tap Demo Login</button>
          </div>
        </div>
      </div>
    );
  }

  /* ── DRILL-DOWN LIST VIEW ── */
  const fixedDate = meta?.fixedDate || '2026-12-23';
  const greeting = t(lang, getGreetingKey(14));
  const visibleTiles = expandedStats ? STAT_TILES : STAT_TILES.slice(0, 6);

  return (
    <div className="gv-shell">
      {drillBucket ? (
        <>
          <div className="staff-header" style={{ paddingBottom: 14 }}>
            <div className="topbar">
              <button className="icon-circle" onClick={() => setDrillBucket(null)} aria-label="Back to Staff">
                <ArrowLeft size={20} />
              </button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#18243B', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {drillBucket.title}
                </div>
                <div style={{ fontSize: 12, color: '#3B5170' }}>{drillRows.length} {t(lang, 'staffSuffix')} · {formatDateShort(date)}</div>
              </div>
            </div>
          </div>
          <div className="content-scroll">
            <div className="emp-list">
              {drillRows.length === 0 && (
                <div style={{ padding: 24, textAlign: 'center', color: '#5C6B82' }}>No employees in this list for {formatDateShort(date)}.</div>
              )}
              {drillRows.map((row) => (
                <button
                  key={row.employee.id}
                  className="emp-row"
                  onClick={() => {
                    drillScrollRef.current = window.scrollY;
                    setSelectedEmp(row.employee);
                  }}
                >
                  <div className="avatar" style={{ background: row.employee.avatarColor }}>{getInitials(row.employee.fullName)}</div>
                  <div className="emp-meta">
                    <div className="emp-name">{row.employee.fullName}</div>
                    <div className="emp-sub">
                      <span className={`role-tag role-${row.employee.role}`}>{row.employee.role}</span>
                      <span>{row.employee.designation}</span>
                    </div>
                  </div>
                  <div className="emp-right">
                    {row.primaryBucket === 'present' ? (
                      <>
                        <div style={{ fontSize: 11.5, fontWeight: 700 }}>
                          <span style={{ color: '#16A34A' }}>IN</span> {row.inLabel || '--'}{' '}
                          <span style={{ color: '#D97706' }}>OUT</span> {row.isNotMarkedOut ? 'Not Marked Out' : row.outLabel || '--'}
                          {row.isLate && <span className="flag-badge" title="Late Arrival">L</span>}
                          {row.isEarly && <span className="flag-badge" title="Early Departure">E</span>}
                        </div>
                        <div style={{ fontSize: 11, color: '#5C6B82', marginTop: 2 }}>{row.workedFormatted} hrs</div>
                      </>
                    ) : (
                      <span className="status-pill" style={{
                        background: row.primaryBucket === 'absence' ? '#FEE2E2' : '#F1F5F9',
                        color: row.primaryBucket === 'absence' ? '#991B1B' : '#475569',
                      }}>{row.displayStatus}</span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Sky-Blue Header */}
          <div className="staff-header" style={{ paddingBottom: tab === 'staff' && !showPersonal && session.role !== 'employee' ? 32 : 16 }}>
            <div className="topbar">
              <div className="brand-pill">
                <img src="/icon.svg" alt="GoVyapar" width={32} height={32} style={{ borderRadius: 8 }} />
                <strong>GoVyapar</strong>
                <ChevronDown size={15} color="#103D68" />
              </div>
              <div className="topbar-actions">
                <button
                  className="icon-circle"
                  onClick={() => setShowPersonal((s) => !s)}
                  title="Personal Attendance"
                  style={showPersonal ? { background: '#2264EC', color: '#FFF' } : undefined}
                >
                  <Hand size={18} />
                </button>
                <div className="icon-circle" style={{ background: '#103D68', color: '#FFF', fontSize: 13 }}>
                  {getInitials(session.fullName)}
                </div>
              </div>
            </div>
            <div className="greeting">{greeting}</div>
            <div className="greeting-sub">{meta?.org.name || 'GoVyapar'}{!session.noAuth ? ` · ${session.fullName} (${session.role})` : ''}</div>
          </div>

          <div className="content-scroll">
            {tab === 'staff' && (showPersonal || session.role === 'employee') && (
              <PersonalPunchView
                employeeId={session.employeeId}
                fullName={session.fullName}
                date={date}
                onToast={showToast}
                onOpenSelfSheet={async () => {
                  const me = await api<Employee>(`/api/employees/${session.employeeId}`);
                  setSelectedEmp(me);
                }}
              />
            )}

            {tab === 'staff' && !showPersonal && session.role !== 'employee' && (
              <>
                {/* Attendance Statistics 3x4 Card */}
                <div className="stats-card">
                  <div className="stats-head">
                    <div>
                      <h2 className="stats-title">{t(lang, 'attendanceStats')}</h2>
                      <p className="stats-sub">{t(lang, 'basedOn')} {formatDateShort(date)}</p>
                    </div>
                    <button className="today-btn" onClick={() => setShowDatePicker(true)}>
                      <Calendar size={14} /> {date === fixedDate ? t(lang, 'today') : formatDateShort(date)}
                    </button>
                  </div>

                  <div className="stats-grid">
                    {visibleTiles.map((tile) => {
                      const val = stats ? stats[tile.stat] : 0;
                      return (
                        <button
                          key={tile.key}
                          className="stat-tile"
                          style={{ '--tile-color': tile.color } as React.CSSProperties}
                          onClick={() => openDrill(tile.key, t(lang, tile.labelKey))}
                        >
                          <div className="stat-num-row">
                            <span className="stat-num">{val}</span>
                            {val > 0 && <span className="stat-suffix">{t(lang, 'staffSuffix')}</span>}
                          </div>
                          <span className="stat-label">{t(lang, tile.labelKey)}</span>
                        </button>
                      );
                    })}
                  </div>

                  <button className="toggle-more-btn" onClick={() => setExpandedStats((e) => !e)}>
                    {expandedStats ? <>{t(lang, 'showLess')} <ChevronUp size={15} /></> : <>{t(lang, 'showMore')} <ChevronDown size={15} /></>}
                  </button>
                </div>

                {/* Search Field */}
                <div className="search-box">
                  <Search size={17} />
                  <input
                    className="search-input"
                    placeholder={t(lang, 'searchPlaceholder')}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>

                {/* Category Chips */}
                <div className="chip-strip">
                  <button className={`chip ${categoryId === '' ? 'active' : ''}`} onClick={() => setCategoryId('')}>{t(lang, 'all')}</button>
                  {(meta?.categories || []).map((c) => (
                    <button
                      key={c.id}
                      className={`chip ${categoryId === c.id ? 'active' : ''}`}
                      onClick={() => setCategoryId(c.id)}
                    >{c.name}</button>
                  ))}
                </div>

                {/* Employees Heading */}
                <div className="section-row">
                  <div>
                    <h2>{t(lang, 'employees')}</h2>
                    <div className="section-caption">{t(lang, 'currentCompanyStaff')} ({rows.length})</div>
                  </div>
                  {(session.role === 'admin' || session.role === 'manager') && (
                    <button className="btn btn-soft" style={{ minHeight: 36, padding: '0 12px', fontSize: 12.5 }} onClick={() => setEditingEmp('new')}>
                      <Plus size={14} /> {t(lang, 'addEmployee')}
                    </button>
                  )}
                </div>

                {/* Employee Rows */}
                <div className="emp-list">
                  {rows.length === 0 && (
                    <div style={{ padding: 28, textAlign: 'center', color: '#5C6B82' }}>
                      <div style={{ fontWeight: 700, color: '#18243B', marginBottom: 4 }}>No employees yet</div>
                      <div style={{ fontSize: 12.5 }}>Tap &ldquo;{t(lang, 'addEmployee')}&rdquo; to add your first employee.</div>
                    </div>
                  )}
                  {rows.map((row) => (
                    <button key={row.employee.id} className="emp-row" onClick={() => setSelectedEmp(row.employee)}>
                      <div className="avatar" style={{ background: row.employee.avatarColor }}>{getInitials(row.employee.fullName)}</div>
                      <div className="emp-meta">
                        <div className="emp-name">{row.employee.fullName}</div>
                        <div className="emp-sub">
                          <span className={`role-tag role-${row.employee.role}`}>{row.employee.role}</span>
                          <span>{row.employee.code}</span>
                        </div>
                      </div>
                      <div className="emp-right">
                        <span className="status-pill" style={{
                          background: row.primaryBucket === 'present' ? '#DCFCE7' : row.primaryBucket === 'absence' ? '#FEE2E2' : '#F1F5F9',
                          color: row.primaryBucket === 'present' ? '#166534' : row.primaryBucket === 'absence' ? '#991B1B' : '#475569',
                        }}>
                          {row.displayStatus}
                        </span>
                        {(row.isLate || row.isEarly) && (
                          <div style={{ marginTop: 3 }}>
                            {row.isLate && <span className="flag-badge">L</span>}
                            {row.isEarly && <span className="flag-badge">E</span>}
                          </div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </>
            )}

            {tab === 'work' && <WorkTab org={meta?.org || null} onToast={showToast} />}
            {tab === 'requests' && <RequestsTab role={session.role} currentEmployeeId={session.employeeId} onToast={showToast} />}
            {tab === 'settings' && (
              <SettingsTab
                org={meta?.org || null}
                lang={lang}
                role={session.role}
                noAuth={session.noAuth}
                onChangeLang={setLang}
                onOrgUpdated={(o) => setMeta((m) => (m ? { ...m, org: o } : m))}
                onResetDemo={async () => {
                  await api('/api/demo/reset', { method: 'POST' });
                  setDate(fixedDate);
                  setCategoryId('');
                  loadMeta();
                  loadDashboard();
                  showToast('Demo data reset');
                }}
                onLogout={handleLogout}
                onToast={showToast}
              />
            )}
          </div>
        </>
      )}

      {/* Fixed 4-Tab Bottom Navigation */}
      <nav className="bottom-nav">
        <button className={`nav-item ${tab === 'staff' ? 'active' : ''}`} onClick={() => { setTab('staff'); setDrillBucket(null); }}>
          <Users size={20} /> {t(lang, 'navStaff')}
        </button>
        <button className={`nav-item ${tab === 'work' ? 'active' : ''}`} onClick={() => { setTab('work'); setDrillBucket(null); }}>
          <Briefcase size={20} /> {t(lang, 'navWork')}
        </button>
        <button className={`nav-item ${tab === 'requests' ? 'active' : ''}`} onClick={() => { setTab('requests'); setDrillBucket(null); }}>
          <ClipboardList size={20} /> {t(lang, 'navRequests')}
        </button>
        <button className={`nav-item ${tab === 'settings' ? 'active' : ''}`} onClick={() => { setTab('settings'); setDrillBucket(null); }}>
          <Settings size={20} /> {t(lang, 'navSettings')}
        </button>
      </nav>

      {/* Date Picker Modal */}
      {showDatePicker && (
        <div className="modal-backdrop" onClick={() => setShowDatePicker(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <strong style={{ fontSize: 16 }}>Select Date</strong>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-soft" style={{ flex: 1 }} onClick={() => { setDate(fixedDate); setShowDatePicker(false); }}>Reset to Today</button>
              <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => setShowDatePicker(false)}>Apply</button>
            </div>
          </div>
        </div>
      )}

      {/* Employee Sheet */}
      {selectedEmp && (
        <EmployeeSheet
          employee={selectedEmp}
          org={meta?.org || null}
          viewerRole={session.role}
          payrollGrant={session.payrollGrant}
          viewerEmployeeId={session.employeeId}
          initialMonth={date.slice(0, 7)}
          fixedDate={fixedDate}
          lang={lang}
          onClose={() => {
            setSelectedEmp(null);
            loadDashboard();
            if (drillBucket) loadDrill(drillBucket.key);
            setTimeout(() => window.scrollTo({ top: drillScrollRef.current }), 10);
          }}
          onEdit={(e) => setEditingEmp(e)}
          onEmployeeUpdated={(e) => { setSelectedEmp(e); loadDashboard(); }}
          onToast={showToast}
        />
      )}

      {/* Add / Edit Employee Sheet */}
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
            if (selectedEmp && selectedEmp.id === emp.id) setSelectedEmp(emp);
            loadDashboard();
          }}
          onToast={showToast}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
