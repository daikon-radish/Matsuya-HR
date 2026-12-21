import { useEffect, useRef, useState } from 'react';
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

  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);

  // The browser tab and history show which page this is.
  useEffect(() => {
    const el = main.current!;
    const name = () => {
      const h = el.querySelector('h1')?.textContent?.trim();
      document.title = h ? `${h} · Matsuya HR` : 'Matsuya HR';
    };
    name();
    const watch = new MutationObserver(name);
    watch.observe(el, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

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
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); main.current!.focus(); }}>{t('Skip to the page')}</a>
      <div className="mobile-bar">
        <div className="brand" style={{ padding: 0 }}>
          <span className="brand-mark">M</span> Matsuya HR
        </div>
        <button className="btn btn-sm" style={{ background: 'transparent', color: '#fff' }} aria-expanded={open} onClick={() => setOpen(true)}>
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
        <nav className="nav" aria-label={t('Menu')}>
          {isHR && (
            <>
              <div className="nav-section">{t('HR')}</div>
              <NavLink to="/hr" end>{t('Dashboard')}</NavLink>
              <NavLink to="/hr/roster">{t('Roster')}</NavLink>
              <NavLink to="/hr/timesheets">{t('Timesheets')}</NavLink>
              <NavLink to="/hr/leave">
                {t('Leave')} {pendingLeave > 0 && <span className="count" aria-label={t('{n} pending', { n: pendingLeave })}>{pendingLeave}</span>}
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
          <NavLink to={location.pathname.startsWith('/help') ? '/help' : `/help?from=${encodeURIComponent(location.pathname)}`}>{t('Help')}</NavLink>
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
      <main className="main" id="main" ref={main} tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}
