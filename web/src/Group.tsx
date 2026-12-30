import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FOREVER, LIVE_WINDOW_MS, type AppConfig, type GroupState, type Invite, type Member } from '../../shared/protocol.ts';
import { metersBetween, type Point } from '../../shared/geo.ts';
import { AlertsOffer, AlertsPanel } from './Alerts.tsx';
import { useAlerts, type AlertsControl } from './useAlerts.ts';
import { api, messageOf } from './api.ts';
import { agoText, colorsFor, distanceText, initialOf, SOS_COLOR, STALE_COLOR, YOU_COLOR } from './format.ts';
import { InviteCard } from './InviteCard.tsx';
import { MapView, type Pin } from './MapView.tsx';
import { Icon } from './Icon.tsx';
import { Ridge } from './Ridge.tsx';
import { AddStop, StopList, type Radius } from './Stops.tsx';
import { directionsTo, repliesText, SosAlarm, SosButton, SosPanel, useAlarms, useSos, type SosControl } from './Sos.tsx';
import { TripList } from './TripList.tsx';
import { useSheet } from './useSheet.ts';
import { useArrivalAlerts } from './useArrivalAlerts.ts';
import { chime } from './sound.ts';
import { useGroup } from './useGroup.ts';
import { useLocationSender, type LocationProblem } from './useLocationSender.ts';

export function Group({ groupId, config, back }: { groupId: string; config: AppConfig; back: () => void }) {
  const { view, online, clockOffset, send, fresh, updatedAt } = useGroup(groupId);
  const [skipped, setSkipped] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);
  const group = view.status === 'ready' ? view.group : null;
  const sharing = group !== null && group.shareUntil > 0;
  const sos = useSos(group);
  const { calling, ringing, answer, reply, isComing } = useAlarms(groupId, group, fresh);
  const { problem, here, trip, resetTrip } = useLocationSender(groupId, sos.open || sos.sending, sharing, send);
  sos.here.current = here;
  const alerts = useAlerts();
  useEffect(() => {
    // Tells sw.js that this group is on screen, so an alert doesn't sound twice.
    const answer = (event: MessageEvent) => { if (event.data === 'which-group') event.ports[0]?.postMessage(groupId); };
    navigator.serviceWorker?.addEventListener('message', answer);
    navigator.serviceWorker?.startMessages();
    return () => navigator.serviceWorker?.removeEventListener('message', answer);
  }, [groupId]);
  const [showAlerts, setShowAlerts] = useState(false);

  if (view.status === 'loading') {
    return <main className="page"><button className="round back" aria-label="Back" onClick={back}><Icon name="back" /></button><p role="status">Opening the group…</p></main>;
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
  // Without a signal the group can't see you move, but your own map still can.
  const offlineHere = !online && sharing && here ? { ...here, updatedAt: Date.now() + clockOffset } : null;
  const ready = {
    ...view.group, members: view.group.members.map((m) => (m.id === view.group.youId ? { ...m, trip: trip ?? m.trip, position: offlineHere ?? m.position } : m)),
  };
  return (
    <>
      {!sharing && !skipped && !calling.length ? <ShareChoice group={ready} sos={sos} skip={() => setSkipped(true)} /> : (
        <LiveMap group={ready} online={online} clockOffset={clockOffset} config={config} problem={problem} sos={sos} calling={calling} reply={reply} isComing={isComing} resetTrip={resetTrip} fresh={fresh} updatedAt={updatedAt} alerts={alerts} openAlerts={() => setShowAlerts(true)}
          selectedId={focusId} setSelectedId={setFocusId}
          back={back} askToShare={() => setSkipped(false)} stopped={() => setSkipped(true)} />
      )}
      {showAlerts && <AlertsPanel group={ready} alerts={alerts} close={() => setShowAlerts(false)} />}
      {sos.open && <SosPanel group={ready} sos={sos} here={here} problem={problem} />}
      {ringing && (
        <SosAlarm key={`${ringing.id}|${ringing.sosAt}`} person={ringing} you={ready.members.find((m) => m.id === ready.youId)!}
          now={Date.now() + clockOffset} onAnswer={(coming) => { answer(ringing); reply(ringing, coming); setFocusId(ringing.id); }} />
      )}
    </>
  );
}

const DURATIONS = [[1, 'For 1 hour'], [8, 'For 8 hours'], [null, 'Until I stop']] as const;

