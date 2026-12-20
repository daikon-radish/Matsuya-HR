import { Link } from 'react-router-dom';
import Icon from '../../components/Icon';
import LoadError from '../../components/LoadError';
import { addDays, eachDay, formatDate, formatDay, formatDayShort, monthName, todayYMD } from '../../lib/dates';
import { employeeColor, hhmm, loadEmployees, loadHolidays, loadLeaveTypes, useLoad } from '../../lib/data';
import { missingDetails } from '../../lib/employeeSheet';
import { t, tText } from '../../lib/i18n';
import { must, supabase } from '../../lib/supabase';
import type { LeaveRequest, PayrollRun, Shift } from '../../lib/types';

export default function Dashboard() {
  const today = todayYMD();
  const now = new Date();
  const lastMonth = now.getMonth() === 0 ? { year: now.getFullYear() - 1, month: 12 } : { year: now.getFullYear(), month: now.getMonth() };
  const employees = useLoad(() => loadEmployees(true), []);
  const holidays = useLoad(loadHolidays, []);
  const types = useLoad(loadLeaveTypes, []);
  const data = useLoad(async () => {
    const [shifts, leave, pending, unconfirmed, runs] = await Promise.all([
      supabase.from('shifts').select('*').gte('date', today).lte('date', addDays(today, 6)).order('date').order('start_time'),
      supabase.from('leave_requests').select('*').eq('status', 'approved').lte('start_date', addDays(today, 6)).gte('end_date', today),
      supabase.from('leave_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('shifts').select('id', { count: 'exact', head: true }).eq('status', 'scheduled').gte('date', `${today.slice(0, 7)}-01`).lt('date', today),
      supabase.from('payroll_runs').select('*').order('year', { ascending: false }).order('month', { ascending: false }).limit(3),
    ]);
    return {
      shifts: must(shifts) as Shift[],
      leave: must(leave) as LeaveRequest[],
      pending: pending.count ?? 0,
      unconfirmed: unconfirmed.count ?? 0,
      runs: must(runs) as PayrollRun[],
    };
  }, [today]);

  const byId = new Map((employees.data ?? []).map((e) => [e.id, e]));
  const onDay = (d: string) => (data.data?.shifts ?? []).filter((s) => s.date === d && s.status !== 'absent' && byId.has(s.employee_id));
  const typeName = (code: string) => tText(types.data?.find((x) => x.code === code)?.name ?? code);
  const upcomingHolidays = (holidays.data ?? []).filter((h) => h.date >= today).slice(0, 3);
  const lastRun = data.data?.runs.find((r) => r.year === lastMonth.year && r.month === lastMonth.month);
  const incomplete = (employees.data ?? []).filter((e) => missingDetails(e).length).length;
  const ready = Boolean(data.data && employees.data);

  const todo = [
    { show: data.data?.pending, to: '/hr/leave', text: t('{n} leave request(s) to approve', { n: data.data?.pending ?? 0 }), action: t('Review') },
    { show: data.data?.unconfirmed, to: '/hr/timesheets', text: t('{n} past shift(s) to confirm this month', { n: data.data?.unconfirmed ?? 0 }), action: t('Open Timesheets') },
    { show: incomplete, to: '/hr/employees', text: t('{n} employee(s) with details missing', { n: incomplete }), action: t('Open Employees') },
    {
      show: lastRun?.status !== 'finalized', to: `/hr/payroll/${lastMonth.year}/${lastMonth.month}`,
      text: lastRun ? t('{month} payroll is still a draft', { month: monthName(lastMonth.month) }) : t("{month} payroll hasn't been started", { month: monthName(lastMonth.month) }), action: t('Open Payroll'),
    },
  ].filter((x) => x.show);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('Dashboard')}</h1>
          <p>{formatDay(today)}</p>
        </div>
      </div>
      <LoadError from={[data, employees, holidays, types]} />
      {!ready ? !data.error && !employees.error && <div className="loading">{t('Loading…')}</div> : (
        <>
          <div className="card">
            <h2 className="mb">{t('To do')}</h2>
            {todo.length ? (
              <ul className="todo">
                {todo.map((x) => <li key={x.to}><Link to={x.to}><span>{x.text}</span><span className="go">{x.action} <Icon name="chevron" size={14} /></span></Link></li>)}
              </ul>
            ) : <p className="all-done"><Icon name="check" /> {t("You're all caught up.")}</p>}
          </div>

          <div className="grid grid-2 mt dash">
            <div className="card">
              <div className="card-head">
                <h2>{t('Working today')} <span className="muted">({new Set(onDay(today).map((s) => s.employee_id)).size})</span></h2>
                <Link to="/hr/roster">{t('Open the roster')}</Link>
              </div>
              {onDay(today).length ? (
                <ul className="people">
                  {onDay(today).map((s) => (
                    <li key={s.id}><span><span className="dot" style={{ background: employeeColor(byId.get(s.employee_id)!) }} />{byId.get(s.employee_id)!.full_name}</span><span className="num">{hhmm(s.start_time)}–{hhmm(s.end_time)}</span></li>
                  ))}
                </ul>
              ) : <p className="muted">{t('Nobody is rostered today.')}</p>}

              <h3 className="mt">{t('Next 6 days')}</h3>
              <dl className="week">
                {eachDay(addDays(today, 1), addDays(today, 6)).map((d) => (
                  <div key={d}>
                    <dt>{formatDayShort(d)}</dt>
                    <dd>{onDay(d).length ? [...new Set(onDay(d).map((s) => byId.get(s.employee_id)!.full_name))].join(', ') : <span className="muted">{t('No shifts rostered.')}</span>}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="stack">
              <div className="card">
                <h2 className="mb">{t('On leave this week')}</h2>
                {data.data!.leave.length ? (
                  <ul className="people">
                    {data.data!.leave.map((l) => (
                      <li key={l.id}>
                        <span><strong>{byId.get(l.employee_id)?.full_name}</strong><br /><span className="muted small">{typeName(l.leave_type)}</span></span>
                        <span>{formatDate(l.start_date)}{l.end_date !== l.start_date && ` – ${formatDate(l.end_date)}`}{l.start_date <= today && <span className="badge info" style={{ marginLeft: 6 }}>{t('Today')}</span>}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="muted">{t('Nobody on leave this week.')}</p>}
              </div>
              <div className="card">
                <h2 className="mb">{t('Upcoming public holidays')}</h2>
                {upcomingHolidays.length ? (
                  <ul className="people">{upcomingHolidays.map((h) => <li key={h.date}><span>{tText(h.name)}</span><span className="muted">{formatDay(h.date)}</span></li>)}</ul>
                ) : <p className="muted">{t('None entered. Add them in Settings.')}</p>}
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
