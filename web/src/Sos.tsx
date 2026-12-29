import { useCallback, useEffect, useRef, useState } from 'react';
import { metersBetween, type Point } from '../../shared/geo.ts';
import type { GroupState, Member, PositionMessage } from '../../shared/protocol.ts';
import { api, ApiError, messageOf } from './api.ts';
import { agoText, distanceText } from './format.ts';
import { Icon } from './Icon.tsx';
import { siren } from './sound.ts';
import type { LocationProblem } from './useLocationSender.ts';

const RETRY_MS = 5_000;
const SIREN_MS = 1_800;
const EMERGENCY = '112';

/** Sends an SOS, and keeps trying while the signal is bad. Lives above the screens, so it survives switching between them. */
export function useSos(group: GroupState | null) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [trouble, setTrouble] = useState('');
  const groupId = group?.id;
  const hereRef = useRef<PositionMessage | null>(null);
  const active = (group?.members.find((m) => m.id === group.youId)?.sosAt ?? 0) > 0;

  useEffect(() => {
    if (!sending || !groupId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const attempt = async () => {
      try {
        await api.startSos(groupId, hereRef.current);
        if (!stopped) { setSending(false); setTrouble(''); }
      } catch (error) {
        if (stopped) return;
        const temporary = !(error instanceof ApiError) || error.status === 0 || error.status === 429 || error.status >= 500;
        if (temporary) { setTrouble('Not sent yet. Trying again every few seconds. Call or text as well.'); timer = setTimeout(() => void attempt(), RETRY_MS); }
        else { setSending(false); setTrouble(`Not sent. ${messageOf(error)}`); }
      }
    };
    void attempt();
    return () => { stopped = true; clearTimeout(timer); };
  }, [sending, groupId]);

  return {
    /** Kept up to date by the screen that watches the location, so each attempt sends the newest. */
    here: hereRef,
    open, active, sending, trouble,
    show: useCallback(() => setOpen(true), []),
    close: useCallback(() => setOpen(false), []),
    send: useCallback(() => { setTrouble(''); setSending(true); }, []),
    cancel: useCallback(() => { setSending(false); setTrouble(''); }, []),
  };
}
export type SosControl = ReturnType<typeof useSos>;

export function SosButton({ sos }: { sos: SosControl }) {
  const on = sos.active || sos.sending;
  return <button className={on ? 'sos on-now' : 'sos'} aria-label={on ? 'Your SOS is on. Open' : 'SOS: get help'} onClick={sos.show}>SOS</button>;
}

interface PanelProps { group: GroupState; sos: SosControl; here: PositionMessage | null; problem: LocationProblem }

