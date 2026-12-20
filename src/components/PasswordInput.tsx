import { useState, type InputHTMLAttributes } from 'react';
import { t } from '../lib/i18n';

/** A password box with Show/Hide, so typing mistakes can be seen. */
export default function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [shown, setShown] = useState(false);
  return (
    <span className="password">
      <input {...props} type={shown ? 'text' : 'password'} />
      <button type="button" aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? t('Hide') : t('Show')}</button>
    </span>
  );
}
