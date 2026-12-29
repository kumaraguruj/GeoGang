import { useState, type FormEvent } from 'react';
import { MAX_STOPS, STOP_RADII } from '../../shared/constants.ts';
import type { Point } from '../../shared/geo.ts';
import type { GroupState, Stop } from '../../shared/protocol.ts';
import { api, messageOf } from './api.ts';
import { distanceText } from './format.ts';
import { PlaceField } from './PlaceField.tsx';

export type Radius = (typeof STOP_RADII)[number];

interface ListProps {
  group: GroupState; nameOf: (userId: string) => string; distanceTo: (stop: Stop) => number | null;
  selectedId: string | null; onSelect: (stop: Stop) => void; onAdd: () => void;
}

export function StopList({ group, nameOf, distanceTo, selectedId, onSelect, onAdd }: ListProps) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const remove = (stop: Stop) => {
    if (confirming !== stop.id) { setConfirming(stop.id); return; }
    setBusy(true);
    setError('');
    api.removeStop(group.id, stop.id).catch((e: unknown) => setError(messageOf(e))).finally(() => { setBusy(false); setConfirming(null); });
  };

  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      <ul className="rows">
        {group.stops.map((stop) => {
          const distance = distanceTo(stop);
          const here = stop.arrivals.map((a) => nameOf(a.userId));
          return (
            <li key={stop.id}>
              <button aria-pressed={selectedId === stop.id} onClick={() => onSelect(stop)}>
                <span className={here.length ? 'badge done' : 'badge'}><FlagIcon /></span>
                <span className="lines">
                  <strong>{stop.name}</strong>
                  <small>{here.length ? `Reached by ${here.join(', ')}` : 'Nobody has reached it yet'}</small>
                </span>
                {distance !== null && <span className="distance">{distanceText(distance)}</span>}
              </button>
              {selectedId === stop.id && stop.removable && (
                <button className="link danger" disabled={busy} onClick={() => remove(stop)}>
                  {busy ? 'Removing…' : confirming === stop.id ? 'Tap again to remove' : 'Remove'}
                </button>
              )}
            </li>
          );
        })}
        {!group.stops.length && <li className="empty">Add places on your route. Everyone gets an alert when someone reaches one.</li>}
      </ul>
      {group.stops.length < MAX_STOPS
        ? <button className="soft wide" onClick={onAdd}>Add a stop</button>
        : <p className="small">That’s the most stops a group can have ({MAX_STOPS}). Remove one to add another.</p>}
    </>
  );
}

interface AddProps {
  groupId: string; radius: Radius; setRadius: (radius: Radius) => void; done: () => void;
  centre: () => Point | null; goTo: (point: Point) => void; distanceTo: (point: Point) => number | null;
  searching: boolean; setSearching: (searching: boolean) => void;
}

export function AddStop({ groupId, radius, setRadius, done, centre, goTo, distanceTo, searching, setSearching }: AddProps) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = (event: FormEvent) => {
    event.preventDefault();
    const at = centre();
    if (!at) { setError('The map isn’t ready, so a stop can’t be placed yet.'); return; }
    setBusy(true);
    setError('');
    api.addStop(groupId, { name, radius, ...at }).then(done, (e: unknown) => { setError(messageOf(e)); setBusy(false); });
  };

  return (
    <form className="add-stop" onSubmit={save}>
      <h2>Add a stop</h2>
      <PlaceField value={name} onChange={setName} open={searching} setOpen={setSearching} near={centre}
        onPick={(place) => { setName(place.title.slice(0, 40)); goTo(place); }}
        distanceText={(place) => { const meters = distanceTo(place); return meters === null ? '' : distanceText(meters); }} />
      <p className="hint">Move the map to fine-tune where the flag points.</p>
      <fieldset className="segments">
        <legend>Alert when someone is within</legend>
        {STOP_RADII.map((r) => (
          <label key={r}><input type="radio" name="radius" checked={radius === r} onChange={() => setRadius(r)} /><span>{r} m</span></label>
        ))}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button type="button" className="soft grow-1" onClick={done}>Cancel</button>
        <button className="primary grow-1" disabled={busy}>{busy ? 'Adding…' : 'Add stop'}</button>
      </div>
    </form>
  );
}

export function FlagIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 21V4" /><path d="M6 4h12l-3 4.5L18 13H6" fill="currentColor" />
    </svg>
  );
}
