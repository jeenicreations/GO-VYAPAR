import React, { useMemo, useState } from 'react';
import { Download, X } from 'lucide-react';
import { inclusiveDayCount, type Category, type Employee } from '@govyapar/shared';
import { downloadFile } from '../api';

export function PayslipExportModal({
  month, defaultDate, categories, employees, onClose, onToast,
}: {
  month: string;
  defaultDate: string;
  categories: Category[];
  employees: Employee[];
  onClose: () => void;
  onToast: (m: string) => void;
}) {
  const [mode, setMode] = useState<'month' | 'single_date' | 'weekly'>('month');
  const [selMonth, setSelMonth] = useState(month);
  const [selDate, setSelDate] = useState(defaultDate);
  const [weekStart, setWeekStart] = useState('2026-12-17');
  const [weekEnd, setWeekEnd] = useState('2026-12-23');

  const [catSearch, setCatSearch] = useState('');
  const [selectedCats, setSelectedCats] = useState<Set<string>>(() => new Set(categories.map((c) => c.id)));
  const [empSearch, setEmpSearch] = useState('');
  const [selectedEmps, setSelectedEmps] = useState<Set<string>>(() => new Set(employees.map((e) => e.id)));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const visibleCats = useMemo(
    () => categories.filter((c) => c.name.toLowerCase().includes(catSearch.toLowerCase())),
    [categories, catSearch]
  );

  const visibleEmps = useMemo(
    () =>
      employees.filter((e) => {
        const matchCat = !e.categoryId || selectedCats.has(e.categoryId);
        const matchQ = e.fullName.toLowerCase().includes(empSearch.toLowerCase()) || e.code.toLowerCase().includes(empSearch.toLowerCase());
        return matchCat && matchQ;
      }),
    [employees, selectedCats, empSearch]
  );

  const resolvedSelectedIds = useMemo(
    () => visibleEmps.filter((e) => selectedEmps.has(e.id)).map((e) => e.id),
    [visibleEmps, selectedEmps]
  );

  const toggleCat = (id: string) => {
    setSelectedCats((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleEmp = (id: string) => {
    setSelectedEmps((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const weekSpan = mode === 'weekly' && weekStart && weekEnd ? inclusiveDayCount(weekStart, weekEnd) : 0;
  const weeklyInvalid = mode === 'weekly' && (weekSpan < 1 || weekSpan > 7);

  const handleGenerate = async () => {
    setErr('');
    if (resolvedSelectedIds.length === 0) { setErr('Select at least one employee.'); return; }
    if (weeklyInvalid) { setErr(`Weekly range must be 1 to 7 inclusive days (got ${weekSpan}).`); return; }
    setBusy(true);
    try {
      const fn = await downloadFile('/api/exports/payslips-xlsx', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          month: selMonth,
          date: selDate,
          startDate: weekStart,
          endDate: weekEnd,
          employeeIds: resolvedSelectedIds,
        }),
      });
      onToast(`Downloaded ${fn}`);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-modal-backdrop" onClick={onClose}>
      <div className="w-modal" onClick={(e) => e.stopPropagation()}>
        <div className="w-modal-head">
          <div>
            <strong style={{ fontSize: 16 }}>Generate Payslip Report (Excel)</strong>
            <div style={{ fontSize: 12, color: '#64748B' }}>Select period mode, categories and eligible employees</div>
          </div>
          <button className="w-btn" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>

        <div className="w-modal-body">
          {err && <div style={{ background: '#FEF2F2', color: '#B91C1C', padding: '8px 12px', borderRadius: 8, marginBottom: 12 }}>{err}</div>}
          <div className="export-3col">
            {/* LEFT: Period Mode */}
            <div className="export-col">
              <strong style={{ fontSize: 12.5 }}>1. Select Period Mode</strong>
              <label className={`mode-opt ${mode === 'month' ? 'active' : ''}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="radio" checked={mode === 'month'} onChange={() => setMode('month')} />
                  <strong>Month Selection (Full Payslip)</strong>
                </div>
                <input className="w-input" type="month" value={selMonth} onChange={(e) => setSelMonth(e.target.value)} disabled={mode !== 'month'} />
              </label>

              <label className={`mode-opt ${mode === 'single_date' ? 'active' : ''}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="radio" checked={mode === 'single_date'} onChange={() => setMode('single_date')} />
                  <strong>Single Date (Per Day Earnings)</strong>
                </div>
                <input className="w-input" type="date" value={selDate} onChange={(e) => setSelDate(e.target.value)} disabled={mode !== 'single_date'} />
              </label>

              <label className={`mode-opt ${mode === 'weekly' ? 'active' : ''}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="radio" checked={mode === 'weekly'} onChange={() => setMode('weekly')} />
                  <strong>Weekly Payments (Up to 7 Days)</strong>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <input className="w-input" type="date" value={weekStart} onChange={(e) => setWeekStart(e.target.value)} disabled={mode !== 'weekly'} />
                  <input className="w-input" type="date" value={weekEnd} onChange={(e) => setWeekEnd(e.target.value)} disabled={mode !== 'weekly'} />
                </div>
                {mode === 'weekly' && (
                  <span style={{ fontSize: 11.5, color: weeklyInvalid ? '#DC2626' : '#16A34A', fontWeight: 600 }}>
                    {weeklyInvalid ? `Invalid: ${weekSpan} days (max 7 inclusive)` : `${weekSpan} inclusive days`}
                  </span>
                )}
              </label>
            </div>

            {/* MIDDLE: Categories */}
            <div className="export-col">
              <strong style={{ fontSize: 12.5 }}>2. Categories ({selectedCats.size}/{categories.length})</strong>
              <input className="w-input" placeholder="Search categories…" value={catSearch} onChange={(e) => setCatSearch(e.target.value)} />
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={selectedCats.size === categories.length && categories.length > 0}
                  onChange={(e) => setSelectedCats(e.target.checked ? new Set(categories.map((c) => c.id)) : new Set())}
                />
                Select All Categories
              </label>
              {visibleCats.map((c) => (
                <label key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                  <input type="checkbox" checked={selectedCats.has(c.id)} onChange={() => toggleCat(c.id)} />
                  <span>{c.name}</span>
                </label>
              ))}
            </div>

            {/* RIGHT: Employees */}
            <div className="export-col">
              <strong style={{ fontSize: 12.5 }}>3. Selected ({resolvedSelectedIds.length})</strong>
              <input className="w-input" placeholder="Search employee…" value={empSearch} onChange={(e) => setEmpSearch(e.target.value)} />
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={visibleEmps.length > 0 && visibleEmps.every((e) => selectedEmps.has(e.id))}
                  onChange={(e) => {
                    if (e.target.checked) setSelectedEmps(new Set(visibleEmps.map((x) => x.id)));
                    else setSelectedEmps(new Set());
                  }}
                />
                Select All ({visibleEmps.length})
              </label>
              {visibleEmps.map((e) => (
                <label key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 12.5 }}>
                  <input type="checkbox" checked={selectedEmps.has(e.id)} onChange={() => toggleEmp(e.id)} />
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.fullName}</span>
                  <span style={{ fontSize: 10.5, color: '#64748B' }}>{e.code}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="w-modal-foot">
          <button className="w-btn" onClick={onClose}>Cancel</button>
          <button
            className="w-btn w-btn-primary"
            disabled={busy || resolvedSelectedIds.length === 0 || weeklyInvalid}
            onClick={handleGenerate}
          >
            <Download size={15} />
            {busy ? 'Generating .xlsx…' : `Generate Payslip Report (Excel)`}
          </button>
        </div>
      </div>
    </div>
  );
}
