import { useEffect, useRef, useState } from 'react';
import { FOREVER, LIVE_WINDOW_MS, type AppConfig, type GroupState, type Invite, type Member } from '../../shared/protocol.ts';
import { api, messageOf } from './api.ts';
import { agoText, colorsFor, distanceText, initialOf, metersBetween, STALE_COLOR, YOU_COLOR } from './format.ts';
import { InviteCard } from './InviteCard.tsx';
import { MapView, type Pin } from './MapView.tsx';
import { useGroup } from './useGroup.ts';
import { useLocationSender } from './useLocationSender.ts';

export function Group({ groupId, config, back }: { groupId: string; config: AppConfig; back: () => void }) {
  const { view, online, clockOffset, send } = useGroup(groupId);
  const [skipped, setSkipped] = useState(false);
  const sharing = view.status === 'ready' && view.group.shareUntil > 0;
  const problem = useLocationSender(sharing, send);

  if (view.status === 'loading') {
    return <main className="page"><button className="link back" onClick={back}>Back</button><p role="status">Opening the group…</p></main>;
  }
  if (view.status === 'removed') {
    return (
      <main className="page">
        <h1>You’re not in this group</h1>
        <p>You left, the owner removed you, or the group was deleted. Your position here has been deleted.</p>
        <button className="primary bottom" onClick={back}>Your groups</button>
      </main>
    );
  }
  if (view.status === 'pending') {
    return (
      <main className="page">
        <h1>Waiting for approval</h1>
        <p role="status">The owner of {view.groupName} needs to approve you. This page opens the map as soon as they do.</p>
        <button className="primary bottom" onClick={back}>Your groups</button>
      </main>
    );
  }
  if (!sharing && !skipped) return <ShareChoice group={view.group} skip={() => setSkipped(true)} />;
  return (
    <LiveMap group={view.group} online={online} clockOffset={clockOffset} config={config} problem={problem}
      back={back} askToShare={() => setSkipped(false)} stopped={() => setSkipped(true)} />
  );
}

const DURATIONS = [[1, 'For 1 hour'], [8, 'For 8 hours'], [null, 'Until I stop']] as const;

function ShareChoice({ group, skip }: { group: GroupState; skip: () => void }) {
  const [hours, setHours] = useState<1 | 8 | null>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const others = group.members.length - 1;

  const start = () => {
    setBusy(true);
    setError('');
    if (!('geolocation' in navigator)) { setError('This browser can’t share a location.'); setBusy(false); return; }
    // Ask the phone first, so nobody shows as sharing without a position.
    navigator.geolocation.getCurrentPosition(
      () => { api.startSharing(group.id, hours).catch((e: unknown) => { setError(messageOf(e)); setBusy(false); }); },
      (e) => {
        setError(e.code === e.PERMISSION_DENIED
          ? 'Location is blocked. Allow it for this site in your browser settings, then try again.'
          : 'Your phone couldn’t find its location. Turn on location services or move near a window, then try again.');
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 60_000 },
    );
  };

  return (
    <main className="page">
      <h1>Share your location with {group.name}?</h1>
      <p>
        {others === 0 ? 'Everyone who joins' : others === 1 ? '1 other person, and anyone who joins later,' : `${others} other people, and anyone who joins later,`} will
        see where you are while this group is open on your screen. Only your latest position is kept.
      </p>
      <fieldset>
        <legend>How long?</legend>
        {DURATIONS.map(([value, label]) => (
          <label key={label} className="choice">
            {label}
            <input type="radio" name="hours" checked={hours === value} onChange={() => setHours(value)} />
          </label>
        ))}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="bottom stack">
        <button className="primary" onClick={start} disabled={busy}>{busy ? 'Finding your location…' : 'Share my location'}</button>
        <button className="link" onClick={skip}>Not now</button>
      </div>
    </main>
  );
}

interface LiveProps {
  group: GroupState; online: boolean; clockOffset: number; config: AppConfig; problem: ReturnType<typeof useLocationSender>;
  back: () => void; askToShare: () => void; stopped: () => void;
}

