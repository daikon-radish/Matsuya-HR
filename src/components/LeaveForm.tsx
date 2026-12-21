import { useMemo, useState } from 'react';
import { formatDate, todayYMD } from '../lib/dates';
import { errorMessage } from '../lib/data';
import type { Balance } from '../lib/leaveBalance';
import { annualLeaveFrom, countLeaveDays } from '../lib/payroll/leave';
import { t, tText, type Key } from '../lib/i18n';
import { must, supabase } from '../lib/supabase';
import type { Employee, Holiday, LeaveType } from '../lib/types';
import { toast, toastError } from './dialogs';
import Modal from './Modal';

interface Props {
  /** HR can pick anyone; employees only themselves */
  employees: Employee[];
  fixedEmployeeId?: string;
  types: LeaveType[];
  holidays: Holiday[];
  /** Balances for the chosen employee (for a remaining-days hint) */
  balancesFor: (employeeId: string) => Balance[];
  asHR: boolean;
  onClose: () => void;
  onSaved: () => void;
}

/** What the Employee Handbook says about each type, shown when it's chosen */
const LEAVE_RULES = {
  AL: 'Apply preferably 2 weeks ahead.',
  MC: 'Tell your manager the same day, and hand in the original medical certificate when you are back.',
  HOSP: 'For a hospital stay, day surgery or quarantine. Attach the hospital letter.',
  CHILDCARE: '6 days a year for a Singapore Citizen child under 7 (or a youngest child aged 7–12), otherwise 2 days.',
  MARRIAGE: '3 working days in a row for your first legal marriage, once you are confirmed. Attach the marriage certificate.',
  MATERNITY: '16 weeks if the child is a Singapore Citizen, otherwise 12 (the last 4 unpaid). Tell your manager at least 4 weeks before.',
  PATERNITY: '4 weeks if the child is a Singapore Citizen and you are married to the mother, otherwise 2 working days. Apply 4 weeks ahead.',
  SPL: '10 weeks shared between both parents of a Singapore Citizen child born from 1 April 2026, 5 weeks each unless you tell HR otherwise.',
  INFANTCARE: '12 unpaid days a year for a Singapore Citizen child under 2.',
  ADOPTION: '12 weeks for an adopted Singapore Citizen child under 12 months.',
  COMPASSIONATE: '3 working days in a row on the death of an immediate or 2nd-degree family member. Attach the death certificate or hospital letter.',
  NS: 'For reservist duty or national service. Give HR a copy of the notice for the make-up pay claim.',
} satisfies Record<string, Key>;

