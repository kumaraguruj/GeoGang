import { useEffect, useRef, useState } from 'react';
import type { GroupState } from '../../shared/protocol.ts';
import { Icon } from './Icon.tsx';
import { isInstalled, useInstall, type AlertsControl } from './useAlerts.ts';

const HIDDEN = 'geogang.alerts.hidden';

/** The offer above the list of people. Goes away once alerts are on, or when dismissed. */
export function AlertsOffer({ alerts, open }: { alerts: AlertsControl; open: () => void }) {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(HIDDEN) === '1'; } catch { return false; } });
  if (hidden || !['off', 'install', 'blocked'].includes(alerts.state)) return null;
  const hide = () => { setHidden(true); try { localStorage.setItem(HIDDEN, '1'); } catch { /* It comes back next time. */ } };
  return (
    <div className="offer">
      <Icon name="siren" />
      <p>Hear an SOS even when this phone is locked</p>
      <button className="soft" disabled={alerts.busy} onClick={open}>Set up</button>
      <button className="icon" aria-label="Hide this" onClick={hide}><Icon name="close" size={20} /></button>
    </div>
  );
}

export function AlertsPanel({ group, alerts, close }: { group: GroupState; alerts: AlertsControl; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const install = useInstall();
  const [testing, setTesting] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const { state, busy, error } = alerts;
  const others = group.members.filter((m) => m.id !== group.youId);
  const missing = others.filter((m) => !m.alerts);
  const test = () => {
    setTesting(true);
    void alerts.test(group.id).finally(() => setTimeout(() => setTesting(false), 3_000));
  };

  return (
    <dialog ref={dialog} className="alerts-panel" onClose={close} aria-labelledby="alerts-title">
      <div className="row between">
        <h2 id="alerts-title">{state === 'on' ? 'Alerts are on' : 'Alerts when locked'}</h2>
        <button className="round flat" aria-label="Close" onClick={() => dialog.current?.close()}><Icon name="close" /></button>
      </div>
      {state === 'install' && (
        <>
          <p>On iPhone and iPad, only apps on the Home Screen can alert you. In Safari:</p>
          <ol>
            <li>Tap the Share button, then <strong>Add to Home Screen</strong>.</li>
            <li>Open GeoGang from its new icon and sign in.</li>
            <li>Open this group and tap <strong>Set up</strong> again.</li>
          </ol>
        </>
      )}
      {state === 'blocked' && <p>Notifications are blocked for GeoGang. Allow them in your phone’s settings for this app or browser, then come back here.</p>}
      {state === 'unsupported' && <p>This browser can’t receive alerts. On Android, open GeoGang in Chrome.</p>}
      {state === 'checking' && <p role="status">Checking this phone…</p>}
      {state === 'off' && (
        <>
          <p>This phone will ring if someone in your groups sends an SOS, and tell you when someone reaches a stop. It needs an internet connection.</p>
          <button className="primary" disabled={busy} onClick={() => void alerts.turnOn()}>{busy ? 'Turning on…' : 'Turn on alerts'}</button>
        </>
      )}
      {state === 'on' && (
        <>
          <p>Try it now: tap the button, then lock this phone. It rings after about 10 seconds.</p>
          <button className="primary" disabled={testing} onClick={test}>{testing ? 'Lock your phone now' : 'Ring this phone in 10 seconds'}</button>
          <details>
            <summary>It didn’t ring</summary>
            <ul>
              <li>Turn up the notification volume, and turn off silent and Do Not Disturb.</li>
              <li>In your phone’s settings, allow notifications with sound for {isInstalled() ? 'GeoGang' : 'your browser'}.</li>
              <li>On Android, set its battery use to Unrestricted. Some phones otherwise stop alerts while locked.</li>
            </ul>
          </details>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {install && <button className="soft" onClick={install}><Icon name="add" size={20} />Install GeoGang on this phone</button>}
      {others.length > 0 && state !== 'unsupported' && (
        <p className="small">{missing.length ? `Not set up yet: ${missing.map((m) => m.name).join(', ')}. Ask them to do this too.` : 'Everyone else in this group has alerts on.'}</p>
      )}
      {state === 'on' && <button className="link danger" disabled={busy} onClick={() => void alerts.turnOff()}>Turn off on this phone</button>}
    </dialog>
  );
}
