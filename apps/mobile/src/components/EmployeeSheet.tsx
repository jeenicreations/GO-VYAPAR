import React, { useEffect, useState } from 'react';
import {
  Archive, ChevronLeft, ChevronRight, Download, Mail, MessageCircle,
  MessageSquare, Pencil, Phone, Plus, RotateCcw, Trash2, X,
} from 'lucide-react';
import {
  format12Hour, formatDateShort, formatDurationHHMM, formatINR,
  formatMonthYear, getInitials, shiftMonth, t,
  type AttendanceDayRecord, type AttendanceStatus, type Employee,
  type ExpenseEntry, type IncentiveEntry, type Language, type LoanRecord,
  type Organization, type PaymentEntry, type PaymentStatus, type PayrollHead,
  type PayslipSnapshot, type Role, type SalaryCalculationResult,
} from '@govyapar/shared';
import { api } from '../api';
import { PdfViewer } from './PdfViewer';

type SheetTab = 'attendance' | 'salary' | 'incentive' | 'expense' | 'loan';

interface SalaryPayload {
  employee: Employee;
  calculation: SalaryCalculationResult;
  heads: PayrollHead[];
  incentives: IncentiveEntry[];
  payments: PaymentEntry[];
  loans: LoanRecord[];
  expenses: ExpenseEntry[];
}

interface AttendancePayload {
  employeeId: string;
  month: string;
  summary: {
    present: number;
    fullPresent: number;
    absent: number;
    halfDay: number;
    casualLeave: number;
    casualLeaveBalance: number;
    holiday: number;
    weekOff: number;
    late: number;
    early: number;
    totalWorkedMinutes: number;
  };
  days: AttendanceDayRecord[];
}