function LiveMap({ group, online, clockOffset, config, problem, back, askToShare, stopped }: LiveProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showManage, setShowManage] = useState(false);
  const [error, setError] = useState('');
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 5_000);
    return () => clearInterval(timer);
  }, []);

  const now = Date.now() + clockOffset;
  const you = group.members.find((m) => m.id === group.youId)!;
  const age = (m: Member) => (m.position ? Math.max(0, now - m.position.updatedAt) : Infinity);
  const isLive = (m: Member) => age(m) < LIVE_WINDOW_MS;
  const colors = colorsFor(group.members.map((m) => m.id));
  const colorOf = (m: Member) => (!isLive(m) ? STALE_COLOR : m.id === you.id ? YOU_COLOR : colors.get(m.id)!);
  const seen = (m: Member) => (!m.sharing ? 'Not sharing' : !m.position ? 'Finding location' : isLive(m) ? 'Live' : agoText(age(m)));
  const distance = (m: Member) => (m.id !== you.id && m.position && you.position ? distanceText(metersBetween(you.position, m.position)) : '');

  const pins: Pin[] = group.members.flatMap((m) => (m.position ? [{
    id: m.id, name: m.id === you.id ? 'you' : m.name, initial: initialOf(m.name), color: colorOf(m), stale: !isLive(m), position: m.position,
  }] : []));
  const people = group.members.filter((m) => m.id !== you.id).sort((a, b) => age(a) - age(b) || a.name.localeCompare(b.name));
  const liveCount = group.members.filter(isLive).length;

  const stop = () => {
    setError('');
    stopped();
    api.stopSharing(group.id).catch((e: unknown) => setError(`Still sharing. ${messageOf(e)}`));
  };

  return (
    <main className="live">
      <MapView styleUrl={config.mapStyleUrl} pins={pins} youId={you.id} selectedId={selectedId} onSelect={setSelectedId} />
      <header className="bar">
        <button className="icon" aria-label="Back to your groups" onClick={back}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <div>
          <h1>{group.name}</h1>
          <p role="status">{online ? `${liveCount} of ${group.members.length} live` : 'Reconnecting…'}</p>
        </div>
        <button className="soft" onClick={() => setShowManage(true)}>
          {group.owner ? (group.pending.length ? `Approve ${group.pending.length}` : 'Invite') : 'Group'}
        </button>
      </header>
      <section className="sheet">
        {problem && (
          <p className="error" role="alert">
            {problem === 'denied' ? 'Location is blocked for this site, so the group can’t see you move. Allow it in your browser settings.' : 'Your phone can’t find its location right now. Still trying.'}
          </p>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {config.demo && <p className="demo">Demo: the other people are simulated. Nobody sees your location.</p>}
        <ul className="people">
          {people.map((m) => (
            <li key={m.id}>
              <button disabled={!m.position} aria-pressed={selectedId === m.id} onClick={() => setSelectedId(m.id)}>
                <span className="avatar" style={{ background: colorOf(m) }}>
                  {initialOf(m.name)}
                  {m.photoUrl && <img src={m.photoUrl} alt="" referrerPolicy="no-referrer" onError={(e) => e.currentTarget.remove()} />}
                </span>
                <strong>{m.name}</strong>
                <span className="seen">{seen(m)}</span>
                <span className="distance">{distance(m)}</span>
              </button>
            </li>
          ))}
          {!people.length && <li className="empty">Only you so far. Invite someone to see them here.</li>}
        </ul>
        {you.sharing ? (
          <>
            <p className="small">
              {you.position ? `Accurate to about ${you.position.accuracy} m. ` : ''}
              {group.shareUntil === FOREVER ? 'Sharing until you stop.' : `Sharing until ${new Date(group.shareUntil - clockOffset).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`}
              {' '}Keep this page open.
            </p>
            <button className="dark" onClick={stop}>Stop sharing my location</button>
          </>
        ) : <button className="primary" onClick={askToShare}>Share my location</button>}
      </section>
      {showManage && <Manage group={group} close={() => setShowManage(false)} />}
    </main>
  );
}

function Manage({ group, close }: { group: GroupState; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { dialog.current?.showModal(); }, []);

  const run = (action: Promise<unknown>) => {
    setError('');
    action.catch((e: unknown) => setError(messageOf(e))).finally(() => setConfirming(null));
  };
  const others = group.members.filter((m) => m.id !== group.youId);

  return (
    <dialog ref={dialog} onClose={close} aria-label={`Manage ${group.name}`}>
      <div className="row between"><h2>{group.name}</h2><button className="link" onClick={() => dialog.current?.close()}>Close</button></div>
      {error && <p className="error" role="alert">{error}</p>}
      {group.pending.length > 0 && (
        <>
          <h3>Waiting for approval</h3>
          <ul className="manage">
            {group.pending.map((p) => (
              <li key={p.id}>
                <span><strong>{p.name}</strong><small>{p.email}</small></span>
                <button className="soft" onClick={() => run(api.approve(group.id, p.id))}>Approve</button>
                <button className="link" onClick={() => run(api.remove(group.id, p.id))}>Decline</button>
              </li>
            ))}
          </ul>
        </>
      )}
      {group.owner && (invite ? <InviteCard invite={invite} groupName={group.name} /> : (
        <>
          <button className="primary" onClick={() => run(api.newCode(group.id).then(setInvite))}>Get a new invite code</button>
          <p className="small">A new code replaces the last one.</p>
        </>
      ))}
      {group.owner && others.length > 0 && (
        <>
          <h3>Members</h3>
          <ul className="manage">
            {others.map((m) => (
              <li key={m.id}>
                <strong>{m.name}</strong>
                <button className="link danger" onClick={() => (confirming === m.id ? run(api.remove(group.id, m.id)) : setConfirming(m.id))}>
                  {confirming === m.id ? 'Tap again to remove' : 'Remove'}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <button className="link danger" onClick={() => (confirming === 'self' ? run(api.remove(group.id, group.youId)) : setConfirming('self'))}>
        {confirming === 'self' ? 'Tap again to confirm' : group.owner ? 'Delete group for everyone' : 'Leave group'}
      </button>
    </dialog>
  );
}
