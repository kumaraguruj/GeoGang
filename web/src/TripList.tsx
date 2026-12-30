import { useState } from 'react';
import type { Member } from '../../shared/protocol.ts';
import { t } from './i18n.tsx';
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
              <strong>{m.id === youId ? t('You') : m.name}</strong>
              <small>{!m.trip ? t('Nothing measured yet') : m.trip.movingSeconds < 60 ? durationText(m.trip.seconds) : t('{total}, moving for {moving}', { total: durationText(m.trip.seconds), moving: durationText(m.trip.movingSeconds) })}</small>
            </span>
            {m.trip && <span className="covered">{tripDistanceText(m.trip.meters)}</span>}
          </li>
        ))}
      </ul>
      <p className="small">{t('Each phone measures its own trip while it shares with GeoGang open, even without a signal. After 6 hours without sharing, a new trip begins.')}</p>
      {asking ? (
        <div className="row">
          <button className="soft" onClick={() => { reset(); setAsking(false); }}>{t('Yes, start from 0')}</button>
          <button className="link" onClick={() => setAsking(false)}>{t('Keep it')}</button>
        </div>
      ) : members.find((m) => m.id === youId)?.trip && <button className="link" onClick={() => setAsking(true)}>{t('Start my trip again')}</button>}
    </>
  );
}
