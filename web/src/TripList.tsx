import { useState } from 'react';
import type { Member } from '../../shared/protocol.ts';
import { durationText, initialOf, tripDistanceText } from './format.ts';

interface Props { members: Member[]; youId: string; colorOf: (m: Member) => string; reset: () => void }

/** Distance and time for everyone, furthest first. */
export function TripList({ members, youId, colorOf, reset }: Props) {
  const [asking, setAsking] = useState(false);
  const people = [...members].sort((a, b) => (b.trip?.meters ?? -1) - (a.trip?.meters ?? -1) || a.name.localeCompare(b.name));
  return (
    <>
      <ul className="rows trips">
        {people.map((m) => (
          <li key={m.id}>
            <span className="avatar" style={{ background: colorOf(m) }}>
              {initialOf(m.name)}
              {m.photoUrl && <img src={m.photoUrl} alt="" referrerPolicy="no-referrer" onError={(e) => e.currentTarget.remove()} />}
            </span>
            <span className="lines">
              <strong>{m.id === youId ? 'You' : m.name}</strong>
              <small>{m.trip ? `${durationText(m.trip.seconds)}${m.trip.movingSeconds < 60 ? '' : `, moving for ${durationText(m.trip.movingSeconds)}`}` : 'Nothing measured yet'}</small>
            </span>
            {m.trip && <span className="covered">{tripDistanceText(m.trip.meters)}</span>}
          </li>
        ))}
      </ul>
      <p className="small">Each phone measures its own trip while it shares with GeoGang open, even without a signal. After 6 hours without sharing, a new trip begins.</p>
      {asking ? (
        <div className="row">
          <button className="soft" onClick={() => { reset(); setAsking(false); }}>Yes, start from 0</button>
          <button className="link" onClick={() => setAsking(false)}>Keep it</button>
        </div>
      ) : members.find((m) => m.id === youId)?.trip && <button className="link" onClick={() => setAsking(true)}>Start my trip again</button>}
    </>
  );
}
