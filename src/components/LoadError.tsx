import { t } from '../lib/i18n';

/** Something didn't load: say what, and offer to try again. Pass the useLoad results the page depends on. */
export default function LoadError({ from }: { from: { error: string | null; reload: () => void }[] }) {
  const failed = from.filter((x) => x.error);
  if (!failed.length) return null;
  return (
    <div className="alert error row" role="alert">
      <span>{t("Couldn't load this page: {error}", { error: failed[0].error! })}</span>
      <button type="button" className="btn btn-sm" onClick={() => failed.forEach((x) => x.reload())}>{t('Try again')}</button>
    </div>
  );
}
