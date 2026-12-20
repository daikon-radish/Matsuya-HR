import { useState, type FormEvent } from 'react';
import LangSwitch from '../components/LangSwitch';
import PasswordInput from '../components/PasswordInput';
import { useAuth } from '../lib/auth';
import { errorMessage } from '../lib/data';
import { t } from '../lib/i18n';
import { supabase } from '../lib/supabase';

export default function ChangePassword({ forced = false }: { forced?: boolean }) {
  const { refresh, signOut, session } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError(t('Use at least 8 characters.'));
    if (password !== confirm) return setError(t("The passwords don't match."));
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setBusy(false);
      return setError(errorMessage(error));
    }
    await supabase.rpc('password_changed');
    setBusy(false);
    setDone(true);
    setPassword('');
    setConfirm('');
    if (forced) await refresh();
  }

  const form = (
    <form className="card auth-card stack" onSubmit={submit}>
      <h1>{forced ? t('Set your own password') : t('Change password')}</h1>
      {forced && <p className="muted">{t("You're signed in with a temporary password. Please choose a new one to continue.")}</p>}
      {error && <div className="alert error" role="alert">{error}</div>}
      {done && !forced && <div className="alert ok" role="status">{t('Password updated.')}</div>}
      <input type="email" autoComplete="username" value={session?.user.email ?? ''} readOnly hidden />
      <label className="field">
        <span>{t('New password')} <span className="hint">{t('(at least 8 characters)')}</span></span>
        <PasswordInput autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </label>
      <label className="field">
        {t('Confirm new password')}
        <PasswordInput autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
      </label>
      <button className="btn btn-primary" disabled={busy}>
        {busy ? t('Saving…') : t('Save password')}
      </button>
      {forced && (
        <button type="button" className="btn btn-ghost" onClick={signOut}>
          {t('Sign out')}
        </button>
      )}
      {forced && <LangSwitch />}
    </form>
  );

  return forced ? <div className="auth-page">{form}</div> : form;
}
