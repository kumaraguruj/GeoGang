import { useCallback, useEffect, useState } from 'react';
import type { AppConfig, Me } from '../../shared/protocol.ts';
import { t, useLang } from './i18n.tsx';
import { api, ApiError, messageOf } from './api.ts';
import { Group } from './Group.tsx';
import { Home } from './Home.tsx';
import { SignIn } from './SignIn.tsx';
import { stopAlerts } from './useAlerts.ts';

/** The path below the folder the app is served from: "/" normally, "/GeoGang/" on GitHub Pages. */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
const readRoute = () => {
  const path = location.pathname.slice(BASE.length) || '/';
  return {
    groupId: /^\/g\/([0-9a-f-]{36})$/.exec(path)?.[1] ?? null,
    joinCode: path === '/join' ? location.hash.slice(1, 10).toUpperCase() : '',
  };
};

export function App() {
  useLang();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState('');
  const [route, setRoute] = useState(readRoute);

  const start = useCallback(() => {
    setError('');
    Promise.all([
      api.config(),
      api.me().catch((e: unknown) => { if (e instanceof ApiError && e.status === 401) return null; throw e; }),
    ]).then(([nextConfig, nextMe]) => { setMe(nextMe); setConfig(nextConfig); }, (e: unknown) => setError(messageOf(e)));
  }, []);
  useEffect(start, [start]);
  useEffect(() => {
    const update = () => setRoute(readRoute());
    addEventListener('popstate', update);
    addEventListener('hashchange', update);
    return () => { removeEventListener('popstate', update); removeEventListener('hashchange', update); };
  }, []);

  const go = useCallback((path: string) => { history.pushState(null, '', BASE + path); setRoute(readRoute()); }, []);

  if (error) return <main className="page"><p className="error" role="alert">{error}</p><button className="primary" onClick={start}>{t('Try again')}</button></main>;
  if (!config) return <main className="page"><p role="status">{t('Loading…')}</p></main>;
  if (!me) return <SignIn config={config} onSignedIn={setMe} />;
  if (route.groupId) return <Group key={route.groupId} groupId={route.groupId} config={config} back={() => go('/')} />;
  return (
    <Home key={route.joinCode} me={me} joinCode={route.joinCode} open={(id) => go(`/g/${id}`)}
      onSignOut={() => { stopAlerts().catch(() => undefined).then(() => api.signOut()).then(() => { setMe(null); go('/'); }, (e: unknown) => setError(messageOf(e))); }} />
  );
}