export default function LeaveForm({ employees, fixedEmployeeId, types, holidays, balancesFor, asHR, onClose, onSaved }: Props) {
  const [employeeId, setEmployeeId] = useState(fixedEmployeeId ?? '');
  const [type, setType] = useState(types[0]?.code ?? 'AL');
  const [start, setStart] = useState(todayYMD());
  const [end, setEnd] = useState(todayYMD());
  const [halfDay, setHalfDay] = useState(false);
  const [reason, setReason] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [approveNow, setApproveNow] = useState(asHR);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const emp = employees.find((e) => e.id === employeeId);
  const holidaySet = useMemo(() => new Set(holidays.map((h) => h.date)), [holidays]);
  const days = emp ? countLeaveDays(start, end < start ? start : end, halfDay && start === end, emp.work_days, holidaySet) : 0;
  const balance = emp ? balancesFor(emp.id).find((b) => b.code === type) : undefined;
  const isSick = type === 'MC' || type === 'HOSP';
  const needsProof = isSick || ['MARRIAGE', 'COMPASSIONATE', 'PATERNITY', 'NS'].includes(type);
  // Employment Act: annual leave can be taken only after 3 months' service
  const tooNewForAL = emp && type === 'AL' && start < annualLeaveFrom(emp);
  const short = balance?.remaining != null && balance.remaining - days < 0;

  async function submit() {
    if (!employeeId) return setError(t('Choose an employee.'));
    if (end < start) return setError(t('End date is before start date.'));
    if (days === 0) return setError(t('Those dates are all rest days or public holidays, so no leave is needed.'));
    // The handbook: annual leave only after probation, and none borrowed from next year. HR can still record it.
    if (!asHR && tooNewForAL) return setError(t('Annual leave can be taken from {date}, when your probation ends.', { date: formatDate(annualLeaveFrom(emp!)) }));
    if (!asHR && type === 'AL' && short) return setError(t("You have {n} day(s) of annual leave left. Leave from next year can't be taken early.", { n: balance!.remaining! }));
    setBusy(true);
    setError(null);
    try {
      let attachment_path: string | null = null;
      if (file) {
        const safe = file.name.replace(/[^\w.-]+/g, '_');
        attachment_path = `${employeeId}/${crypto.randomUUID()}-${safe}`;
        const { error: upErr } = await supabase.storage.from('leave-attachments').upload(attachment_path, file);
        if (upErr) throw new Error(t('Upload failed: {error}', { error: upErr.message }));
      }
      must(
        await supabase.from('leave_requests').insert({
          employee_id: employeeId,
          leave_type: type,
          start_date: start,
          end_date: end,
          half_day: halfDay && start === end,
          reason: reason || null,
          attachment_path,
          status: asHR && approveNow ? 'approved' : 'pending',
        }),
      );
      toast(asHR ? t('Leave recorded') : t('Request sent to HR'));
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={asHR ? t('Record leave') : t('Apply for leave')}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>{t('Cancel')}</button>
          <button className="btn btn-primary" onClick={submit} disabled={busy}>{busy ? t('Saving…') : asHR ? t('Save') : t('Submit request')}</button>
        </>
      }
    >
      {error && <div className="alert error" role="alert">{error}</div>}
      <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
        {!fixedEmployeeId && (
          <label className="field span-3">
            {t('Employee')}
            <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
              <option value="">{t('Choose…')}</option>
              {employees.filter((e) => e.active).map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
            </select>
          </label>
        )}
        <label className="field span-3">
          {t('Leave type')}
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {types.map((x) => <option key={x.code} value={x.code}>{tText(x.name)}</option>)}
          </select>
          {type in LEAVE_RULES && <span className="hint">{tText(LEAVE_RULES[type as keyof typeof LEAVE_RULES])}</span>}
        </label>
        <label className="field">
          {t('From')}
          <input type="date" value={start} onChange={(e) => { setStart(e.target.value); if (end < e.target.value) setEnd(e.target.value); }} />
        </label>
        <label className="field">
          {t('To')}
          <input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
        </label>
        {start === end && (
          <label className="check span-3">
            <input type="checkbox" checked={halfDay} onChange={(e) => setHalfDay(e.target.checked)} /> {t('Half day')}
          </label>
        )}
        <div className="span-3">
          {emp && (
            <div className="alert info" role="status" style={{ marginBottom: 0 }}>
              {days === 1 ? t('1 working day') : t('{n} working days', { n: days })}
              {balance?.remaining != null && <> · {t('{n} {leave} left this year', { n: balance.remaining, leave: tText(balance.name).toLowerCase() })}{short && <strong> {t('(not enough)')}</strong>}</>}
            </div>
          )}
          {tooNewForAL && (
            <div className="alert warn" role="status" style={{ marginTop: 8, marginBottom: 0 }}>
              {t('{name} can take annual leave from {from}, when their probation ends.', { name: emp.full_name, from: formatDate(annualLeaveFrom(emp)) })}
            </div>
          )}
        </div>
        <label className="field span-3">
          {isSick ? t('Reason') : t('Reason (optional)')}
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <label className="field span-3">
          {isSick ? t('Medical certificate (photo or PDF)') : needsProof ? t('Certificate or letter (photo or PDF)') : t('Attachment (optional)')}
          <input type="file" accept="image/*,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        {asHR && (
          <label className="check span-3">
            <input type="checkbox" checked={approveNow} onChange={(e) => setApproveNow(e.target.checked)} /> {t('Mark as approved')}
          </label>
        )}
      </div>
    </Modal>
  );
}

export async function openAttachment(path: string) {
  // Open the tab during the click: phone browsers (Safari) block tabs opened after waiting on the network.
  const win = window.open('', '_blank');
  if (win) win.opener = null;
  const { data, error } = await supabase.storage.from('leave-attachments').createSignedUrl(path, 120);
  if (error) {
    win?.close();
    return toastError(error);
  }
  if (win) win.location.href = data.signedUrl;
  else window.location.href = data.signedUrl;
}
