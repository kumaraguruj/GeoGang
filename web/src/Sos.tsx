import { useCallback, useEffect, useRef, useState } from 'react';
import { metersBetween, type Point } from '../../shared/geo.ts';
import type { GroupState, Member, PositionMessage, SosReply } from '../../shared/protocol.ts';
import { Rich, t } from './i18n.tsx';
import { api, ApiError, messageOf } from './api.ts';
import { accuracyText, agoInText, distanceText } from './format.ts';
import { batteryPercent } from './battery.ts';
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
        const battery = batteryPercent();
        await api.startSos(groupId, hereRef.current && { ...hereRef.current, ...(battery === undefined ? {} : { battery }) });
        if (!stopped) { setSending(false); setTrouble(''); }
      } catch (error) {
        if (stopped) return;
        const temporary = !(error instanceof ApiError) || error.status === 0 || error.status === 429 || error.status >= 500;
        if (temporary) { setTrouble(t('Not sent yet. Trying again every few seconds. Call or text as well.')); timer = setTimeout(() => void attempt(), RETRY_MS); }
        else { setSending(false); setTrouble(`${t('Not sent.')} ${messageOf(error)}`); }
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
  return <button className={on ? 'sos on-now' : 'sos'} aria-label={on ? t('Your SOS is on. Open') : t('SOS: get help')} onClick={sos.show}>SOS</button>;
}

/** "On the way: Ranga. Seen by Vipin." */
export function repliesText(replies: SosReply[], nameOf: (id: string) => string): string {
  const names = (coming: boolean) => replies.filter((r) => r.coming === coming).map((r) => nameOf(r.userId)).join(', ');
  const [coming, seen] = [names(true), names(false)];
  return [coming && t('On the way: {names}.', { names: coming }), seen && t('Seen by {names}.', { names: seen })].filter(Boolean).join(' ') || t('No answer yet.');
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
  const closed = !others.length ? <Rich phrase="*Nobody else is in this group, so call or text.*" />
    : missing.length === others.length ? <Rich phrase="*Nobody is alerted while GeoGang is closed on their phone,* so call or text as well." />
    : missing.length ? <Rich phrase="Phones with alerts on ring even when locked. *These people don’t have alerts on: {names}.* Call or text them." vars={{ names: missing.map((m) => m.name).join(', ') }} />
    : t('Their phones ring even when locked, if they have signal. Call or text as well.');

  const place = here ? ` ${t('I am here, to within {distance}: {link}', { distance: accuracyText(here.accuracy), link: `https://maps.google.com/?q=${here.lat.toFixed(6)},${here.lng.toFixed(6)}` })}` : '';
  const message = t('SOS from {name}. I need help.', { name: you.name }) + place;
  const safe = () => {
    setBusy(true);
    setError('');
    api.endSos(group.id, group.youId).then(sos.close, (e: unknown) => setError(`${t('Your SOS is still on.')} ${messageOf(e)}`)).finally(() => setBusy(false));
  };

  return (
    <dialog ref={dialog} className="sos-panel" onClose={sos.close} aria-labelledby="sos-title">
      <div className="row between">
        <h2 id="sos-title">{sos.active ? t('Your SOS is on') : t('Get help')}</h2>
        <button className="round flat" aria-label={t('Close')} onClick={() => dialog.current?.close()}><Icon name="close" /></button>
      </div>
      <a className="call" href={`tel:${EMERGENCY}`}><Icon name="phone" size={28} /><span><strong>{t('Call {number}', { number: EMERGENCY })}</strong><small>{t('Police, fire and ambulance in India')}</small></span></a>
      {sos.active && (
        <ul className="answers" aria-label={t('Answers to your SOS')} aria-live="polite">
          {you.replies.length ? [...you.replies].sort((a, b) => Number(b.coming) - Number(a.coming)).map((r) => {
            const person = group.members.find((m) => m.id === r.userId);
            const away = here && person?.position ? distanceText(metersBetween(here, person.position)) : '';
            return <li key={r.userId} className={r.coming ? 'coming' : ''}><strong>{person?.name ?? t('Someone')}</strong><span>{!r.coming ? t('Has seen it') : away ? t('On the way, {distance} away', { distance: away }) : t('On the way')}</span></li>;
          }) : <li>{t('No answer yet.')}</li>}
        </ul>
      )}
      {sos.active ? (
        <p>{t('Everyone who has this group open gets an alarm and can see where you are.')} {closed}</p>
      ) : (
        <button className="help" onClick={sos.sending ? sos.cancel : sos.send}>
          <Icon name="siren" size={28} />
          <span>
            <strong>{sos.sending ? t('Sending… tap to cancel') : t('Alert my group')}</strong>
            <small>{t('Sounds an alarm on their phones, and shares your location for 8 hours')}</small>
          </span>
        </button>
      )}
      {(sos.trouble || error) && <p className="error" role="alert">{error || sos.trouble}</p>}
      <a className="help" href={`sms:?&body=${encodeURIComponent(message)}`}>
        <Icon name="message" size={28} />
        <span><strong>{t('Text my location')}</strong><small>{here ? t('Works without mobile data. You choose who gets it') : problem === 'denied' ? t('Location is blocked for this site, so type where you are') : t('Still finding your location. You can text without it')}</small></span>
      </a>
      {'share' in navigator && (
        <button className="help" onClick={() => { navigator.share({ text: message }).catch(() => undefined); }}>
          <Icon name="share" size={28} /><span><strong>{t('Send another way')}</strong><small>{t('WhatsApp or any app on your phone')}</small></span>
        </button>
      )}
      {sos.active && <button className="dark" disabled={busy} onClick={safe}>{busy ? t('Telling your group…') : t('I’m safe now')}</button>}
    </dialog>
  );
}

