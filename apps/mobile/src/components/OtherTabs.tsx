import React, { useEffect, useState } from 'react';
import {
  CheckCircle2, Clock, Copy, ExternalLink, Globe, LogOut, MapPin,
  Plus, RefreshCw, Share2, Video, XCircle,
} from 'lucide-react';
import {
  format12Hour, formatDateShort, formatDurationHHMM, formatINR,
  isValidMeetUrl, t, type AppRequest, type AttendanceDayRecord,
  type Language, type Organization, type WorkTask,
} from '@govyapar/shared';
import { api } from '../api';

/* ─── Personal Attendance / Employee Punch Home ─── */
export function PersonalPunchView({
  employeeId, fullName, date, onToast, onOpenSelfSheet,
}: {
  employeeId: string;
  fullName: string;
  date: string;
  onToast: (m: string) => void;
  onOpenSelfSheet: () => void;
}) {
  const [dayRec, setDayRec] = useState<AttendanceDayRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!employeeId) {
      setDayRec(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await api<{ days: AttendanceDayRecord[] }>(`/api/employees/${employeeId}/attendance?month=${date.slice(0, 7)}`);
      setDayRec(res.days.find((d) => d.date === date) || null);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [employeeId, date]);

  if (!employeeId) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: 24 }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>No personal employee profile linked</div>
        <div style={{ fontSize: 12.5, color: '#5C6B82' }}>
          Tap the hand icon again to return to Staff, and add employees to start tracking attendance.
        </div>
      </div>
    );
  }

  const lastPunch = dayRec?.punches.length ? dayRec.punches[dayRec.punches.length - 1] : null;
  const isPunchedIn = Boolean(lastPunch && !lastPunch.outTime);

  const handlePunch = async (action: 'in' | 'out') => {
    setBusy(true);
    try {
      const key = `${employeeId}-${date}-${action}-${Date.now()}`;
      const res = await api<{ duplicate: boolean; dayRecord: AttendanceDayRecord }>('/api/attendance/punch', {
        method: 'POST',
        body: JSON.stringify({
          action,
          date,
          idempotencyKey: key,
          location: 'Hitech City Office',
          timestamp: `${date}T${new Date().toTimeString().slice(0, 8)}+05:30`,
        }),
      });
      setDayRec(res.dayRecord);
      onToast(action === 'in' ? 'Punched IN successfully (server timestamp)' : 'Punched OUT successfully');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Punch failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="card" style={{ textAlign: 'center', padding: 20 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#5C6B82', textTransform: 'uppercase' }}>
          Personal Attendance · {formatDateShort(date)}
        </div>
        <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{fullName}</div>
        <div style={{ margin: '10px 0 14px', fontSize: 13, color: isPunchedIn ? '#15803D' : '#5C6B82', fontWeight: 600 }}>
          {loading ? 'Loading shift…' : isPunchedIn ? `Currently Punched IN since ${format12Hour(lastPunch?.inTime || null)}` : `Status: ${dayRec?.status.replace('_', ' ').toUpperCase() || 'NOT MARKED'}`}
        </div>
        <button
          className="btn"
          style={{
            width: '100%',
            minHeight: 54,
            fontSize: 16,
            background: isPunchedIn ? '#EA580C' : '#16A34A',
            color: '#FFF',
            borderRadius: 16,
          }}
          disabled={busy || loading}
          onClick={() => handlePunch(isPunchedIn ? 'out' : 'in')}
        >
          <Clock size={20} />
          {busy ? 'Syncing with server…' : isPunchedIn ? 'Punch Out' : 'Punch In'}
        </button>
        <div style={{ display: 'flex', justifyContent: 'space-around', marginTop: 14, fontSize: 12, color: '#5C6B82' }}>
          <div><strong style={{ color: '#18243B', display: 'block', fontSize: 15 }}>{dayRec ? formatDurationHHMM(dayRec.workedMinutes) : '00:00'}</strong>Worked Today</div>
          <div><strong style={{ color: '#18243B', display: 'block', fontSize: 15 }}>{dayRec?.punches.length || 0}</strong>Punch Pairs</div>
        </div>
      </div>

      {dayRec && dayRec.punches.length > 0 && (
        <div className="card">
          <strong style={{ fontSize: 13, display: 'block', marginBottom: 8 }}>Today's Punches</strong>
          {dayRec.punches.map((p, i) => (
            <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: i < dayRec.punches.length - 1 ? '1px solid #F1F5F9' : 'none', fontSize: 13 }}>
              <span><strong style={{ color: '#16A34A' }}>IN</strong> {p.inLabel} → <strong style={{ color: '#D97706' }}>OUT</strong> {p.outLabel || 'Not Marked Out'}</span>
              <strong>{formatDurationHHMM(p.durationMinutes)}</strong>
            </div>
          ))}
        </div>
      )}

      <button className="btn btn-soft" onClick={onOpenSelfSheet}>
        View My Calendar & Payslips
      </button>
    </div>
  );
}

