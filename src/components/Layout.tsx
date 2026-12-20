import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { t, tText } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { ROLE_LABELS } from '../lib/types';
import LangSwitch from './LangSwitch';

export default function Layout() {
  const { isHR, isManager, profile, employee, session, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [pendingLeave, setPendingLeave] = useState(0);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);

  useEffect(() => {
    if (!isHR) return;
    supabase
      .from('leave_requests')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending')
      .then(({ count }) => setPendingLeave(count ?? 0));
  }, [isHR, location.pathname]);

  return (
    <div className="shell">
      <div className="mobile-bar">
        <div className="brand" style={{ padding: 0 }}>
          <span className="brand-mark">M</span> Matsuya HR
        </div>
        <button className="btn btn-sm" style={{ background: 'transparent', color: '#fff' }} onClick={() => setOpen(true)}>
          {t('Menu')}
        </button>
      </div>
      <aside className={`sidebar${open ? ' open' : ''}`}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="brand">
            <span className="brand-mark">M</span> Matsuya HR
          </div>
          {open && (
            <button className="btn btn-sm" onClick={() => setOpen(false)}>
              {t('Close')}
            </button>
          )}
        </div>
        <nav className="nav">
          {isHR && (
            <>
              <div className="nav-section">{t('HR')}</div>
              <NavLink to="/hr" end>{t('Dashboard')}</NavLink>
              <NavLink to="/hr/roster">{t('Roster')}</NavLink>
              <NavLink to="/hr/timesheets">{t('Timesheets')}</NavLink>
              <NavLink to="/hr/leave">
                {t('Leave')} {pendingLeave > 0 && <span className="count">{pendingLeave}</span>}
              </NavLink>
              <NavLink to="/hr/payroll">{t('Payroll')}</NavLink>
              <NavLink to="/hr/employees">{t('Employees')}</NavLink>
              <NavLink to="/hr/settings">{t('Settings')}</NavLink>
            </>
          )}
          {isManager && (
            <>
              <div className="nav-section">{t('Restaurant')}</div>
              <NavLink to="/hr/timesheets/clock-ins">{t('Daily clock-ins')}</NavLink>
              <NavLink to="/hr/timesheets" end>{t('Timesheets')}</NavLink>
              <NavLink to="/hr/roster">{t('Roster')}</NavLink>
            </>
          )}
          {employee && (
            <>
              <div className="nav-section">{isHR || isManager ? t('Me') : t('Menu')}</div>
              <NavLink to="/me" end>{t('Home')}</NavLink>
              <NavLink to="/me/shifts">{t('My shifts')}</NavLink>
              <NavLink to="/me/availability">{t('My availability')}</NavLink>
              <NavLink to="/me/leave">{t('My leave')}</NavLink>
              <NavLink to="/me/payslips">{t('My payslips')}</NavLink>
            </>
          )}
          <div className="nav-section">{t('Account')}</div>
          <NavLink to="/account/password">{t('Change password')}</NavLink>
        </nav>
        <div className="sidebar-footer">
          <div className="who">{employee?.full_name ?? session?.user.email}</div>
          <div>{tText(ROLE_LABELS[profile?.role ?? 'employee'])}</div>
          <LangSwitch />
          <button className="btn btn-sm" onClick={signOut}>
            {t('Sign out')}
          </button>
        </div>
      </aside>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
