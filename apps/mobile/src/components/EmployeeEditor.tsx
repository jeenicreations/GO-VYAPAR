import React, { useState } from 'react';
import { Camera, Check, ChevronDown, ChevronUp, X } from 'lucide-react';
import type { Category, Department, Employee, Role, SalaryTemplate, Shift } from '@govyapar/shared';
import { api } from '../api';

interface EmployeeEditorProps {
  employee: Employee | null; // null = create new
  categories: Category[];
  departments: Department[];
  shifts: Shift[];
  templates: SalaryTemplate[];
  onClose: () => void;
  onSaved: (emp: Employee) => void;
  onToast: (msg: string) => void;
}

export function EmployeeEditor({
  employee, categories, departments, shifts, templates, onClose, onSaved, onToast,
}: EmployeeEditorProps) {
  const [firstName, setFirstName] = useState(employee?.firstName || '');
  const [lastName, setLastName] = useState(employee?.lastName || '');
  const [phone, setPhone] = useState(employee?.phone || '');
  const [email, setEmail] = useState(employee?.email || '');
  const [code, setCode] = useState(employee?.code || '');
  const [designation, setDesignation] = useState(employee?.designation || '');
  const [role, setRole] = useState<Role>(employee?.role || 'employee');
  const [departmentId, setDepartmentId] = useState(employee?.departmentId || '');
  const [categoryId, setCategoryId] = useState(employee?.categoryId || '');
  const [shiftId, setShiftId] = useState(employee?.shiftId || shifts[0]?.id || '');
  const [joiningDate, setJoiningDate] = useState(employee?.joiningDate || '2026-12-23');
  const [payType, setPayType] = useState<'monthly' | 'daily' | 'hourly'>(employee?.payType || 'monthly');
  const [templateId, setTemplateId] = useState(employee?.salaryTemplateId || '');
  const [monthlyRupees, setMonthlyRupees] = useState(employee ? String(employee.monthlyRatePaise / 100) : '');
  const [dailyRupees, setDailyRupees] = useState(employee ? String(employee.dailyRatePaise / 100) : '');
  const [hourlyRupees, setHourlyRupees] = useState(employee ? String(employee.hourlyRatePaise / 100) : '');

  const [secPersonal, setSecPersonal] = useState(true);
  const [secEmployment, setSecEmployment] = useState(Boolean(employee));
  const [secPay, setSecPay] = useState(Boolean(employee));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    setError('');
    if (!firstName.trim()) { setError('First name is required.'); return; }
    if (!phone.trim() || phone.replace(/\D/g, '').length < 7) {
      setError('A valid unique company phone number is required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: phone.trim(),
        email: email.trim(),
        code: code.trim() || undefined,
        designation: designation.trim() || 'Staff',
        role,
        departmentId: departmentId || null,
        categoryId: categoryId || null,
        shiftId: shiftId || null,
        joiningDate,
        payType,
        salaryTemplateId: templateId || null,
        monthlyRatePaise: monthlyRupees ? Math.round(Number(monthlyRupees) * 100) : 0,
        basicPayPaise: monthlyRupees ? Math.round(Number(monthlyRupees) * 60) : 0,
        dailyRatePaise: dailyRupees ? Math.round(Number(dailyRupees) * 100) : 0,
        hourlyRatePaise: hourlyRupees ? Math.round(Number(hourlyRupees) * 100) : 0,
      };
      const saved = employee
        ? await api<Employee>(`/api/employees/${employee.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
        : await api<Employee>('/api/employees', { method: 'POST', body: JSON.stringify(payload) });
      onToast(employee ? 'Employee updated' : 'Employee added');
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="emp-hero" style={{ paddingBottom: 14 }}>
          <div className="hero-top">
            <button className="hero-icon-btn" onClick={onClose} aria-label="Close"><X size={20} /></button>
            <strong style={{ fontSize: 16 }}>{employee ? 'Edit Employee' : 'Add Employee'}</strong>
            <button
              className="hero-icon-btn"
              style={{ background: '#16A34A' }}
              onClick={handleSave}
              disabled={saving}
              aria-label="Save employee"
            >
              <Check size={20} />
            </button>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 4 }}>
            <div style={{ position: 'relative' }}>
              <div className="hero-avatar" style={{ width: 68, height: 68, background: employee?.avatarColor || '#2264EC' }}>
                {(firstName[0] || 'G').toUpperCase()}{(lastName[0] || 'V').toUpperCase()}
              </div>
              <span style={{ position: 'absolute', right: -2, bottom: -2, width: 26, height: 26, borderRadius: '50%', background: '#FFF', color: '#103D68', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Camera size={14} />
              </span>
            </div>
          </div>
        </div>

        <div className="sheet-body">
          {error && <div className="card" style={{ background: '#FEF2F2', color: '#B91C1C', borderColor: '#FECACA', padding: 12 }}>{error}</div>}

          {/* Personal Info */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <button
              onClick={() => setSecPersonal((s) => !s)}
              style={{ width: '100%', padding: '12px 14px', border: 'none', background: '#FFF', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700, fontSize: 14, color: '#18243B', cursor: 'pointer' }}
            >
              <span>Personal Info *</span>
              {secPersonal ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>
            {secPersonal && (
              <div style={{ padding: '0 14px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <label className="field-label">First Name *</label>
                  <input className="input" value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="e.g. Suresh" />
                </div>
                <div>
                  <label className="field-label">Surname</label>
                  <input className="input" value={lastName} onChange={(e) => setLastName(e.target.value)} placeholder="Optional" />
                </div>
                <div>
                  <label className="field-label">Company Phone (Unique) *</label>
                  <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+919876543210" />
                </div>
                <div>
                  <label className="field-label">Email</label>
                  <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Optional" />
                </div>
              </div>
            )}
          </div>

          {/* Employment */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <button
              onClick={() => setSecEmployment((s) => !s)}
              style={{ width: '100%', padding: '12px 14px', border: 'none', background: '#FFF', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700, fontSize: 14, color: '#18243B', cursor: 'pointer' }}
            >
              <span>Employment</span>
              {secEmployment ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>
            {secEmployment && (
              <div style={{ padding: '0 14px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label className="field-label">Employee ID</label>
                    <input className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Auto" />
                  </div>
                  <div>
                    <label className="field-label">Joining Date</label>
                    <input className="input" type="date" value={joiningDate} onChange={(e) => setJoiningDate(e.target.value)} />
                  </div>
                </div>
                <div>
                  <label className="field-label">Designation</label>
                  <input className="input" value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="e.g. Field Executive" />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label className="field-label">Role</label>
                    <select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                      <option value="employee">Employee</option>
                      <option value="manager">Manager</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Category</label>
                    <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                      <option value="">None</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label className="field-label">Department</label>
                    <select className="input" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                      <option value="">None</option>
                      {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Shift</label>
                    <select className="input" value={shiftId} onChange={(e) => setShiftId(e.target.value)}>
                      <option value="">Default / Unassigned</option>
                      {shifts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                </div>
                <div style={{ fontSize: 11.5, color: '#5C6B82', background: '#F8FAFC', padding: 9, borderRadius: 10 }}>
                  Access activation is kept separate from record creation. Passwords are never displayed.
                </div>
              </div>
            )}
          </div>

          {/* Pay */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <button
              onClick={() => setSecPay((s) => !s)}
              style={{ width: '100%', padding: '12px 14px', border: 'none', background: '#FFF', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700, fontSize: 14, color: '#18243B', cursor: 'pointer' }}
            >
              <span>Pay & Template</span>
              {secPay ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>
            {secPay && (
              <div style={{ padding: '0 14px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <label className="field-label">Pay Type</label>
                  <select className="input" value={payType} onChange={(e) => setPayType(e.target.value as 'monthly' | 'daily' | 'hourly')}>
                    <option value="monthly">Monthly</option>
                    <option value="daily">Daily</option>
                    <option value="hourly">Hourly</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Salary Template</label>
                  <select
                    className="input"
                    value={templateId}
                    onChange={(e) => {
                      setTemplateId(e.target.value);
                      const t = templates.find((x) => x.id === e.target.value);
                      if (t) {
                        setPayType(t.payType);
                        setMonthlyRupees(String(t.monthlyCtcPaise / 100));
                        setDailyRupees(String(t.dailyRatePaise / 100));
                        setHourlyRupees(String(t.hourlyRatePaise / 100));
                      }
                    }}
                  >
                    <option value="">Unconfigured / Custom</option>
                    {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </div>
                {payType === 'monthly' && (
                  <div>
                    <label className="field-label">Monthly Salary (₹)</label>
                    <input className="input" type="number" value={monthlyRupees} onChange={(e) => setMonthlyRupees(e.target.value)} placeholder="e.g. 25000" />
                  </div>
                )}
                {payType === 'daily' && (
                  <div>
                    <label className="field-label">Daily Rate (₹)</label>
                    <input className="input" type="number" value={dailyRupees} onChange={(e) => setDailyRupees(e.target.value)} placeholder="e.g. 800" />
                  </div>
                )}
                {payType === 'hourly' && (
                  <div>
                    <label className="field-label">Hourly Rate (₹)</label>
                    <input className="input" type="number" value={hourlyRupees} onChange={(e) => setHourlyRupees(e.target.value)} placeholder="e.g. 200" />
                  </div>
                )}
              </div>
            )}
          </div>

          <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : employee ? 'Save Changes' : 'Create Employee'}
          </button>
        </div>
      </div>
    </div>
  );
}
