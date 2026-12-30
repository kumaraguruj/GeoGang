import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Point } from '../../shared/geo.ts';
import { t } from './i18n.tsx';
import { MIN_SEARCH, searchPlaces, type Place } from './places.ts';

const PAUSE_MS = 300;

interface Props {
  value: string; onChange: (text: string) => void; onPick: (place: Place) => void;
  /** Whether the suggestions are showing. On small screens the parent gives them the whole screen. */
  open: boolean; setOpen: (open: boolean) => void;
  near: () => Point | null; distanceText: (place: Place) => string;
}

/** A name box that suggests real places while you type. Any other name works too. */
export function PlaceField({ value, onChange, onPick, open, setOpen, near, distanceText }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const nearby = useRef(near);
  nearby.current = near;
  const [result, setResult] = useState<{ text: string; places: Place[]; failed: boolean } | null>(null);
  const [active, setActive] = useState(-1);
  const text = value.trim();
  const ready = result?.text === text;
  const places = ready ? result.places : [];

  useEffect(() => {
    setActive(-1);
    if (!open || text.length < MIN_SEARCH) return;
    const request = new AbortController();
    const timer = setTimeout(() => {
      searchPlaces(text, nearby.current(), request.signal).then(
        (found) => { if (!request.signal.aborted) setResult({ text, places: found, failed: false }); },
        () => { if (!request.signal.aborted) setResult({ text, places: [], failed: true }); },
      );
    }, PAUSE_MS);
    return () => { clearTimeout(timer); request.abort(); };
  }, [open, text]);

  const close = () => { setOpen(false); input.current?.blur(); };
  const pick = (place: Place) => { onPick(place); close(); };
  const options = text ? places.length + 1 : 0;

  const onKeyDown = (event: KeyboardEvent) => {
    if (!open) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (options) setActive((now) => (event.key === 'ArrowDown' ? (now + 1) % options : (now <= 0 ? options : now) - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const place = places[active];
      if (place) pick(place); else close();
    } else if (event.key === 'Escape') { event.preventDefault(); close(); }
  };

  const status = text.length < MIN_SEARCH ? t('Type 3 or more letters to search for a place.')
    : !ready ? t('Searching…')
      : result.failed ? t('Place search isn’t answering. You can still name the stop and place it on the map.')
        : places.length ? '' : t('No places found. You can still use this name and place it on the map.');

  return (
    <div className="place-field">
      <label htmlFor="stop-name">{t('Place or name')}</label>
      <div className="row">
        <input id="stop-name" ref={input} value={value} maxLength={40} placeholder={t('Search, or type a name')} autoComplete="off" required
          enterKeyHint="done" role="combobox" aria-expanded={open && options > 0} aria-controls="stop-places" aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `stop-place-${active}` : undefined}
          onFocus={() => setOpen(true)} onChange={(e) => { onChange(e.target.value); setOpen(true); }} onKeyDown={onKeyDown} />
        {open && <button type="button" className="link" onClick={close}>{t('Done')}</button>}
      </div>
      {open && (
        <div className="suggestions">
          <ul id="stop-places" role="listbox" aria-label={t('Places')}>
            {places.map((place, i) => (
              <li key={`${place.lat},${place.lng}`} id={`stop-place-${i}`} role="option" aria-selected={active === i} onClick={() => pick(place)}>
                <span className="lines"><strong>{place.title}</strong><small>{place.detail}</small></span>
                <span className="distance">{distanceText(place)}</span>
              </li>
            ))}
            {text && (
              <li id={`stop-place-${places.length}`} role="option" aria-selected={active === places.length} onClick={close}>
                <span className="lines"><strong>{t('Use “{name}” as the name', { name: text })}</strong><small>{t('Then place the flag on the map yourself')}</small></span>
              </li>
            )}
          </ul>
          <p className="small" role="status">{status}</p>
          {places.length > 0 && <p className="credit">{t('Search by Photon, data © OpenStreetMap contributors')}</p>}
        </div>
      )}
    </div>
  );
}
