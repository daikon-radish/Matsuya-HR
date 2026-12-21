import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon';
import { useAuth } from '../lib/auth';
import { forPage, forRole, LABEL, search, SECTIONS, type Audience, type Topic } from '../lib/help';
import { getLang, t, tText } from '../lib/i18n';

const BASE = import.meta.env.BASE_URL;
const lang = () => getLang();

/** Guide text: [[Label]] becomes the app's own label, in bold, in the reader's language. */
function Text({ s }: { s: string }) {
  const parts = s.split(LABEL);
  return (
    <>
      {parts.map((p, i) => (i % 2 ? <b key={i} className="ui-label">{tText(p)}</b> : <Fragment key={i}>{p}</Fragment>))}
    </>
  );
}

const WHO: [Audience | 'all', 'Everyone' | 'HR' | 'Restaurant managers' | 'Staff'][] = [['all', 'Everyone'], ['hr', 'HR'], ['manager', 'Restaurant managers'], ['employee', 'Staff']];

export default function Help() {
  const { id } = useParams();
  const { profile } = useAuth();
  const role: Audience = profile?.role ?? 'employee';
  const mine = useMemo(() => forRole(role), [role]);
  const topic = id ? mine.find((x) => x.id === id) : undefined;
  if (id && topic) return <TopicPage topic={topic} topics={mine} />;
  return <TopicList topics={mine} isHR={role === 'hr'} />;
}

function TopicList({ topics, isHR }: { topics: Topic[]; isHR: boolean }) {
  const [params, setParams] = useSearchParams();
  // Typed text lives here; the address follows it, so Back from a topic returns to the same search.
  const [q, setQText] = useState(params.get('q') ?? '');
  const [from, setFrom] = useState(params.get('from'));
  const [who, setWho] = useState<Audience | 'all'>('all');
  const box = useRef<HTMLInputElement>(null);

  // On a computer, start typing straight away.
  useEffect(() => {
    if (window.matchMedia('(min-width: 900px)').matches) box.current?.focus();
  }, []);

  const shown = useMemo(() => search(who === 'all' ? topics : topics.filter((x) => x.roles.includes(who)), q), [topics, who, q]);
  const here = from && !q ? forPage(topics, from) : [];
  const setQ = (v: string) => {
    setQText(v);
    setFrom(null);
  };
  useEffect(() => {
    if ((params.get('q') ?? '') === q && !(q && params.get('from'))) return;
    setParams(q ? { q } : from ? { from } : {}, { replace: true });
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('Help')}</h1>
          <p>{t('Short guides with videos for every task.')}</p>
        </div>
      </div>
      <div className="help-search">
        <span className="search">
          <Icon name="search" />
          <input ref={box} type="search" aria-label={t('Search help')} placeholder={t('Search, e.g. MC, overtime, missing punch')} value={q} onChange={(e) => setQ(e.target.value)} />
        </span>
        {isHR && (
          <div className="segmented" role="group" aria-label={t('Show guides for')}>
            {WHO.map(([k, label]) => (
              <button key={k} type="button" aria-pressed={who === k} onClick={() => setWho(k)}>{t(label)}</button>
            ))}
          </div>
        )}
      </div>

      {here.length > 0 && (
        <section className="card help-here">
          <h2>{t('Help for the page you were on')}</h2>
          <List topics={here} q={q} />
        </section>
      )}

      {q ? (
        <section className="card" aria-live="polite">
          <h2>{t('{n} result(s)', { n: shown.length })}</h2>
          {shown.length ? <List topics={shown} q={q} /> : <p className="empty">{t('Nothing found for "{text}". Try one word, e.g. leave or payroll.', { text: q })}</p>}
        </section>
      ) : (
        SECTIONS.map((s) => {
          const list = shown.filter((x) => x.section === s.id);
          return list.length ? (
            <section key={s.id} className="card">
              <h2>{s.title[lang()]}</h2>
              <List topics={list} q={q} />
            </section>
          ) : null;
        })
      )}
      <p className="muted small">{t('The videos have no sound. Pause them at any step.')}</p>
    </>
  );
}

function List({ topics, q }: { topics: Topic[]; q: string }) {
  return (
    <ul className="help-list">
      {topics.map((x) => (
        <li key={x.id}>
          <Link to={`/help/${x.id}`} state={{ q }}>
            <span className="help-title">{x.title[lang()]}</span>
            <span className="help-intro"><Text s={x.intro[lang()]} /></span>
            {x.video && <span className="badge help-badge"><Icon name="play" /> {t('Video')}</span>}
            <Icon name="chevron" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function TopicPage({ topic, topics }: { topic: Topic; topics: Topic[] }) {
  const location = useLocation();
  const q = (location.state as { q?: string } | null)?.q;
  const back = q ? `/help?q=${encodeURIComponent(q)}` : '/help';
  const file = `${topic.id}.${lang()}`; // every video is recorded in both languages (help.test.ts checks)
  const section = SECTIONS.find((s) => s.id === topic.section)!;
  const more = topics.filter((x) => x.section === topic.section && x.id !== topic.id);
  const L = lang();

  return (
    <article className="help-topic">
      <Link className="btn-link back" to={back}><Icon name="left" /> {t('All help topics')}</Link>
      <p className="muted small mt">{section.title[L]}</p>
      <h1>{topic.title[L]}</h1>
      <p className="help-lead"><Text s={topic.intro[L]} /></p>

      <div className={`help-body${topic.video ? ` has-video ${topic.video}` : ''}`}>
        {topic.video && (
          <video
            key={file}
            className={`help-video ${topic.video}`}
            controls
            playsInline
            preload="metadata"
            poster={`${BASE}help/${file}.jpg`}
            src={`${BASE}help/${file}.mp4`}
            aria-label={t('Video')}
          />
        )}
        <div>
          <h2>{t('Steps')}</h2>
          <ol className="help-steps">
            {topic.steps[L].map((s, i) => <li key={i}><Text s={s} /></li>)}
          </ol>
          {topic.tips && (
            <>
              <h2>{t('Good to know')}</h2>
              <ul className="help-tips">
                {topic.tips[L].map((s, i) => <li key={i}><Text s={s} /></li>)}
              </ul>
            </>
          )}
        </div>
      </div>

      {more.length > 0 && (
        <section className="card mt">
          <h2>{t('More in {section}', { section: section.title[L] })}</h2>
          <List topics={more} q={q ?? ''} />
        </section>
      )}
    </article>
  );
}