export function EmployeeSheet({
  employee, org, viewerRole, payrollGrant, viewerEmployeeId,
  initialMonth, fixedDate, lang, onClose, onEdit, onEmployeeUpdated, onToast,
}: {
  employee: Employee;
  org: Organization | null;
  viewerRole: Role;
  payrollGrant: boolean;
  viewerEmployeeId: string;
  initialMonth: string;
  fixedDate: string;
  lang: Language;
  onClose: () => void;
  onEdit: (e: Employee) => void;
  onEmployeeUpdated: (e: Employee) => void;
  onToast: (m: string) => void;
}) {
  const [tab, setTab] = useState<SheetTab>('attendance');
  const [month, setMonth] = useState(initialMonth);
  const [attData, setAttData] = useState<AttendancePayload | null>(null);
  const [salData, setSalData] = useState<SalaryPayload | null>(null);
  const [selectedDay, setSelectedDay] = useState<AttendanceDayRecord | null>(null);
  const [pdfConfig, setPdfConfig] = useState<{ title: string; subtitle: string; url: string } | null>(null);

  // Modals
  const [showHeadModal, setShowHeadModal] = useState<'benefit' | 'deduction' | null>(null);
  const [showPayModal, setShowPayModal] = useState(false);
  const [showIncModal, setShowIncModal] = useState(false);
  const [showLoanModal, setShowLoanModal] = useState(false);
  const [correctStatus, setCorrectStatus] = useState<AttendanceStatus>('present');
  const [correctReason, setCorrectReason] = useState('');

  // Form states
  const [headName, setHeadName] = useState('');
  const [headCalcMode, setHeadCalcMode] = useState<'fixed' | 'percentage'>('fixed');
  const [headAmount, setHeadAmount] = useState('');
  const [headPercent, setHeadPercent] = useState('');
  const [headBasis, setHeadBasis] = useState<'basic' | 'gross' | 'monthly_ctc'>('basic');
  const [headAttMode, setHeadAttMode] = useState<'flat' | 'on_attendance'>('flat');

  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(fixedDate);
  const [payStatus, setPayStatus] = useState<PaymentStatus>('Paid');
  const [payRemark, setPayRemark] = useState('');

  const [incDate, setIncDate] = useState(fixedDate);
  const [incAmount, setIncAmount] = useState('');
  const [incRemark, setIncRemark] = useState('');

  const [loanTitle, setLoanTitle] = useState('');
  const [loanAmount, setLoanAmount] = useState('');
  const [loanMode, setLoanMode] = useState<'emi' | 'one_time'>('emi');
  const [loanEmi, setLoanEmi] = useState('');
  const [loanStart, setLoanStart] = useState(month);

  const canSeePayroll = viewerRole === 'admin' || viewerEmployeeId === employee.id || (viewerRole === 'manager' && payrollGrant);
  const canEdit = viewerRole === 'admin' || viewerRole === 'manager';

  const loadAttendance = async () => {
    try {
      const data = await api<AttendancePayload>(`/api/employees/${employee.id}/attendance?month=${month}`);
      setAttData(data);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load attendance');
    }
  };

  const loadSalary = async () => {
    if (!canSeePayroll) return;
    try {
      const data = await api<SalaryPayload>(`/api/employees/${employee.id}/salary?month=${month}`);
      setSalData(data);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load salary');
    }
  };

  useEffect(() => { loadAttendance(); }, [employee.id, month]);
  useEffect(() => { loadSalary(); }, [employee.id, month, canSeePayroll]);

  const handleContact = (kind: 'call' | 'sms' | 'email' | 'whatsapp') => {
    if (kind === 'email') {
      if (!employee.email) { onToast('No email address on file.'); return; }
      if (window.confirm(`Open email to ${employee.email}?`)) window.location.href = `mailto:${employee.email}`;
      return;
    }
    if (!employee.phone || employee.phone.includes('•')) {
      onToast('Phone number is restricted or missing.');
      return;
    }
    const clean = employee.phone.replace(/[^\d+]/g, '');
    if (kind === 'call' && window.confirm(`Call ${employee.fullName} (${employee.phone})?`)) {
      window.location.href = `tel:${clean}`;
    } else if (kind === 'sms' && window.confirm(`Message ${employee.fullName} (${employee.phone})?`)) {
      window.location.href = `sms:${clean}`;
    } else if (kind === 'whatsapp' && window.confirm(`Open WhatsApp chat with ${employee.fullName}?`)) {
      window.open(`https://wa.me/${clean.replace(/\+/g, '')}`, '_blank', 'noreferrer');
    }
  };

  const handleArchiveToggle = async () => {
    const action = employee.isArchived ? 'restore' : 'archive';
    if (!window.confirm(`${employee.isArchived ? 'Restore' : 'Archive'} ${employee.fullName}? Payroll history is preserved.`)) return;
    try {
      const updated = await api<Employee>(`/api/employees/${employee.id}/${action}`, { method: 'POST' });
      onEmployeeUpdated(updated);
      onToast(employee.isArchived ? 'Employee restored' : 'Employee archived');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const handleSaveCorrection = async () => {
    if (!selectedDay || !correctReason.trim()) { onToast('Correction reason is required.'); return; }
    try {
      await api(`/api/employees/${employee.id}/attendance/correct`, {
        method: 'POST',
        body: JSON.stringify({ date: selectedDay.date, status: correctStatus, reason: correctReason.trim() }),
      });
      setCorrectReason('');
      setSelectedDay(null);
      onToast('Attendance updated');
      loadAttendance();
      loadSalary();
    } catch (err) { onToast(err instanceof Error ? err.message : 'Failed'); }
  };

  const handleSaveHead = async () => {
    if (!showHeadModal || !headName.trim()) { onToast('Name is required'); return; }
    try {
      await api(`/api/employees/${employee.id}/heads`, {
        method: 'POST',
        body: JSON.stringify({
          type: showHeadModal,
          name: headName.trim(),
          calcMode: headCalcMode,
          amountPaise: headCalcMode === 'fixed' ? Math.round(Number(headAmount || 0) * 100) : 0,
          percentage: headCalcMode === 'percentage' ? Number(headPercent || 0) : 0,
          percentageBasis: headBasis,
          basisMode: headAttMode,
          applicableMonths: [month],
        }),
      });
      setShowHeadModal(null); setHeadName(''); setHeadAmount(''); setHeadPercent('');
      onToast('Payroll head added');
      loadSalary();
    } catch (err) { onToast(err instanceof Error ? err.message : 'Failed'); }
  };

  const handleSavePayment = async () => {
    const amt = Math.round(Number(payAmount || 0) * 100);
    if (amt <= 0) { onToast('Enter a valid amount'); return; }
    try {
      await api(`/api/employees/${employee.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          periodMonth: month,
          paymentDate: payDate,
          amountPaise: amt,
          status: payStatus,
          remark: payRemark,
        }),
      });
      setShowPayModal(false); setPayAmount(''); setPayRemark('');
      onToast(`Payment recorded (${payStatus})`);
      loadSalary();
    } catch (err) { onToast(err instanceof Error ? err.message : 'Failed'); }
  };

  const handleSaveIncentive = async () => {
    const amt = Math.round(Number(incAmount || 0) * 100);
    if (amt <= 0) { onToast('Enter a valid amount'); return; }
    try {
      await api(`/api/employees/${employee.id}/incentives`, {
        method: 'POST',
        body: JSON.stringify({ date: incDate, amountPaise: amt, remark: incRemark }),
      });
      setShowIncModal(false); setIncAmount(''); setIncRemark('');
      onToast('Incentive added');
      loadSalary();
    } catch (err) { onToast(err instanceof Error ? err.message : 'Failed'); }
  };

  const handleSaveLoan = async () => {
    const amt = Math.round(Number(loanAmount || 0) * 100);
    const emi = loanMode === 'one_time' ? amt : Math.round(Number(loanEmi || 0) * 100);
    if (amt <= 0 || emi <= 0) { onToast('Valid loan and EMI amounts required'); return; }
    try {
      await api(`/api/employees/${employee.id}/loans`, {
        method: 'POST',
        body: JSON.stringify({
          title: loanTitle || 'Staff Loan',
          requestedPaise: amt,
          givenPaise: amt,
          mode: loanMode,
          monthlyEmiPaise: emi,
          startMonth: loanStart,
        }),
      });
      setShowLoanModal(false); setLoanTitle(''); setLoanAmount(''); setLoanEmi('');
      onToast('Loan schedule created');
      loadSalary();
    } catch (err) { onToast(err instanceof Error ? err.message : 'Failed'); }
  };

  const handleGeneratePayslip = async () => {
    try {
      const snap = await api<PayslipSnapshot>(`/api/employees/${employee.id}/payslips/generate`, {
        method: 'POST',
        body: JSON.stringify({ month }),
      });
      setPdfConfig({
        title: employee.fullName,
        subtitle: `Payslip · ${formatMonthYear(month)} (${snap.status} v${snap.version})`,
        url: `/api/payslips/${snap.id}/pdf`,
      });
    } catch (err) { onToast(err instanceof Error ? err.message : 'Could not generate payslip'); }
  };

  // Calendar grid builder (Sun-Sat)
  const [yr, mo] = month.split('-').map(Number);
  const firstDow = new Date(Date.UTC(yr, mo - 1, 1)).getUTCDay();
  const leadingBlanks = Array.from({ length: firstDow }, (_, i) => i);

  const calc = salData?.calculation;
  const totalLoanReq = (salData?.loans || []).reduce((a, l) => a + l.requestedPaise, 0);
  const totalLoanGiven = (salData?.loans || []).reduce((a, l) => a + l.givenPaise, 0);
  const totalLoanDed = (salData?.loans || []).reduce(
    (a, l) => a + l.installments.filter((x) => x.status === 'deducted').reduce((s, x) => s + x.deductedPaise, 0),
    0
  );

  const previewHeadRupees = (() => {
    if (!calc) return 0;
    if (headCalcMode === 'fixed') return Number(headAmount || 0);
    const basis = headBasis === 'basic' ? calc.basicSalaryPaise : headBasis === 'monthly_ctc' ? calc.totalSalaryPaise : calc.earnedBasePaise;
    return (basis / 100) * (Number(headPercent || 0) / 100);
  })();

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        {/* Blue-to-Navy Header */}
        <div className="emp-hero">
          <div className="hero-top">
            <button className="hero-icon-btn" onClick={onClose} aria-label="Close"><X size={20} /></button>
            <div style={{ display: 'flex', gap: 8 }}>
              {canEdit && (
                <button className="hero-icon-btn" onClick={() => onEdit(employee)} aria-label="Edit employee"><Pencil size={17} /></button>
              )}
              {viewerRole === 'admin' && (
                <button className="hero-icon-btn" onClick={handleArchiveToggle} aria-label={employee.isArchived ? 'Restore' : 'Archive'}>
                  {employee.isArchived ? <RotateCcw size={17} /> : <Archive size={17} />}
                </button>
              )}
            </div>
          </div>

          <div className="hero-profile">
            <div className="hero-avatar-wrap">
              <div className="hero-avatar" style={{ background: employee.avatarColor }}>
                {getInitials(employee.fullName)}
              </div>
              <span className="pay-badge">{employee.payType}</span>
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 18, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {employee.fullName}
              </div>
              <div style={{ fontSize: 12, opacity: 0.9, marginTop: 2 }}>{employee.designation} · {employee.code}</div>
              <div style={{ fontSize: 12, opacity: 0.85, marginTop: 1 }}>{employee.phone}</div>
            </div>
          </div>

          <div className="hero-contact-grid">
            <button className="hero-contact-btn" onClick={() => handleContact('call')}><Phone size={16} />{t(lang, 'call')}</button>
            <button className="hero-contact-btn" onClick={() => handleContact('sms')}><MessageSquare size={16} />{t(lang, 'message')}</button>
            <button className="hero-contact-btn" onClick={() => handleContact('email')}><Mail size={16} />{t(lang, 'email')}</button>
            <button className="hero-contact-btn" onClick={() => handleContact('whatsapp')}><MessageCircle size={16} />{t(lang, 'whatsapp')}</button>
          </div>

          <div className="sheet-tabs">
            {([
              { id: 'attendance', label: t(lang, 'tabAttendance') },
              { id: 'salary', label: t(lang, 'tabSalary') },
              { id: 'incentive', label: t(lang, 'tabIncentive') },
              { id: 'expense', label: t(lang, 'tabExpense') },
              { id: 'loan', label: t(lang, 'tabLoanEmi') },
            ] as Array<{ id: SheetTab; label: string }>).map((tb) => (
              <button key={tb.id} className={`sheet-tab ${tab === tb.id ? 'active' : ''}`} onClick={() => setTab(tb.id)}>
                {tb.label}
              </button>
            ))}
          </div>
        </div>

        {/* Sheet Scroll Body */}
        <div className="sheet-body">
          {/* Shared Month Bar (preserved across tabs!) */}
          {(tab === 'attendance' || tab === 'salary') && (
            <div className="month-bar">
              <div>
                <div className="month-bar-label">{tab === 'attendance' ? t(lang, 'attendanceFor') : t(lang, 'salaryFor')}</div>
                <div className="month-bar-val">{formatMonthYear(month)}</div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="month-arrow" onClick={() => setMonth((m) => shiftMonth(m, -1))} aria-label="Previous month"><ChevronLeft size={18} /></button>
                <button className="month-arrow" onClick={() => setMonth((m) => shiftMonth(m, 1))} aria-label="Next month"><ChevronRight size={18} /></button>
              </div>
            </div>
          )}

          {/* ── TAB 1: ATTENDANCE ── */}
          {tab === 'attendance' && attData && (
            <>
              <div className="att-strip">
                <div className="att-mini" style={{ '--c': '#16A34A' } as React.CSSProperties}><strong>{attData.summary.present}</strong><span>Present</span></div>
                <div className="att-mini" style={{ '--c': '#DC2626' } as React.CSSProperties}><strong>{attData.summary.absent}</strong><span>Absent</span></div>
                <div className="att-mini" style={{ '--c': '#2563EB' } as React.CSSProperties}><strong>{attData.summary.halfDay}</strong><span>Half Day</span></div>
                <div className="att-mini" style={{ '--c': '#EA580C' } as React.CSSProperties}><strong>{attData.summary.casualLeave}</strong><span>CL (Bal {attData.summary.casualLeaveBalance})</span></div>
                <div className="att-mini" style={{ '--c': '#CA8A04' } as React.CSSProperties}><strong>{attData.summary.holiday}</strong><span>Holiday</span></div>
                <div className="att-mini" style={{ '--c': '#0D9488' } as React.CSSProperties}><strong>{attData.summary.weekOff}</strong><span>Week Off</span></div>
                <div className="att-mini" style={{ '--c': '#7C3AED' } as React.CSSProperties}><strong>{attData.summary.late}</strong><span>Late</span></div>
                <div className="att-mini" style={{ '--c': '#F97316' } as React.CSSProperties}><strong>{attData.summary.early}</strong><span>Early</span></div>
              </div>

              <div className="card" style={{ padding: 12 }}>
                <div className="cal-grid">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                    <div key={d} className="cal-head">{d}</div>
                  ))}
                  {leadingBlanks.map((b) => <div key={`b-${b}`} />)}
                  {attData.days.map((day) => {
                    const isFuture = day.date > fixedDate;
                    const cls = [
                      'cal-cell',
                      isFuture ? 'future' : day.isHoliday ? 'holiday' : day.isWeekOff ? 'week_off' : day.status,
                      selectedDay?.date === day.date ? 'selected' : '',
                    ].join(' ');
                    return (
                      <button
                        key={day.date}
                        className={cls}
                        onClick={() => { setSelectedDay(day); setCorrectStatus(day.status); }}
                      >
                        {Number(day.date.slice(8, 10))}
                        <div className="cal-dots">
                          {day.isLate && <span className="cal-dot" style={{ background: '#7C3AED' }} title="Late" />}
                          {day.isEarly && <span className="cal-dot" style={{ background: '#EA580C' }} title="Early" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div style={{ marginTop: 10, fontSize: 11.5, color: '#5C6B82', display: 'flex', justifyContent: 'space-between' }}>
                  <span>Total Worked: <strong>{formatDurationHHMM(attData.summary.totalWorkedMinutes)}</strong></span>
                  <span>Calendar Present includes Half Days</span>
                </div>
              </div>

              {/* Two Black Download Buttons */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 4 }}>
                <button
                  className="btn btn-dark"
                  onClick={() => setPdfConfig({
                    title: 'Monthly Attendance Report',
                    subtitle: `${employee.fullName} · ${formatMonthYear(month)}`,
                    url: `/api/employees/${employee.id}/reports/monthly-attendance.pdf?month=${month}`,
                  })}
                >
                  <Download size={16} /> {t(lang, 'monthlyReport')}
                </button>
                <button
                  className="btn btn-dark"
                  onClick={() => setPdfConfig({
                    title: 'Odometer Report',
                    subtitle: `${employee.fullName} · ${formatMonthYear(month)}`,
                    url: `/api/employees/${employee.id}/reports/odometer.pdf?month=${month}`,
                  })}
                >
                  <Download size={16} /> {t(lang, 'odometerReport')}
                </button>
              </div>
            </>
          )}

          {/* ── TAB 2: SALARY ── */}
          {tab === 'salary' && !canSeePayroll && (
            <div className="card" style={{ textAlign: 'center', color: '#5C6B82', padding: 24 }}>
              Payroll information is restricted to authorized roles.
            </div>
          )}
          {tab === 'salary' && canSeePayroll && calc && (
            <>
              {calc.isPartialMonth && (
                <div style={{ background: '#FEF3C7', color: '#92400E', padding: '8px 12px', borderRadius: 10, fontSize: 12, fontWeight: 600 }}>
                  Partial month calculated as of {formatDateShort(calc.asOfDate)}
                </div>
              )}

              <div className="sal-sec-label">{t(lang, 'salaryInfo')}</div>
              <div className="sal-group">
                <div className="sal-row"><span>{t(lang, 'totalSalary')}</span><span className="sal-val">{formatINR(calc.totalSalaryPaise)}</span></div>
                <div className="sal-row"><span>{t(lang, 'basicSalary')}</span><span className="sal-val">{formatINR(calc.basicSalaryPaise)}</span></div>
                <div className="sal-row"><span>{t(lang, 'dailyRate')}<small>Divisor: {calc.divisorDays} ({calc.divisorPolicy})</small></span><span className="sal-val">{formatINR(calc.dailyRatePaise)}</span></div>
              </div>

              <div className="sal-sec-label">Attendance</div>
              <div className="sal-group">
                <div className="sal-row"><span>Total Days (Divisor Policy)<small>Calendar length: {calc.calendarDaysInMonth} days</small></span><span className="sal-val">{calc.divisorDays}</span></div>
                <div className="sal-row"><span>Half Days</span><span className="sal-val">{calc.halfDays}</span></div>
                <div className="sal-row"><span>Holidays</span><span className="sal-val">{calc.holidays}</span></div>
                <div className="sal-row"><span>Week Offs / Present Week Offs</span><span className="sal-val">{calc.weekOffs} / {calc.presentOnWeekOff}</span></div>
                <div className="sal-row"><span>Absent Days</span><span className="sal-val">{calc.absentDays}</span></div>
                <div className="sal-row"><span>Present Days (Full)<small>Calendar Present incl. half day: {calc.calendarPresentDays}</small></span><span className="sal-val">{calc.fullPresentDays}</span></div>
                <div className="sal-row"><span>Paid Leave / Unpaid Leave</span><span className="sal-val">{calc.paidLeaveDays} / {calc.unpaidLeaveDays}</span></div>
                <div className="sal-row"><span>Payable Days</span><span className="sal-val" style={{ color: '#2264EC' }}>{calc.payableUnits}</span></div>
                <div className="sal-row"><span>Overtime<small>Rate: {formatINR(calc.overtimeHourlyRatePaise)}/hr</small></span><span className="sal-val">{formatDurationHHMM(calc.overtimeMinutes)}</span></div>
              </div>

              <div className="sal-sec-label">Benefit and Deductions</div>
              <div className="sal-group">
                {canEdit && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, padding: 10, borderBottom: '1px solid #F1F5F9' }}>
                    <button className="btn btn-soft" style={{ minHeight: 38, fontSize: 12.5 }} onClick={() => setShowHeadModal('benefit')}>{t(lang, 'addBenefits')}</button>
                    <button className="btn btn-soft" style={{ minHeight: 38, fontSize: 12.5 }} onClick={() => setShowHeadModal('deduction')}>{t(lang, 'addDeduction')}</button>
                  </div>
                )}
                {calc.benefitsBreakdown.map((b) => (
                  <div key={b.id} className="sal-row">
                    <span>{b.name}<small>{b.basis}</small></span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="sal-val sal-credit">{formatINR(b.amountPaise, true)}</span>
                      {canEdit && (
                        <button onClick={async () => { await api(`/api/employees/${employee.id}/heads/${b.id}`, { method: 'DELETE' }); loadSalary(); }} style={{ border: 'none', background: 'transparent', color: '#94A3B8', cursor: 'pointer' }}><Trash2 size={14} /></button>
                      )}
                    </div>
                  </div>
                ))}
                {calc.deductionsBreakdown.map((d) => (
                  <div key={d.id} className="sal-row">
                    <span>{d.name}<small>{d.basis}</small></span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="sal-val sal-debit">-{formatINR(d.amountPaise)}</span>
                      {canEdit && (
                        <button onClick={async () => { await api(`/api/employees/${employee.id}/heads/${d.id}`, { method: 'DELETE' }); loadSalary(); }} style={{ border: 'none', background: 'transparent', color: '#94A3B8', cursor: 'pointer' }}><Trash2 size={14} /></button>
                      )}
                    </div>
                  </div>
                ))}
                {calc.benefitsBreakdown.length === 0 && calc.deductionsBreakdown.length === 0 && (
                  <div className="sal-row" style={{ color: '#5C6B82' }}>No benefits or deductions configured for this month.</div>
                )}
              </div>

              <div className="sal-sec-label">Loan / EMI</div>
              <div className="sal-group">
                <div className="sal-row">
                  <span>EMI Due This Period</span>
                  <button onClick={() => setTab('loan')} style={{ border: 'none', background: 'transparent', color: '#2264EC', fontWeight: 700, cursor: 'pointer' }}>
                    {formatINR(calc.loanDeductionPaise)} →
                  </button>
                </div>
              </div>

              <div className="sal-sec-label">Salary Payment Made</div>
              <div className="sal-group">
                {salData.payments.filter((p) => p.periodMonth === month).map((p) => (
                  <div key={p.id} className="sal-row">
                    <span>{formatDateShort(p.paymentDate)} · <strong style={{ color: p.status === 'Paid' ? '#16A34A' : p.status === 'Pending' ? '#D97706' : '#2563EB' }}>{p.status}</strong><small>{p.remark || (p.status === 'Pending' ? 'Planned (₹0 settled)' : 'Settled')}</small></span>
                    <span className="sal-val">{formatINR(p.amountPaise)}</span>
                  </div>
                ))}
                {canEdit && (
                  <div style={{ padding: 10 }}>
                    <button className="btn btn-soft" style={{ width: '100%', minHeight: 38, fontSize: 13 }} onClick={() => setShowPayModal(true)}>{t(lang, 'addPayment')}</button>
                  </div>
                )}
              </div>

              <div className="sal-sec-label">Incentives</div>
              <div className="sal-group">
                {salData.incentives.filter((i) => i.periodMonth === month).length === 0 && (
                  <div className="sal-row" style={{ color: '#5C6B82' }}>No incentives added for {formatMonthYear(month)}.</div>
                )}
                {salData.incentives.filter((i) => i.periodMonth === month).map((i) => (
                  <div key={i.id} className="sal-row">
                    <span>{formatDateShort(i.date)}<small>{i.remark}</small></span>
                    <span className="sal-val sal-credit">{formatINR(i.amountPaise, true)}</span>
                  </div>
                ))}
                {canEdit && (
                  <div style={{ padding: 10 }}>
                    <button className="btn btn-soft" style={{ width: '100%', minHeight: 38, fontSize: 13 }} onClick={() => setShowIncModal(true)}>{t(lang, 'addIncentive')}</button>
                  </div>
                )}
              </div>

              <div className="sal-sec-label">Calculation Breakdown</div>
              <div className="sal-group">
                <div className="sal-row"><span>Basic / Base Salary Earned<small>{calc.payableUnits} payable / {calc.divisorDays} divisor</small></span><span className="sal-val">{formatINR(calc.earnedBasePaise)}</span></div>
                <div className="sal-row"><span>Total Benefits</span><span className="sal-val sal-credit">{formatINR(calc.totalBenefitsPaise, true)}</span></div>
                <div className="sal-row"><span>Total Incentive</span><span className="sal-val sal-credit">{formatINR(calc.totalIncentivePaise, true)}</span></div>
                <div className="sal-row"><span>Overtime Earnings<small>{formatDurationHHMM(calc.overtimeMinutes)} × {formatINR(calc.overtimeHourlyRatePaise)}/hr</small></span><span className="sal-val sal-credit">{formatINR(calc.overtimeEarningsPaise, true)}</span></div>
                <div className="sal-row"><span>Week Off / Holiday Extra Earnings</span><span className="sal-val">{formatINR(calc.weekOffEarningsPaise + calc.holidayEarningsPaise)}</span></div>
                <div className="sal-row" style={{ background: '#F8FAFC' }}><strong>Gross Earnings</strong><span className="sal-val">{formatINR(calc.grossEarningsPaise)}</span></div>
                <div className="sal-row"><span>Absent Impact (Info Only)<small>Never double-subtracted from prorated base</small></span><span className="sal-val" style={{ color: '#5C6B82' }}>{formatINR(calc.absentImpactPaise)}</span></div>
                <div className="sal-row"><span>Total Deduction</span><span className="sal-val sal-debit">-{formatINR(calc.totalDeductionsPaise)}</span></div>
                <div className="sal-row"><span>Total Loan Deduction</span><span className="sal-val sal-debit">-{formatINR(calc.loanDeductionPaise)}</span></div>
                <div className="sal-row" style={{ background: '#F8FAFC' }}><strong>Net Salary</strong><span className="sal-val">{formatINR(calc.netSalaryPaise)}</span></div>
                <div className="sal-row"><span>Total Payment Made (Settled)<small>Pending payments ({formatINR(calc.totalPendingPaymentsPaise)}) excluded</small></span><span className="sal-val">-{formatINR(calc.totalPaymentMadePaise)}</span></div>
                <div className="sal-row sal-balance">
                  <div>
                    <strong style={{ color: '#103D68', fontSize: 15 }}>{t(lang, 'remainingBalance')}</strong>
                    <small>{calc.settlementStatus}</small>
                  </div>
                  <span className="sal-val" style={{ fontSize: 17, color: '#2264EC' }}>{formatINR(calc.remainingBalancePaise)}</span>
                </div>
              </div>

              <button className="btn btn-primary" style={{ minHeight: 48, fontSize: 15, marginTop: 4 }} onClick={handleGeneratePayslip}>
                {t(lang, 'generatePayslip')}
              </button>
            </>
          )}

          {/* ── TAB 3: INCENTIVE ── */}
          {tab === 'incentive' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="section-row">
                <h2 style={{ fontSize: 15 }}>Incentives</h2>
                {canEdit && <button className="btn btn-soft" style={{ minHeight: 36, fontSize: 12 }} onClick={() => setShowIncModal(true)}><Plus size={14} /> Add</button>}
              </div>
              <div className="sal-group">
                {(salData?.incentives || []).length === 0 && <div className="sal-row" style={{ color: '#5C6B82' }}>No incentives recorded.</div>}
                {(salData?.incentives || []).map((inc) => (
                  <div key={inc.id} className="sal-row">
                    <span>{inc.remark || 'Incentive'}<small>{formatDateShort(inc.date)} · {inc.periodMonth}</small></span>
                    <span className="sal-val sal-credit">{formatINR(inc.amountPaise, true)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── TAB 4: EXPENSE ── */}
          {tab === 'expense' && (
            <div className="sal-group">
              {(salData?.expenses || []).length === 0 && <div className="sal-row" style={{ color: '#5C6B82' }}>No expense entries.</div>}
              {(salData?.expenses || []).map((ex) => (
                <div key={ex.id} className="sal-row">
                  <span>{ex.title}<small>{formatDateShort(ex.date)} · {ex.status} {ex.reimbursed ? '· Reimbursed' : '· Unreimbursed'}</small></span>
                  <span className="sal-val">{formatINR(ex.amountPaise)}</span>
                </div>
              ))}
            </div>
          )}

          {/* ── TAB 5: LOAN / EMI ── */}
          {tab === 'loan' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {org && !org.loansEnabled && (
                <div className="card" style={{ background: '#FEF3C7', color: '#92400E', fontSize: 13 }}>
                  New loans and advances are currently disabled for this organization.
                </div>
              )}
              <div className="stats-grid">
                <div className="stat-tile" style={{ '--tile-color': '#2563EB' } as React.CSSProperties}><span className="stat-num" style={{ fontSize: 14 }}>{formatINR(totalLoanGiven - totalLoanDed)}</span><span className="stat-label">Net Loan</span></div>
                <div className="stat-tile" style={{ '--tile-color': '#D97706' } as React.CSSProperties}><span className="stat-num" style={{ fontSize: 14 }}>{formatINR(totalLoanReq)}</span><span className="stat-label">Requested</span></div>
                <div className="stat-tile" style={{ '--tile-color': '#16A34A' } as React.CSSProperties}><span className="stat-num" style={{ fontSize: 14 }}>{formatINR(totalLoanDed)}</span><span className="stat-label">Deducted</span></div>
              </div>
              {canEdit && org?.loansEnabled && (
                <button className="btn btn-primary" onClick={() => setShowLoanModal(true)}><Plus size={16} /> Add Loan / Advance</button>
              )}
              {(salData?.loans || []).map((loan) => (
                <div key={loan.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{loan.title}</strong>
                    <span className="status-pill" style={{ background: '#DBEAFE', color: '#1E40AF' }}>{loan.mode.toUpperCase()}</span>
                  </div>
                  <div style={{ fontSize: 12, color: '#5C6B82' }}>Given: {formatINR(loan.givenPaise)} · EMI: {formatINR(loan.monthlyEmiPaise)} · {loan.startMonth} to {loan.endMonth}</div>
                  <div className="sal-group">
                    {loan.installments.map((ins) => (
                      <div key={ins.id} className="sal-row" style={{ padding: '7px 10px', fontSize: 12.5 }}>
                        <span>{ins.periodMonth} ({ins.status})</span>
                        <strong>{formatINR(ins.duePaise)}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {(salData?.loans || []).length === 0 && (
                <div className="card" style={{ textAlign: 'center', color: '#5C6B82' }}>No active loans or EMIs.</div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Day Detail / Correction Modal */}
      {selectedDay && (
        <div className="modal-backdrop" onClick={() => setSelectedDay(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 16 }}>{formatDateShort(selectedDay.date)}</strong>
              <button onClick={() => setSelectedDay(null)} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <div style={{ fontSize: 13 }}>Status: <strong style={{ textTransform: 'capitalize' }}>{selectedDay.status.replace('_', ' ')}</strong></div>
            <div style={{ fontSize: 12.5, color: '#5C6B82' }}>
              Worked: <strong>{formatDurationHHMM(selectedDay.workedMinutes)}</strong> · Late: {selectedDay.lateMinutes}m · Early: {selectedDay.earlyMinutes}m · OT: {selectedDay.overtimeMinutes}m
            </div>
            {selectedDay.punches.length > 0 && (
              <div className="sal-group">
                {selectedDay.punches.map((p) => (
                  <div key={p.id} className="sal-row" style={{ padding: '8px 10px', fontSize: 12 }}>
                    <div>
                      <strong style={{ color: '#16A34A' }}>IN {p.inLabel}</strong> → <strong style={{ color: '#D97706' }}>OUT {p.outLabel || 'Not Marked Out'}</strong>
                      <small>{p.inLocation || 'Office'}</small>
                    </div>
                    <strong>{formatDurationHHMM(p.durationMinutes)}</strong>
                  </div>
                ))}
              </div>
            )}
            {canEdit && (
              <>
                <select className="input" value={correctStatus} onChange={(e) => setCorrectStatus(e.target.value as AttendanceStatus)}>
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                  <option value="half_day">Half Day</option>
                  <option value="leave">Paid Leave</option>
                  <option value="week_off">Week Off</option>
                  <option value="holiday">Holiday</option>
                </select>
                <input className="input" placeholder="Required reason for correction" value={correctReason} onChange={(e) => setCorrectReason(e.target.value)} />
                <button className="btn btn-primary" onClick={handleSaveCorrection}>Save Correction</button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Add Payroll Head Modal */}
      {showHeadModal && (
        <div className="modal-backdrop" onClick={() => setShowHeadModal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <strong style={{ fontSize: 16 }}>Add Payroll Head ({showHeadModal === 'benefit' ? 'Benefit' : 'Deduction'})</strong>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button className={`btn ${showHeadModal === 'benefit' ? 'btn-dark' : 'btn-outline'}`} onClick={() => setShowHeadModal('benefit')}>Benefit</button>
              <button className={`btn ${showHeadModal === 'deduction' ? 'btn-dark' : 'btn-outline'}`} onClick={() => setShowHeadModal('deduction')}>Deduction</button>
            </div>
            <input className="input" placeholder="Head name (e.g. HRA, Uniform)" value={headName} onChange={(e) => setHeadName(e.target.value)} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <select className="input" value={headCalcMode} onChange={(e) => setHeadCalcMode(e.target.value as 'fixed' | 'percentage')}>
                <option value="fixed">Fixed Amount</option>
                <option value="percentage">Percentage</option>
              </select>
              <select className="input" value={headAttMode} onChange={(e) => setHeadAttMode(e.target.value as 'flat' | 'on_attendance')}>
                <option value="flat">Flat Rate</option>
                <option value="on_attendance">On Attendance</option>
              </select>
            </div>
            {headCalcMode === 'fixed' ? (
              <input className="input" type="number" placeholder="Amount (₹)" value={headAmount} onChange={(e) => setHeadAmount(e.target.value)} />
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input className="input" type="number" placeholder="Percent (%)" value={headPercent} onChange={(e) => setHeadPercent(e.target.value)} />
                <select className="input" value={headBasis} onChange={(e) => setHeadBasis(e.target.value as 'basic' | 'gross' | 'monthly_ctc')}>
                  <option value="basic">of Basic</option>
                  <option value="monthly_ctc">of CTC</option>
                  <option value="gross">of Earned Base</option>
                </select>
              </div>
            )}
            <div style={{ background: '#EFF6FF', padding: 10, borderRadius: 10, fontSize: 12.5 }}>
              Preview for {formatMonthYear(month)}: <strong>{showHeadModal === 'benefit' ? '+' : '-'}₹{previewHeadRupees.toFixed(2)}</strong>
            </div>
            <button className="btn btn-primary" onClick={handleSaveHead}>Save Payroll Head</button>
          </div>
        </div>
      )}

      {/* Add Payment Modal */}
      {showPayModal && (
        <div className="modal-backdrop" onClick={() => setShowPayModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <strong style={{ fontSize: 16 }}>Add Payment (Record Only)</strong>
            <input className="input" type="number" placeholder="Amount (₹)" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
            <input className="input" type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
            <select className="input" value={payStatus} onChange={(e) => setPayStatus(e.target.value as PaymentStatus)}>
              <option value="Paid">Paid</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Pending">Pending (Plan — ₹0 settled)</option>
            </select>
            <input className="input" placeholder="Remark" value={payRemark} onChange={(e) => setPayRemark(e.target.value)} />
            <button className="btn btn-orange" onClick={handleSavePayment}>Save Payment</button>
          </div>
        </div>
      )}

      {/* Add Incentive Modal */}
      {showIncModal && (
        <div className="modal-backdrop" onClick={() => setShowIncModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <strong style={{ fontSize: 16 }}>Add Incentive</strong>
            <input className="input" type="date" value={incDate} onChange={(e) => setIncDate(e.target.value)} />
            <input className="input" type="number" placeholder="Incentive Amount (₹)" value={incAmount} onChange={(e) => setIncAmount(e.target.value)} />
            <input className="input" placeholder="Incentive Remark" value={incRemark} onChange={(e) => setIncRemark(e.target.value)} />
            <button className="btn btn-primary" onClick={handleSaveIncentive}>Done</button>
          </div>
        </div>
      )}

      {/* Add Loan Modal */}
      {showLoanModal && (
        <div className="modal-backdrop" onClick={() => setShowLoanModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <strong style={{ fontSize: 16 }}>Add Loan / Advance</strong>
            <input className="input" placeholder="Loan Title" value={loanTitle} onChange={(e) => setLoanTitle(e.target.value)} />
            <input className="input" type="number" placeholder="Loan Amount (₹)" value={loanAmount} onChange={(e) => setLoanAmount(e.target.value)} />
            <select className="input" value={loanMode} onChange={(e) => setLoanMode(e.target.value as 'emi' | 'one_time')}>
              <option value="emi">Monthly EMI</option>
              <option value="one_time">One-Time</option>
            </select>
            {loanMode === 'emi' && (
              <input className="input" type="number" placeholder="Monthly EMI Amount (₹)" value={loanEmi} onChange={(e) => setLoanEmi(e.target.value)} />
            )}
            <input className="input" type="month" value={loanStart} onChange={(e) => setLoanStart(e.target.value)} />
            <button className="btn btn-primary" onClick={handleSaveLoan}>Create Loan Schedule</button>
          </div>
        </div>
      )}

      {/* Real Zoomable PDF Viewer */}
      {pdfConfig && (
        <PdfViewer
          title={pdfConfig.title}
          subtitle={pdfConfig.subtitle}
          fetchUrl={pdfConfig.url}
          onClose={() => setPdfConfig(null)}
          onToast={onToast}
        />
      )}
    </div>
  );
}
