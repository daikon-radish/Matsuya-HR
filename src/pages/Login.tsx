import { useState, type FormEvent } from 'react';
import LangSwitch from '../components/LangSwitch';
import PasswordInput from '../components/PasswordInput';
import { errorMessage } from '../lib/data';
import { t } from '../lib/i18n';
import { supabase } from '../lib/supabase';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    // On success keep showing "Signing in…" until the app has loaded the profile and replaces this page.
    if (error) {
      setBusy(false);
      setError(error.message === 'Invalid login credentials' ? t('Wrong email or password.') : errorMessage(error));
    }
  }

  return (
    <div className="auth-page">
      <form className="card auth-card stack" onSubmit={submit}>
        <h1 className="brand">
          <span className="brand-mark" style={{ color: '#fff' }}>M</span> Matsuya HR
        </h1>
        {error && <div className="alert error" role="alert">{error}</div>}
        <label className="field">
          {t('Email')}
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          {t('Password')}
          <PasswordInput autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button className="btn btn-primary" style={{ width: '100%' }} disabled={busy}>
          {busy ? t('Signing in…') : t('Sign in')}
        </button>
        <p className="muted small" style={{ textAlign: 'center' }}>
          {t('Forgot your password? Ask HR to reset it.')}
        </p>
        <LangSwitch />
      </form>
    </div>
  );
}
