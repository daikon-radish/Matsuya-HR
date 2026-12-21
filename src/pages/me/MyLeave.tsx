import { useState } from 'react';
import { ask, toast } from '../../components/dialogs';
import Icon from '../../components/Icon';
import LoadError from '../../components/LoadError';
import LeaveForm, { openAttachment } from '../../components/LeaveForm';
import { useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/dates';
import { errorMessage, loadHolidays, loadLeaveTypes, useLoad } from '../../lib/data';
import { t, tText } from '../../lib/i18n';
import { computeBalances } from '../../lib/leaveBalance';
import { must, supabase } from '../../lib/supabase';
import { LEAVE_STATUS, type LeaveEntitlement, type LeaveRequest } from '../../lib/types';

const STATUS_BADGE: Record<LeaveRequest['status'], string> = { pending: 'warn', approved: 'ok', rejected: 'danger', cancelled: '' };

export default function MyLeave() {
  const { employee } = useAuth();
  const [year, setYear] = useState(new Date().getFullYear());
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const types = useLoad(loadLeaveTypes, []);
  const holidays = useLoad(loadHolidays, []);
  const data = useLoad(async () => {
    if (!employee) return null;
    const [req, ent] = await Promise.all([
      supabase.from('leave_requests').select('*').eq('employee_id', employee.id).order('start_date', { ascending: false }),
      supabase.from('leave_entitlements').select('*').eq('employee_id', employee.id).gte('year', year - 2).lte('year', year),
    ]);
    return { requests: must(req) as LeaveRequest[], ent: must(ent) as LeaveEntitlement[] };
  }, [employee?.id, year]);

  if (!employee) return null;
  const balances = data.data ? computeBalances(employee, year, types.data ?? [], data.data.ent, data.data.requests) : [];
  const typeName = (code: string) => tText(types.data?.find((x) => x.code === code)?.name ?? code);
  const list = (data.data?.requests ?? []).filter((r) => r.start_date.startsWith(String(year)));

  async function cancel(r: LeaveRequest) {
    if (!(await ask(`${t('Cancel this leave request?')}\n${typeName(r.leave_type)}, ${formatDate(r.start_date)}`, t('Cancel request'), { danger: true }))) return;
    try {
      must(await supabase.from('leave_requests').update({ status: 'cancelled' }).eq('id', r.id));
      toast(t('Request cancelled'));
      data.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('My leave')}</h1>
          <p>{t('Apply for leave and upload your MC. HR will approve it here.')}</p>
        </div>
        <div className="row">
          <select aria-label={t('Year')} value={year} onChange={(e) => setYear(Number(e.target.value))} style={{ width: 100 }}>
            {[year - 1, year, year + 1].map((y) => <option key={y}>{y}</option>)}
          </select>
          <button className="btn btn-primary" onClick={() => setShowForm(true)}>{t('Apply for leave')}</button>
        </div>
      </div>
      {error && <div className="alert error" role="alert">{error}</div>}

      <LoadError from={[data, types, holidays]} />
      <div className="grid grid-4 mb balances">
        {/* Types they don't get (no childcare, say) would only be a row of zeros. */}
        {balances.filter((b) => b.entitlement || b.used || b.pending).map((b) => (
          <div key={b.code} className="card stat">
            <div className="label">{tText(b.name)}</div>
            <div className="value">{b.remaining ?? '—'}<span className="muted small"> {b.entitlement != null && t('of {n} left', { n: b.entitlement })}</span></div>
            {b.carried > 0 && <div className="small muted">{t('incl. {n} carried from {year}, to use this year', { n: b.carried, year: year - 1 })}</div>}
            {b.pending > 0 && <div className="small muted">{t('{n} day(s) pending', { n: b.pending })}</div>}
          </div>
        ))}
      </div>

      <div className="card">
        <h2 className="mb">{t('Requests in {year}', { year })}</h2>
        <div className="table-wrap">
          <table className="table stack-table">
            <thead>
              <tr><th>{t('Type')}</th><th>{t('Dates')}</th><th className="num">{t('Days')}</th><th>{t('Status')}</th><th><span className="sr">{t('Actions')}</span></th></tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <td className="lead">
                    <strong>{typeName(r.leave_type)}</strong>
                    {r.reason && <div className="muted small full">{r.reason}</div>}
                    {r.hr_note && <div className="small full">{t('HR')}: {r.hr_note}</div>}
                  </td>
                  <td className="nowrap" data-label={t('Dates')}>{formatDate(r.start_date)}{r.end_date !== r.start_date && ` – ${formatDate(r.end_date)}`}{r.half_day && ' (½)'}</td>
                  <td className="num" data-label={t('Days')}>{Number(r.days)}</td>
                  <td data-label={t('Status')}><span className={`badge ${STATUS_BADGE[r.status]}`}>{t(LEAVE_STATUS[r.status])}</span></td>
                  <td className="right nowrap acts">
                    {r.attachment_path && <button className="btn btn-ghost btn-sm" onClick={() => openAttachment(r.attachment_path!)}><Icon name="clip" size={14} /> {t('View attachment')}</button>}
                    {r.status === 'pending' && <button className="btn btn-sm" onClick={() => cancel(r)}>{t('Cancel request')}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!list.length && !data.error && <div className="empty">{data.loading ? t('Loading…') : t('No leave requests this year.')}</div>}
        </div>
      </div>

      {showForm && types.data && (
        <LeaveForm
          employees={[employee]}
          fixedEmployeeId={employee.id}
          types={types.data}
          holidays={holidays.data ?? []}
          balancesFor={() => balances}
          asHR={false}
          onClose={() => setShowForm(false)}
          onSaved={() => {
            setShowForm(false);
            data.reload();
          }}
        />
      )}
    </>
  );
}