function ShareChoice({ group, sos, skip }: { group: GroupState; sos: SosControl; skip: () => void }) {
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
      <div className="banner"><Ridge seed={group.id} /><strong>{group.name}</strong></div>
      <h1>Share your location?</h1>
      <p>
        {others === 0 ? 'Everyone who joins' : others === 1 ? '1 other person, and anyone who joins later,' : `${others} other people, and anyone who joins later,`} will
        see where you are, and your battery level if your phone reveals it, while this group is open on your screen. Only your latest position is kept.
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
        <div className="row between"><button className="link" onClick={skip}>Not now</button><SosButton sos={sos} /></div>
      </div>
    </main>
  );
}

interface LiveProps {
  group: GroupState; online: boolean; clockOffset: number; config: AppConfig; problem: LocationProblem;
  sos: SosControl; calling: Member[]; alerts: AlertsControl; openAlerts: () => void; selectedId: string | null; setSelectedId: (id: string | null) => void;
  reply: (m: Member, coming: boolean) => void; isComing: (m: Member) => boolean; resetTrip: () => void; fresh: boolean; updatedAt: number;
  back: () => void; askToShare: () => void; stopped: () => void;
}

function LiveMap({ group, online, clockOffset, config, problem, sos, calling, reply, isComing, resetTrip, fresh, updatedAt, alerts, openAlerts, selectedId, setSelectedId, back, askToShare, stopped }: LiveProps) {
  const [tab, setTab] = useState<'people' | 'stops' | 'trip'>('people');
  const sheetRef = useRef<HTMLElement>(null);
  const { snap, setSnap, size, handle } = useSheet(sheetRef);
  const [adding, setAdding] = useState(false);
  const [searching, setSearching] = useState(false);
  const [radius, setRadius] = useState<Radius>(100);
  const [showManage, setShowManage] = useState(false);
  const [error, setError] = useState('');
  const centre = useRef<() => Point | null>(() => null);
  const goTo = useRef<(point: Point) => void>(() => undefined);
  const { alerts: arrivals, dismiss } = useArrivalAlerts(group);
  const [ending, setEnding] = useState<string | null>(null);
  const [safe, setSafe] = useState('');
  const wasCalling = useRef<Member[]>([]);
  useEffect(() => {
    const over = wasCalling.current.find((m) => !calling.some((c) => c.id === m.id) && group.members.some((now) => now.id === m.id));
    wasCalling.current = calling;
    if (!over) return;
    setSafe(over.name);
    chime();
    setTimeout(() => setSafe(''), 15_000);
    // `calling` is rebuilt on every render, so compare when the group itself changes.
  }, [group]);
  const comingToYou = group.members.find((m) => m.id === group.youId)!.replies.filter((r) => r.coming).length;
  const wasComing = useRef(comingToYou);
  useEffect(() => {
    if (comingToYou > wasComing.current) chime();
    wasComing.current = comingToYou;
  }, [comingToYou]);
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 5_000);
    return () => clearInterval(timer);
  }, []);

  const now = Date.now() + clockOffset;
  const you = group.members.find((m) => m.id === group.youId)!;
  const nameOf = (id: string) => (id === you.id ? 'You' : group.members.find((m) => m.id === id)?.name ?? 'Someone');
  const age = (m: Member) => (m.position ? Math.max(0, now - m.position.updatedAt) : Infinity);
  const isLive = (m: Member) => age(m) < LIVE_WINDOW_MS;
  const colors = colorsFor(group.members.map((m) => m.id));
  const colorOf = (m: Member) => (!isLive(m) ? STALE_COLOR : m.id === you.id ? YOU_COLOR : colors.get(m.id)!);
  const seen = (m: Member) => (!m.sharing ? 'Not sharing' : !m.position ? 'Finding location' : `${isLive(m) ? 'Live' : `Last seen ${agoText(age(m)).toLowerCase()}`}${m.position.battery === undefined ? '' : `, battery ${m.position.battery}%`}`);
  const othersText = (m: Member) => {
    const others = m.replies.filter((r) => r.userId !== you.id);
    return others.length || !m.replies.length && !isComing(m) ? ` ${repliesText(others, nameOf)}` : '';
  };
  const alertsRef = useRef<HTMLDivElement>(null);
  const [covered, setCovered] = useState(0);
  const strips = calling.length + (you.sosAt > 0 ? 1 : 0);
  useLayoutEffect(() => {
    const [bar, sheet] = [alertsRef.current!.getBoundingClientRect(), sheetRef.current!.getBoundingClientRect()];
    // Only when it sits above the free part of the map, and never so much that nothing is left.
    setCovered(strips ? Math.min(bar.bottom, Math.max(0, sheet.top > bar.bottom ? sheet.top - 150 : window.innerHeight / 3)) : 0);
  }, [strips]);
  const status = !online ? `No signal${updatedAt ? `, from ${agoText(Math.max(0, Date.now() - updatedAt)).toLowerCase()}` : ''}` : fresh ? `${group.members.filter(isLive).length} of ${group.members.length} live` : 'Updating…';
  const distanceTo = (point: Point | null) => (point && you.position ? metersBetween(you.position, point) : null);

  const pins: Pin[] = group.members.flatMap((m) => (m.position ? [{
    id: m.id, name: m.id === you.id ? 'you' : m.name, initial: initialOf(m.name), color: m.sosAt ? SOS_COLOR : colorOf(m), stale: !isLive(m), sos: m.sosAt > 0, position: m.position,
  }] : []));
  const people = group.members.filter((m) => m.id !== you.id).sort((a, b) => b.sosAt - a.sosAt || age(a) - age(b) || a.name.localeCompare(b.name));
  const liveCount = group.members.filter(isLive).length;

  const stop = () => {
    setError('');
    stopped();
    api.stopSharing(group.id).catch((e: unknown) => setError(`Still sharing. ${messageOf(e)}`));
  };
  const show = (next: typeof tab) => { setTab(next); if (snap === 'peek') setSnap('half'); };

  return (
    <main data-snap={snap} className={`live${adding ? ' adding' : ''}${adding && searching ? ' searching' : ''}`}>
      <MapView styleUrl={config.mapStyleUrl} pins={pins} stops={group.stops} youId={you.id} selectedId={selectedId}
        onSelectPerson={(id) => { setSelectedId(id); if (!adding) setTab('people'); }}
        onSelectStop={(id) => { setSelectedId(id); if (!adding) setTab('stops'); }}
        placing={adding ? radius : null} centre={centre} goTo={goTo} panel={size} covered={covered} />
      <header className="bar">
        <button className="round" aria-label="Back to your groups" onClick={back}><Icon name="back" /></button>
        <div className="title">
          <h1>{group.name}</h1>
          <p role="status" className={online && fresh && liveCount ? 'on' : ''}>{status}</p>
        </div>
        <button className={group.pending.length ? 'pill hot' : 'pill'} onClick={() => setShowManage(true)}>
          <Icon name={group.owner ? 'invite' : 'more'} size={20} />
          {group.owner ? (group.pending.length ? `Approve ${group.pending.length}` : 'Invite') : 'Group'}
        </button>
      </header>
      <div className="alerts" role="alert" ref={alertsRef}>
        {you.sosAt > 0 && (
          <div className="calling">
            <Icon name="siren" />
            <p><strong>Your SOS is on</strong><small>{repliesText(you.replies, nameOf)}</small></p>
            <button onClick={sos.show}>Open</button>
          </div>
        )}
        {calling.map((m) => (
          <div key={m.id} className="calling wide">
            <Icon name="siren" />
            <p><strong>{m.name} needs help</strong><small>SOS {agoText(Math.max(0, now - m.sosAt)).toLowerCase()}{m.position ? `, ${seen(m).toLowerCase()}` : ', no location yet'}.{othersText(m)}</small></p>
            <button aria-pressed={isComing(m)} onClick={() => reply(m, !isComing(m))}>{isComing(m) ? 'You’re coming' : 'I’m coming'}</button>
            {m.position && <a href={directionsTo(m.position)} target="_blank" rel="noopener noreferrer">Directions</a>}
            {group.owner && <button className="link" aria-label={`End ${m.name}’s SOS`} onClick={() => setEnding(m.id)}>End</button>}
          </div>
        ))}
        {safe && <div className="safe"><Icon name="people" /><p><strong>{safe} is safe</strong><small>The SOS has ended</small></p></div>}
        {arrivals.map((alert) => (
          <div key={alert.id}>
            <Icon name="flag" />
            <p><strong>{nameOf(alert.userId)} reached {alert.stopName}</strong><small>{agoText(Math.max(0, now - alert.at))}</small></p>
            <button className="icon" aria-label="Dismiss" onClick={() => dismiss(alert.id)}><Icon name="close" size={20} /></button>
          </div>
        ))}
      </div>
      <section className="sheet" ref={sheetRef}>
        {adding ? <AddStop groupId={group.id} radius={radius} setRadius={setRadius} centre={() => centre.current()} goTo={(point) => goTo.current(point)}
          distanceTo={distanceTo} searching={searching} setSearching={setSearching} done={() => { setAdding(false); setSearching(false); show('stops'); }} /> : (
          <>
            <button className="fold" aria-expanded={snap !== 'peek'} aria-label={snap === 'peek' ? 'Show the list' : 'Hide the list'} {...handle}><span /></button>
            <div className="tabs" role="group" aria-label="Show">
              <button aria-pressed={tab === 'people'} onClick={() => show('people')}><Icon name="people" size={20} />People <span>{group.members.length}</span></button>
              <button aria-pressed={tab === 'stops'} onClick={() => show('stops')}><Icon name="flag" size={20} />Stops <span>{group.stops.length}</span></button>
              <button aria-pressed={tab === 'trip'} onClick={() => show('trip')}><Icon name="route" size={20} />Trip</button>
            </div>
            <div className="scroller">
              {tab === 'stops' ? (
                <StopList group={group} nameOf={nameOf} distanceTo={distanceTo} selectedId={selectedId} onSelect={(s) => setSelectedId(s.id)}
                  onAdd={() => { setSelectedId(null); setAdding(true); }} />
              ) : tab === 'trip' ? (
                <TripList members={group.members} youId={you.id} colorOf={colorOf} reset={resetTrip} />
              ) : (
                <>
                <AlertsOffer alerts={alerts} open={openAlerts} />
                <ul className="rows">
                  {people.map((m) => {
                    const distance = distanceTo(m.position);
                    return (
                      <li key={m.id}>
                        <button disabled={!m.position} aria-pressed={selectedId === m.id} onClick={() => setSelectedId(m.id)}>
                          <span className="avatar" style={{ background: colorOf(m) }}>
                            {initialOf(m.name)}
                            {m.photoUrl && <img src={m.photoUrl} alt="" referrerPolicy="no-referrer" onError={(e) => e.currentTarget.remove()} />}
                          </span>
                          <span className="lines"><strong>{m.name}</strong>{m.sosAt ? <small className="danger">SOS, {seen(m).toLowerCase()}</small> : <small className={isLive(m) ? 'on' : ''}>{seen(m)}</small>}</span>
                          {distance !== null && <span className="distance">{distanceText(distance)}</span>}
                        </button>
                      </li>
                    );
                  })}
                  {!people.length && <li className="empty">Only you so far. Invite someone to see them here.</li>}
                </ul>
                </>
              )}
            </div>
            {problem && (
              <p className="error" role="alert">
                {problem === 'denied' ? 'Location is blocked for this site, so the group can’t see you move. Allow it in your browser settings.' : 'Your phone can’t find its location right now. Still trying.'}
              </p>
            )}
            {error && <p className="error" role="alert">{error}</p>}
            {you.sharing ? (
              <div className="sharing">
                <SosButton sos={sos} />
                <p className="small">
                  {group.shareUntil === FOREVER ? 'Sharing until you stop' : `Sharing until ${new Date(group.shareUntil - clockOffset).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`}
                  {you.position ? `, accurate to ${you.position.accuracy} m` : ''}. Keep this page open.
                </p>
                <button className="quiet" onClick={stop}>Stop sharing</button>
              </div>
            ) : <div className="sharing"><SosButton sos={sos} /><button className="primary" onClick={askToShare}><Icon name="locate" />Share my location</button></div>}
          </>
        )}
      </section>
      {showManage && <Manage group={group} openAlerts={alerts.state === 'unsupported' ? null : openAlerts} close={() => setShowManage(false)} />}
      {ending && <EndSos group={group} userId={ending} name={nameOf(ending)} close={() => setEnding(null)} />}
    </main>
  );
}

/** For the owner, when the sender's phone has died or they can't end it themselves. */
function EndSos({ group, userId, name, close }: { group: GroupState; userId: string; name: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { dialog.current?.showModal(); }, []);
  return (
    <dialog ref={dialog} onClose={close} aria-labelledby="end-title">
      <h2 id="end-title">Is {name} safe?</h2>
      <p>Ending the SOS tells the whole group that {name} is safe. Do it only when you’re sure.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy} onClick={() => { setBusy(true); api.endSos(group.id, userId).then(close, (e: unknown) => { setError(messageOf(e)); setBusy(false); }); }}>{busy ? 'Ending…' : `Yes, ${name} is safe`}</button>
      <button className="soft" onClick={() => dialog.current?.close()}>Keep the SOS on</button>
    </dialog>
  );
}

function Manage({ group, openAlerts, close }: { group: GroupState; openAlerts: (() => void) | null; close: () => void }) {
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
      <div className="row between"><h2>{group.name}</h2><button className="round flat" aria-label="Close" onClick={() => dialog.current?.close()}><Icon name="close" /></button></div>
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
      {openAlerts && <button className="soft" onClick={() => { dialog.current?.close(); openAlerts(); }}><Icon name="siren" size={20} />Alerts when locked</button>}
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
