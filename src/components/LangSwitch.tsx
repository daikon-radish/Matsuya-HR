import { getLang, setLang, type Lang } from '../lib/i18n';

const LANGS: [Lang, string][] = [['en', 'English'], ['ja', '日本語']];

export default function LangSwitch() {
  return (
    <div className="lang-switch" role="group" aria-label="Language / 言語">
      {LANGS.map(([code, label]) => (
        <button key={code} type="button" lang={code} aria-pressed={getLang() === code} onClick={() => getLang() !== code && setLang(code)}>{label}</button>
      ))}
    </div>
  );
}
