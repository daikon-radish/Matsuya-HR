import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ask, askText, toast } from '../../components/dialogs';
import Icon from '../../components/Icon';
import LoadError from '../../components/LoadError';
import LeaveForm, { openAttachment } from '../../components/LeaveForm';
import { formatDate } from '../../lib/dates';
import { errorMessage, loadEmployees, loadHolidays, loadLeaveTypes, useLoad } from '../../lib/data';
import { downloadWorkbook } from '../../lib/excel';
import { computeBalances } from '../../lib/leaveBalance';
import { FIRST_FULL_YEAR } from '../../lib/payroll/leave';
import { inEnglish, t, tText } from '../../lib/i18n';
import { must, supabase } from '../../lib/supabase';
import { LEAVE_STATUS, type LeaveEntitlement, type LeaveRequest } from '../../lib/types';

const STATUS_BADGE: Record<LeaveRequest['status'], string> = { pending: 'warn', approved: 'ok', rejected: 'danger', cancelled: '' };

export default function LeaveAdmin() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [tab, setTab] = useState<'pending' | 'all' | 'balances'>('pending');
  const [filter, setFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const employees = useLoad(() => loadEmployees(), []);
  const types = useLoad(loadLeaveTypes, []);
  const holidays = useLoad(loadHolidays, []);
  const requests = useLoad(
    async () =>
      must(await supabase.from('leave_requests').select('*').or(`status.eq.pending,and(start_date.gte.${year - 2}-01-01,start_date.lte.${year}-12-31)`).order('start_date', { ascending: false })) as LeaveRequest[],
    [year],
  );
  const entitlements = useLoad(async () => must(await supabase.from('leave_entitlements').select('*').gte('year', year - 2).lte('year', year)) as LeaveEntitlement[], [year]);

  const empList = employees.data ?? [];
  const byId = useMemo(() => new Map(empList.map((e) => [e.id, e])), [empList]);
  const typeName = (code: string) => tText(types.data?.find((x) => x.code === code)?.name ?? code);
  const all = requests.data ?? [];
  const pending = all.filter((r) => r.status === 'pending');
  const shown = (tab === 'pending' ? pending : all.filter((r) => r.start_date.startsWith(String(year)))).filter((r) => !filter || r.employee_id === filter);

  const balancesFor = (id: string) => {
    const e = byId.get(id);
    return e ? computeBalances(e, year, types.data ?? [], entitlements.data ?? [], all) : [];
  };
  const tracked = (types.data ?? []).filter((t) => t.track_balance);

  const nameOf = (r: LeaveRequest) => byId.get(r.employee_id)?.full_name ?? '';
  const change = async (r: LeaveRequest, patch: Partial<LeaveRequest>) => {
    must(await supabase.from('leave_requests').update(patch).eq('id', r.id));
    requests.reload();
  };

  async function decide(r: LeaveRequest, status: 'approved' | 'rejected' | 'cancelled') {
    let note: string | null = null;
    if (status === 'rejected') {
      note = await askText(t('Reject leave for {name}?', { name: nameOf(r) }), t('Reason (optional, they will see it)'), t('Reject'));
      if (note === null) return;
    }
    if (status === 'approved') {
      const left = balancesFor(r.employee_id).find((b) => b.code === r.leave_type)?.remaining;
      if (left != null && left < Number(r.days) && !(await ask(`${t('{name} has only {n} day(s) of this leave left.', { name: nameOf(r), n: Math.max(0, left) })}\n${t('This request is for {n} day(s).', { n: Number(r.days) })}`, t('Approve anyway')))) return;
    }
    if (status === 'cancelled' && !(await ask(t("Cancel {name}'s approved leave?", { name: nameOf(r) }), t('Cancel leave'), { danger: true }))) return;
    setError(null);
    try {
      await change(r, { status, hr_note: note || r.hr_note });
      const said = { approved: t('Leave approved for {name}', { name: nameOf(r) }), rejected: t('Leave rejected for {name}', { name: nameOf(r) }), cancelled: t('Leave cancelled for {name}', { name: nameOf(r) }) }[status];
      toast(said, () => change(r, { status: r.status, hr_note: r.hr_note }));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function remove(r: LeaveRequest) {
    if (!(await ask(`${t('Delete this leave record permanently?')}\n${nameOf(r)}, ${formatDate(r.start_date)}`, t('Delete record'), { danger: true }))) return;
    try {
      if (r.attachment_path) await supabase.storage.from('leave-attachments').remove([r.attachment_path]);
      must(await supabase.from('leave_requests').delete().eq('id', r.id));
      toast(t('Record deleted'));
      requests.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function exportExcel() {
    const reqRows = all
      .filter((r) => r.start_date.startsWith(String(year)))
      .map((r) => [byId.get(r.employee_id)?.full_name ?? '', typeName(r.leave_type), r.start_date, r.end_date, Number(r.days), r.status, r.reason ?? '', r.hr_note ?? '']);
    const balRows = empList.filter((e) => e.active).map((e) => {
      const b = balancesFor(e.id);
      return [e.full_name, ...tracked.flatMap((t) => {
        const x = b.find((y) => y.code === t.code);
        return [x?.entitlement ?? '', x?.used ?? 0, x?.remaining ?? ''];
      })];
    });
    downloadWorkbook(`Leave ${year}.xlsx`, [
      { name: 'Balances', rows: [['Employee', ...tracked.flatMap((t) => [`${t.code} entitled`, `${t.code} used`, `${t.code} left`])], ...balRows], widths: [24, ...tracked.flatMap(() => [11, 9, 9])] },
      { name: 'Requests', rows: [['Employee', 'Type', 'From', 'To', 'Days', 'Status', 'Reason', 'HR note'], ...reqRows], widths: [24, 22, 11, 11, 6, 10, 30, 30] },
    ]);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('Leave')}</h1>
          <p>{t('Approve requests, record MC and leave, and track balances.')}</p>
        </div>
        <div className="row">
          <select aria-label={t('Year')} value={year} onChange={(e) => setYear(Number(e.target.value))} style={{ width: 100 }}>
            {[year - 1, year, year + 1].map((y) => <option key={y}>{y}</option>)}
          </select>
          <button className="btn" onClick={() => inEnglish(exportExcel)}>{t('Export to Excel')}</button>
          <button className="btn btn-primary" onClick={() => setShowForm(true)}>{t('Record leave')}</button>
        </div>
      </div>
      {error && <div className="alert error" role="alert">{error}</div>}
      <LoadError from={[employees, types, holidays, requests, entitlements]} />
      <div className="tabs">
        <button aria-current={tab === 'pending' || undefined} className={tab === 'pending' ? 'active' : ''} onClick={() => setTab('pending')}>{t('Pending ({n})', { n: pending.length })}</button>
        <button aria-current={tab === 'all' || undefined} className={tab === 'all' ? 'active' : ''} onClick={() => setTab('all')}>{t('All requests')}</button>
        <button aria-current={tab === 'balances' || undefined} className={tab === 'balances' ? 'active' : ''} onClick={() => setTab('balances')}>{t('Balances')}</button>
      </div>

      {tab !== 'balances' ? (
        <div className="card">
          <div className="card-head">
            <h2>{tab === 'pending' ? t('Waiting for approval') : t('{year} requests', { year })}</h2>
            <select aria-label={t('Employee')} value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: 220 }}>
              <option value="">{t('All employees')}</option>
              {empList.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
            </select>
          </div>
          <div className="table-wrap">
            <table className="table stack-table">
              <thead>
                <tr><th>{t('Employee')}</th><th>{t('Type')}</th><th>{t('Dates')}</th><th className="num">{t('Days')}</th><th>{t('Reason')}</th>{tab === 'all' && <th>{t('Status')}</th>}<th><span className="sr">{t('Actions')}</span></th></tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const bal = r.status === 'pending' ? balancesFor(r.employee_id).find((b) => b.code === r.leave_type) : undefined;
                  return (
                    <tr key={r.id}>
                      <td className="lead"><strong>{nameOf(r)}</strong></td>
                      <td data-label={t('Type')}>{typeName(r.leave_type)}</td>
                      <td className="nowrap" data-label={t('Dates')}>{formatDate(r.start_date)}{r.end_date !== r.start_date && ` – ${formatDate(r.end_date)}`}{r.half_day && ' (½)'}</td>
                      <td className="num" data-label={t('Days')}>
                        <span>
                          {Number(r.days)}
                          {bal?.remaining != null && <span className={`small ${bal.remaining < Number(r.days) ? 'short' : 'muted'}`}> ({t('{n} left', { n: Math.max(0, bal.remaining) })})</span>}
                        </span>
                      </td>
                      <td data-label={t('Reason')}>{(r.reason || r.attachment_path || r.hr_note) && (
                        <span>
                          {r.reason}
                          {r.attachment_path && <span className="block"><button type="button" className="btn-link link" onClick={() => openAttachment(r.attachment_path!)}><Icon name="clip" size={14} /> {t('View attachment')}</button></span>}
                          {r.hr_note && <span className="block muted small">{t('HR')}: {r.hr_note}</span>}
                        </span>
                      )}</td>
                      {tab === 'all' && <td data-label={t('Status')}><span className={`badge ${STATUS_BADGE[r.status]}`}>{t(LEAVE_STATUS[r.status])}</span></td>}
                      <td className="right nowrap acts">
                        {r.status === 'pending' && (
                          <>
                            <button className="btn btn-sm btn-primary" onClick={() => decide(r, 'approved')}>{t('Approve')}</button>{' '}
                            <button className="btn btn-sm" onClick={() => decide(r, 'rejected')}>{t('Reject')}</button>
                          </>
                        )}
                        {r.status === 'approved' && <button className="btn btn-sm" onClick={() => decide(r, 'cancelled')}>{t('Cancel leave')}</button>}
                        {/* Deleting is for mistakes, so it isn't next to Approve. */}
                        {tab === 'all' && r.status !== 'pending' && <>{' '}<button className="btn btn-sm btn-ghost btn-icon" onClick={() => remove(r)} title={t('Delete record')} aria-label={t('Delete record')}><Icon name="trash" /></button></>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!shown.length && !requests.error && <div className="empty">{requests.loading ? t('Loading…') : tab === 'pending' ? t('Nothing waiting.') : t('No leave this year.')}</div>}
          </div>
        </div>
      ) : (
        <div className="card">
          {year - 1 < FIRST_FULL_YEAR && year >= FIRST_FULL_YEAR && <div className="alert info" role="status">{t('Annual leave carried from {year} isn\'t counted automatically, because leave taken before the app isn\'t recorded. Click each name to type in their carried days (up to 7).', { year: year - 1 })}</div>}
          <p className="muted small">{t('Days left of the days available in {year}. Annual leave includes up to 7 days carried from last year; hospitalisation includes medical leave. Click a name to see how it was worked out or to change it.', { year })}</p>
          <div className="table-wrap">
            <table className="table stack-table">
              <thead>
                <tr>
                  <th>{t('Employee')}</th>
                  {tracked.map((x) => <th key={x.code} className="num">{tText(x.name)}</th>)}
                </tr>
              </thead>
              <tbody>
                {empList.filter((e) => e.active).map((e) => {
                  const b = balancesFor(e.id);
                  return (
                    <tr key={e.id}>
                      <td className="lead"><Link className="btn-link" to={`/hr/employees/${e.id}?tab=leave`} title={t('See or change their leave')}><strong>{e.full_name}</strong></Link></td>
                      {tracked.map((type) => {
                        const x = b.find((y) => y.code === type.code);
                        return (
                          <td key={type.code} className="num" data-label={tText(type.name)}>
                            <span>{x?.entitlement == null ? '—' : <><strong className={x.remaining! < 0 ? 'short' : ''}>{x.remaining}</strong><span className="muted"> / {x.entitlement}</span>{x.carried > 0 && <span className="block small muted">{t('incl. {n} carried', { n: x.carried })}</span>}{(x.custom || x.customCarry) && <span className="block small muted">{t('set by hand')}</span>}</>}</span>
                            {x?.pending ? <div className="small muted">{t('{n} day(s) pending', { n: x.pending })}</div> : null}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showForm && types.data && (
        <LeaveForm
          employees={empList}
          types={types.data}
          holidays={holidays.data ?? []}
          balancesFor={balancesFor}
          asHR
          onClose={() => setShowForm(false)}
          onSaved={() => {
            setShowForm(false);
            requests.reload();
          }}
        />
      )}
    </>
  );
}