const alarmId = (m: Member) => `${m.id}|${m.sosAt}`;

/** Everyone else's active SOS, and whether this phone has answered it. */
export function useAlarms(groupId: string, group: GroupState | null, fresh: boolean) {
  const key = `geogang.sos.${groupId}`;
  const [answered, setAnswered] = useState<string[]>(() => {
    try { const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(saved) ? saved.map(String) : []; } catch { return []; }
  });
  const calling = group ? group.members.filter((m) => m.sosAt > 0 && m.id !== group.youId) : [];
  // What this phone saved earlier may be over by now, so ring only for what the server has just said.
  const ringing = (fresh && calling.find((m) => !answered.includes(alarmId(m)))) || null;
  const answer = (m: Member) => setAnswered((now) => {
    const next = [...now, alarmId(m)].slice(-50);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* It may ring again after a reload. */ }
    return next;
  });
  /** The latest answer per person, by who sent the SOS. Shown at once, and sent as soon as there is a signal. */
  const [mine, setMine] = useState<Record<string, { id: string; coming: boolean }>>({});
  const latest = useRef(mine);
  const active = useRef<string[]>([]);
  active.current = calling.map(alarmId);
  const gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);
  const reply = (m: Member, coming: boolean) => {
    const answerNow = { id: alarmId(m), coming };
    latest.current = { ...latest.current, [m.id]: answerNow };
    setMine(latest.current);
    const attempt = () => {
      if (gone.current || latest.current[m.id] !== answerNow || !active.current.includes(answerNow.id)) return;
      api.replySos(groupId, m.id, coming).catch((error: unknown) => {
        if (!(error instanceof ApiError) || error.status === 0 || error.status === 429 || error.status >= 500) setTimeout(attempt, RETRY_MS);
      });
    };
    attempt();
  };
  const isComing = (m: Member) => (mine[m.id]?.id === alarmId(m) ? mine[m.id]!.coming : m.replies.some((r) => r.userId === group?.youId && r.coming));
  const isRinging = ringing !== null;
  useEffect(() => {
    if (!isRinging) return;
    siren();
    const timer = setInterval(siren, SIREN_MS);
    return () => { clearInterval(timer); navigator.vibrate?.(0); };
  }, [isRinging]);
  return { calling, ringing, answer, reply, isComing };
}

export const directionsTo = (point: Point) => `https://www.google.com/maps/dir/?api=1&destination=${point.lat},${point.lng}`;

interface AlarmProps { person: Member; you: Member; now: number; onAnswer: (coming: boolean) => void }

export function SosAlarm({ person, you, now, onAnswer }: AlarmProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const { position } = person;
  return (
    <dialog ref={dialog} role="alertdialog" className="alarm" aria-labelledby="alarm-title" aria-describedby="alarm-text" onCancel={(e) => { e.preventDefault(); onAnswer(false); }}>
      <Icon name="siren" size={56} />
      <h2 id="alarm-title">{t('{name} needs help', { name: person.name })}</h2>
      <p id="alarm-text">
        {[
          t('SOS sent {ago}.', { ago: agoInText(Math.max(0, now - person.sosAt)) }),
          position && you.position && t('{distance} from you.', { distance: distanceText(metersBetween(you.position, position)) }),
          position ? t('Location from {ago}, accurate to {distance}.', { ago: agoInText(Math.max(0, now - position.updatedAt)), distance: accuracyText(position.accuracy) })
            : t('Their location hasn’t arrived yet.'),
        ].filter(Boolean).join(' ')}
      </p>
      <button className="answer" autoFocus onClick={() => onAnswer(true)}>{t('I’m coming')}</button>
      <button className="ghost" onClick={() => onAnswer(false)}>{position ? t('Stop the alarm and show me where') : t('Stop the alarm')}</button>
      <a className="ghost" href={`tel:${EMERGENCY}`} onClick={() => onAnswer(false)}>{t('Call {number}', { number: EMERGENCY })}</a>
    </dialog>
  );
}