export function SosPanel({ group, sos, here: watched, problem }: PanelProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const you = group.members.find((m) => m.id === group.youId)!;
  const here = watched ?? you.position;
  useEffect(() => { dialog.current?.showModal(); }, []);

  const others = group.members.filter((m) => m.id !== group.youId);
  const missing = others.filter((m) => !m.alerts);
  const closed = !others.length ? <strong>Nobody else is in this group, so call or text.</strong>
    : missing.length === others.length ? <><strong>Nobody is alerted while GeoGang is closed on their phone,</strong> so call or text as well.</>
    : missing.length ? <>Phones with alerts on ring even when locked. <strong>These people don’t have alerts on: {missing.map((m) => m.name).join(', ')}.</strong> Call or text them.</>
    : <>Their phones ring even when locked, if they have signal. Call or text as well.</>;

  const place = here ? ` I am here, to within ${Math.round(here.accuracy)} m: https://maps.google.com/?q=${here.lat.toFixed(6)},${here.lng.toFixed(6)}` : '';
  const message = `SOS from ${you.name}. I need help.${place}`;
  const safe = () => {
    setBusy(true);
    setError('');
    api.endSos(group.id, group.youId).then(sos.close, (e: unknown) => setError(`Your SOS is still on. ${messageOf(e)}`)).finally(() => setBusy(false));
  };

  return (
    <dialog ref={dialog} className="sos-panel" onClose={sos.close} aria-labelledby="sos-title">
      <div className="row between">
        <h2 id="sos-title">{sos.active ? 'Your SOS is on' : 'Get help'}</h2>
        <button className="round flat" aria-label="Close" onClick={() => dialog.current?.close()}><Icon name="close" /></button>
      </div>
      <a className="call" href={`tel:${EMERGENCY}`}><Icon name="phone" size={28} /><span><strong>Call {EMERGENCY}</strong><small>Police, fire and ambulance in India</small></span></a>
      {sos.active ? (
        <p>Everyone who has this group open gets an alarm and can see where you are. {closed}</p>
      ) : (
        <button className="help" onClick={sos.sending ? sos.cancel : sos.send}>
          <Icon name="siren" size={28} />
          <span>
            <strong>{sos.sending ? 'Sending… tap to cancel' : 'Alert my group'}</strong>
            <small>Sounds an alarm on their phones, and shares your location for 8 hours</small>
          </span>
        </button>
      )}
      {(sos.trouble || error) && <p className="error" role="alert">{error || sos.trouble}</p>}
      <a className="help" href={`sms:?&body=${encodeURIComponent(message)}`}>
        <Icon name="message" size={28} />
        <span><strong>Text my location</strong><small>{here ? 'Works without mobile data. You choose who gets it' : problem === 'denied' ? 'Location is blocked for this site, so type where you are' : 'Still finding your location. You can text without it'}</small></span>
      </a>
      {'share' in navigator && (
        <button className="help" onClick={() => { navigator.share({ text: message }).catch(() => undefined); }}>
          <Icon name="share" size={28} /><span><strong>Send another way</strong><small>WhatsApp or any app on your phone</small></span>
        </button>
      )}
      {sos.active && <button className="dark" disabled={busy} onClick={safe}>{busy ? 'Telling your group…' : 'I’m safe now'}</button>}
    </dialog>
  );
}

const alarmId = (m: Member) => `${m.id}|${m.sosAt}`;

/** Everyone else's active SOS, and whether this phone has answered it. */
export function useAlarms(groupId: string, group: GroupState | null) {
  const key = `geogang.sos.${groupId}`;
  const [answered, setAnswered] = useState<string[]>(() => {
    try { const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(saved) ? saved.map(String) : []; } catch { return []; }
  });
  const calling = group ? group.members.filter((m) => m.sosAt > 0 && m.id !== group.youId) : [];
  const ringing = calling.find((m) => !answered.includes(alarmId(m))) ?? null;
  const answer = (m: Member) => setAnswered((now) => {
    const next = [...now, alarmId(m)].slice(-50);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* It may ring again after a reload. */ }
    return next;
  });
  const isRinging = ringing !== null;
  useEffect(() => {
    if (!isRinging) return;
    siren();
    const timer = setInterval(siren, SIREN_MS);
    return () => { clearInterval(timer); navigator.vibrate?.(0); };
  }, [isRinging]);
  return { calling, ringing, answer };
}

export const directionsTo = (point: Point) => `https://www.google.com/maps/dir/?api=1&destination=${point.lat},${point.lng}`;

interface AlarmProps { person: Member; you: Member; now: number; onAnswer: () => void }

export function SosAlarm({ person, you, now, onAnswer }: AlarmProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const { position } = person;
  return (
    <dialog ref={dialog} role="alertdialog" className="alarm" aria-labelledby="alarm-title" aria-describedby="alarm-text" onCancel={(e) => { e.preventDefault(); onAnswer(); }}>
      <Icon name="siren" size={56} />
      <h2 id="alarm-title">{person.name} needs help</h2>
      <p id="alarm-text">
        SOS sent {agoText(Math.max(0, now - person.sosAt)).toLowerCase()}.
        {position
          ? ` ${you.position ? `${distanceText(metersBetween(you.position, position))} from you. ` : ''}Location from ${agoText(Math.max(0, now - position.updatedAt)).toLowerCase()}, accurate to ${position.accuracy} m.`
          : ' Their location hasn’t arrived yet.'}
      </p>
      <button className="answer" autoFocus onClick={onAnswer}>{position ? 'Stop the alarm and show me where' : 'Stop the alarm'}</button>
      {position && <a className="ghost" href={directionsTo(position)} target="_blank" rel="noopener noreferrer" onClick={onAnswer}>Get directions</a>}
      <a className="ghost" href={`tel:${EMERGENCY}`} onClick={onAnswer}>Call {EMERGENCY}</a>
    </dialog>
  );
}
