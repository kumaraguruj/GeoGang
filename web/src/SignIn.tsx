import { useEffect, useRef, useState } from 'react';
import type { AppConfig, Me } from '../../shared/protocol.ts';
import { api, messageOf } from './api.ts';
import { Logo } from './Logo.tsx';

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
      google.renderButton(slot.current, { theme: 'filled_black', size: 'large', shape: 'rectangular', text: 'signin_with', width: Math.min(340, slot.current.clientWidth) });
    }, () => { if (live) setError('Google sign-in didn’t load. Check your connection or ad blocker, then reload.'); });
    return () => { live = false; };
  }, [config.googleClientId]);

  return (
    <main className="welcome">
      <div className="brand"><Logo size={36} />GeoGang</div>
      <svg aria-hidden="true" viewBox="0 -44 390 374" preserveAspectRatio="xMidYMid slice">
        <g fill="none" stroke="#4C5AFF" strokeWidth="14" strokeLinecap="round">
          <path d="M-500 90H150L900 390M110-100V410M-500 300H110L900 180" />
        </g>
        <path d="M290-100V410" stroke="#FFD45C" strokeWidth="14" />
        {([[110, 96, 34, '#C2185B'], [290, 150, 38, '#7B2CBF'], [192, 230, 31, '#B24A00']] as const).map(([x, y, r, fill]) => (
          <g key={x} fill={fill}><path d={`M${x} ${y + r + 20}l-16-26h32z`} /><circle cx={x} cy={y} r={r} stroke="#fff" strokeWidth="5" /></g>
        ))}
      </svg>
      <section className="card">
        <h1>See where your group is</h1>
        <p>Sign in, start a group and share the link. Everyone who joins and agrees to share shows up on one map.</p>
        {config.googleClientId && <div ref={slot} className="google" />}
        {config.devLogin && (
          <form onSubmit={(event) => {
            event.preventDefault();
            api.signInDev(name).then(onSignedIn, (e: unknown) => setError(messageOf(e)));
          }}>
            <label htmlFor="dev-name">{config.demo ? 'Your name' : 'Development sign-in: any name'}</label>
            <div className="row">
              <input id="dev-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
              <button className="dark">{config.demo ? 'Try it' : 'Sign in'}</button>
            </div>
          </form>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <p className="small">
          {config.demo
            ? 'This is a demo. The other people are simulated, and nobody sees your name or location.'
            : 'We use your name, email and photo so the group knows who you are. Signing in doesn’t share your location.'}
          {' '}<a href={`${import.meta.env.BASE_URL}privacy.html`}>Privacy policy</a>
        </p>
      </section>
    </main>
  );
}
