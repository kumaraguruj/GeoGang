import { useEffect, useRef, useState } from 'react';
import type { AppConfig, Me } from '../../shared/protocol.ts';
import { LanguagePicker, t, useLang } from './i18n.tsx';
import { api, messageOf } from './api.ts';
import { Company } from './Company.tsx';
import { Logo } from './Logo.tsx';
import { Climb } from './Ridge.tsx';

interface GoogleId {
  initialize(options: { client_id: string; callback: (response: { credential: string }) => void }): void;
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
}
declare global { interface Window { google?: { accounts: { id: GoogleId } } } }

let script: Promise<GoogleId> | null = null;
function loadGoogle(): Promise<GoogleId> {
  script ??= new Promise<GoogleId>((done, fail) => {
    const tag = document.createElement('script');
    tag.src = 'https://accounts.google.com/gsi/client';
    tag.async = true;
    tag.onload = () => (window.google ? done(window.google.accounts.id) : fail(new Error('missing')));
    tag.onerror = () => fail(new Error('blocked'));
    document.head.append(tag);
  }).catch((error: unknown) => { script = null; throw error; });
  return script;
}

export function SignIn({ config, onSignedIn }: { config: AppConfig; onSignedIn: (me: Me) => void }) {
  const lang = useLang();
  const slot = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const done = useRef(onSignedIn);
  done.current = onSignedIn;

  useEffect(() => {
    if (!config.googleClientId) return;
    let live = true;
    const clientId = config.googleClientId;
    loadGoogle().then((google) => {
      if (!live || !slot.current) return;
      google.initialize({
        client_id: clientId,
        callback: ({ credential }) => {
          setError('');
          api.signInGoogle(credential).then((me) => done.current(me), (e: unknown) => setError(messageOf(e)));
        },
      });
      google.renderButton(slot.current, { theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'outline' : 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', locale: lang, width: Math.min(340, slot.current.clientWidth) });
    }, () => { if (live) setError(t('Google sign-in didn’t load. Check your connection or ad blocker, then reload.')); });
    return () => { live = false; };
  }, [config.googleClientId, lang]);

  return (
    <main className="welcome">
      <Climb />
      <div className="wordmark"><Logo size={40} />GeoGang</div>
      <section className="card">
        <h1>{t('See where your group is')}</h1>
        <p>{t('Start a group, share the link, and follow each other live on one map.')}</p>
        {config.googleClientId && <div ref={slot} className="google" />}
        {config.devLogin && (
          <form onSubmit={(event) => {
            event.preventDefault();
            api.signInDev(name).then(onSignedIn, (e: unknown) => setError(messageOf(e)));
          }}>
            <label htmlFor="dev-name">{t('Development sign-in: any name')}</label>
            <div className="row">
              <input id="dev-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
              <button className="dark">{t('Sign in')}</button>
            </div>
          </form>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <p className="small">
          {t('We use your name, email and photo so the group knows who you are. Signing in doesn’t share your location.')}{' '}
          <a href={`${import.meta.env.BASE_URL}privacy.html`}>{t('Privacy policy')}</a>
        </p>
        <LanguagePicker />
        <Company />
      </section>
    </main>
  );
}