/* ─── Work Tab ─── */
export function WorkTab({ org, onToast }: { org: Organization | null; onToast: (m: string) => void }) {
  const [tasks, setTasks] = useState<WorkTask[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [dueDate, setDueDate] = useState('2026-12-28');
  const [meetUrl, setMeetUrl] = useState('');

  const load = async () => {
    try {
      setTasks(await api<WorkTask[]>('/api/work'));
    } catch { /* ignore */ }
  };
  useEffect(() => { load(); }, []);

  const createTask = async () => {
    if (!title.trim()) { onToast('Task title required'); return; }
    if (meetUrl.trim() && !isValidMeetUrl(meetUrl.trim())) {
      onToast('Meeting link must use https://meet.google.com');
      return;
    }
    try {
      await api('/api/work', {
        method: 'POST',
        body: JSON.stringify({ title, description: desc, dueDate, meetingUrl: meetUrl.trim() || undefined }),
      });
      setTitle(''); setDesc(''); setMeetUrl(''); setShowNew(false);
      onToast('Task created');
      load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed');
    }
  };

  const toggleDone = async (task: WorkTask) => {
    await api(`/api/work/${task.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: task.status === 'Done' ? 'Open' : 'Done' }),
    });
    load();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="section-row">
        <h2>Work & Tasks</h2>
        <button className="btn btn-dark" style={{ minHeight: 36, padding: '0 12px', fontSize: 12 }} onClick={() => setShowNew(true)}>
          <Plus size={14} /> Add Task
        </button>
      </div>

      {tasks.map((task) => (
        <div key={task.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 14, textDecoration: task.status === 'Done' ? 'line-through' : 'none' }}>{task.title}</div>
              <div style={{ fontSize: 12, color: '#5C6B82', marginTop: 2 }}>{task.description}</div>
              <div style={{ fontSize: 11, color: '#5C6B82', marginTop: 4 }}>Due {formatDateShort(task.dueDate)} · {task.assigneeName}</div>
            </div>
            <button
              onClick={() => toggleDone(task)}
              style={{ border: 'none', background: task.status === 'Done' ? '#DCFCE7' : '#EFF6FF', color: task.status === 'Done' ? '#166534' : '#2264EC', borderRadius: 999, padding: '6px 10px', fontSize: 11, fontWeight: 700, cursor: 'pointer', minHeight: 34 }}
            >
              {task.status}
            </button>
          </div>
          {org?.meetingsEnabled && task.meetingUrl && (
            <div style={{ background: '#EFF6FF', borderRadius: 10, padding: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: '#103D68' }}>
                <Video size={15} /> Google Meet · {task.meetingTime || 'Scheduled'}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  onClick={() => { navigator.clipboard?.writeText(task.meetingUrl!); onToast('Meeting link copied'); }}
                  style={{ border: 'none', background: '#FFF', borderRadius: 8, padding: '5px 8px', cursor: 'pointer' }}
                  aria-label="Copy link"
                ><Copy size={13} /></button>
                <button
                  onClick={() => navigator.share?.({ title: task.title, url: task.meetingUrl! }).catch(() => {})}
                  style={{ border: 'none', background: '#FFF', borderRadius: 8, padding: '5px 8px', cursor: 'pointer' }}
                  aria-label="Share link"
                ><Share2 size={13} /></button>
                <a
                  href={task.meetingUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ background: '#2264EC', color: '#FFF', borderRadius: 8, padding: '5px 10px', fontSize: 11, fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                >
                  Join <ExternalLink size={11} />
                </a>
              </div>
            </div>
          )}
        </div>
      ))}

      {showNew && (
        <div className="modal-backdrop" onClick={() => setShowNew(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <strong style={{ fontSize: 16 }}>New Task</strong>
            <input className="input" placeholder="Task title *" value={title} onChange={(e) => setTitle(e.target.value)} />
            <textarea className="input" placeholder="Description" value={desc} onChange={(e) => setDesc(e.target.value)} rows={2} />
            <input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            {org?.meetingsEnabled && (
              <input className="input" placeholder="Optional https://meet.google.com/..." value={meetUrl} onChange={(e) => setMeetUrl(e.target.value)} />
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-outline" style={{ flex: 1 }} onClick={() => setShowNew(false)}>Cancel</button>
              <button className="btn btn-primary" style={{ flex: 1 }} onClick={createTask}>Save Task</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Requests Tab ─── */
export function RequestsTab({
  role, currentEmployeeId, onToast,
}: {
  role: 'admin' | 'manager' | 'employee';
  currentEmployeeId: string;
  onToast: (m: string) => void;
}) {
  const [items, setItems] = useState<AppRequest[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [reqType, setReqType] = useState<'leave' | 'correction' | 'expense'>('leave');
  const [date, setDate] = useState('2026-12-28');
  const [title, setTitle] = useState('');
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState('');

  const load = async () => {
    try { setItems(await api<AppRequest[]>('/api/requests')); } catch { /* ignore */ }
  };
  useEffect(() => { load(); }, []);

  const submit = async () => {
    try {
      await api('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          type: reqType,
          date,
          title: title || `${reqType.toUpperCase()} Request`,
          reason,
          amountPaise: reqType === 'expense' && amount ? Math.round(Number(amount) * 100) : undefined,
        }),
      });
      setShowNew(false); setTitle(''); setReason(''); setAmount('');
      onToast('Request submitted');
      load();
    } catch (err) { onToast(err instanceof Error ? err.message : 'Failed'); }
  };

  const review = async (id: string, decision: 'Approved' | 'Rejected') => {
    try {
      await api(`/api/requests/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, note: decision === 'Approved' ? 'Approved via GoVyapar mobile' : 'Rejected after review' }),
      });
      onToast(`Request ${decision}`);
      load();
    } catch (err) { onToast(err instanceof Error ? err.message : 'Action blocked'); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="section-row">
        <h2>Requests</h2>
        <button className="btn btn-dark" style={{ minHeight: 36, padding: '0 12px', fontSize: 12 }} onClick={() => setShowNew(true)}>
          <Plus size={14} /> New Request
        </button>
      </div>

      {items.map((r) => (
        <div key={r.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', color: '#2264EC' }}>{r.type}</span>
            <span className="status-pill" style={{
              background: r.status === 'Approved' ? '#DCFCE7' : r.status === 'Rejected' ? '#FEE2E2' : '#FEF3C7',
              color: r.status === 'Approved' ? '#166534' : r.status === 'Rejected' ? '#991B1B' : '#92400E',
            }}>{r.status}</span>
          </div>
          <div style={{ fontWeight: 700, fontSize: 14 }}>{r.title}</div>
          <div style={{ fontSize: 12, color: '#5C6B82' }}>{r.employeeName} · {formatDateShort(r.date)}</div>
          {r.amountPaise && <div style={{ fontSize: 13, fontWeight: 700 }}>{formatINR(r.amountPaise)}</div>}
          <div style={{ fontSize: 12.5, color: '#334155' }}>{r.reason}</div>
          {r.reviewNote && <div style={{ fontSize: 11.5, color: '#5C6B82', fontStyle: 'italic' }}>Note: {r.reviewNote}</div>}

          {r.status === 'Pending' && role !== 'employee' && r.employeeId !== currentEmployeeId && (
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <button className="btn" style={{ flex: 1, minHeight: 38, background: '#DCFCE7', color: '#166534' }} onClick={() => review(r.id, 'Approved')}>
                <CheckCircle2 size={15} /> Approve
              </button>
              <button className="btn" style={{ flex: 1, minHeight: 38, background: '#FEE2E2', color: '#991B1B' }} onClick={() => review(r.id, 'Rejected')}>
                <XCircle size={15} /> Reject
              </button>
            </div>
          )}
        </div>
      ))}

      {showNew && (
        <div className="modal-backdrop" onClick={() => setShowNew(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <strong style={{ fontSize: 16 }}>Submit Request</strong>
            <select className="input" value={reqType} onChange={(e) => setReqType(e.target.value as 'leave' | 'correction' | 'expense')}>
              <option value="leave">Leave Request</option>
              <option value="correction">Attendance Correction</option>
              <option value="expense">Expense Claim</option>
            </select>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <input className="input" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
            {reqType === 'expense' && (
              <input className="input" type="number" placeholder="Amount (₹)" value={amount} onChange={(e) => setAmount(e.target.value)} />
            )}
            <textarea className="input" placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-outline" style={{ flex: 1 }} onClick={() => setShowNew(false)}>Cancel</button>
              <button className="btn btn-primary" style={{ flex: 1 }} onClick={submit}>Submit</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Settings Tab ─── */
export function SettingsTab({
  org, lang, role, noAuth, onChangeLang, onOrgUpdated, onResetDemo, onLogout, onToast,
}: {
  org: Organization | null;
  lang: Language;
  role: 'admin' | 'manager' | 'employee';
  noAuth?: boolean;
  onChangeLang: (l: Language) => void;
  onOrgUpdated: (o: Organization) => void;
  onResetDemo: () => void;
  onLogout: () => void;
  onToast: (m: string) => void;
}) {
  const toggleFlag = async (key: 'loansEnabled' | 'meetingsEnabled' | 'locationRequired' | 'liveTrackingEnabled') => {
    if (!org || role !== 'admin') return;
    try {
      const updated = await api<Organization>('/api/org', {
        method: 'PATCH',
        body: JSON.stringify({ [key]: !org[key] }),
      });
      onOrgUpdated(updated);
      onToast('Setting saved');
    } catch (err) { onToast(err instanceof Error ? err.message : 'Failed'); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2 style={{ margin: 0, fontSize: 18 }}>Settings</h2>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}><Globe size={17} /> {t(lang, 'language')}</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button className={`btn ${lang === 'en' ? 'btn-dark' : 'btn-outline'}`} onClick={() => onChangeLang('en')}>English</button>
          <button className={`btn ${lang === 'te' ? 'btn-dark' : 'btn-outline'}`} onClick={() => onChangeLang('te')}>తెలుగు (Telugu)</button>
        </div>
      </div>

      {org && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontWeight: 700 }}>{org.name}</div>
          <div style={{ fontSize: 12, color: '#5C6B82', display: 'flex', gap: 6, alignItems: 'flex-start' }}>
            <MapPin size={14} style={{ flexShrink: 0, marginTop: 2 }} /> {org.address}
          </div>
          <div style={{ fontSize: 12, color: '#5C6B82' }}>Timezone: {org.timezone} · Divisor: {org.divisorPolicy} ({org.fixedDivisor})</div>
        </div>
      )}

      {org && role === 'admin' && (
        <div className="sal-group">
          {[
            { k: 'loansEnabled' as const, label: 'Loans / EMI Module' },
            { k: 'meetingsEnabled' as const, label: 'Work Google Meet Links' },
            { k: 'locationRequired' as const, label: 'Require Location on Punch' },
            { k: 'liveTrackingEnabled' as const, label: 'Opt-in Live Tracking' },
          ].map((item) => (
            <div key={item.k} className="sal-row">
              <span>{item.label}</span>
              <button
                className="btn"
                style={{
                  minHeight: 32,
                  padding: '0 12px',
                  fontSize: 12,
                  background: org[item.k] ? '#DCFCE7' : '#F1F5F9',
                  color: org[item.k] ? '#166534' : '#475569',
                }}
                onClick={() => toggleFlag(item.k)}
              >
                {org[item.k] ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>
      )}

      {org?.demoMode && role === 'admin' && (
        <button className="btn btn-soft" onClick={onResetDemo}>
          <RefreshCw size={16} /> Reset Demo Data (Fixed 23 Dec 2026)
        </button>
      )}

      {!noAuth && (
        <button className="btn btn-danger" onClick={onLogout}>
          <LogOut size={16} /> {t(lang, 'signOut')}
        </button>
      )}
    </div>
  );
}
