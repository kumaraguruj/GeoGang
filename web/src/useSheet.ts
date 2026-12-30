import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';

export type Snap = 'peek' | 'half' | 'full';
const ORDER: Snap[] = ['peek', 'half', 'full'];
const FLICK = 0.5; // pixels per millisecond

/** A panel the finger can drag between three heights. Heights live in CSS, on `.live[data-snap]`. */
export function useSheet(sheet: RefObject<HTMLElement | null>) {
  const [snap, setSnap] = useState<Snap>('half');
  const [size, setSize] = useState({ width: 0, height: 0 });
  const drag = useRef<{ y: number; height: number; at: number; lastY: number; speed: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);

  // Before the map first fits everyone in view.
  useLayoutEffect(() => {
    const element = sheet.current;
    if (element) setSize({ width: element.offsetWidth, height: element.offsetHeight });
  }, [sheet]);

  // The map keeps its middle in the part the panel leaves free, so it needs the settled size.
  useEffect(() => {
    const element = sheet.current;
    if (!element) return;
    let timer: ReturnType<typeof setTimeout>;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (!drag.current) setSize({ width: element.offsetWidth, height: element.offsetHeight }); }, 80);
    });
    observer.observe(element);
    return () => { clearTimeout(timer); observer.disconnect(); };
  }, [sheet]);

  const heights = (): Record<Snap, number> => {
    const style = getComputedStyle(sheet.current!);
    const area = sheet.current!.parentElement!.clientHeight;
    const px = (name: string) => { const v = style.getPropertyValue(name).trim(); return v.endsWith('%') ? (parseFloat(v) / 100) * area : parseFloat(v); };
    return { peek: px('--peek'), half: px('--half'), full: px('--full') };
  };

  const handle = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (!sheet.current) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { y: event.clientY, height: sheet.current.offsetHeight, at: event.timeStamp, lastY: event.clientY, speed: 0, moved: false };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const now = drag.current;
      if (!now || !sheet.current) return;
      if (!now.moved && Math.abs(event.clientY - now.y) < 6) return;
      now.moved = true;
      const { peek, full } = heights();
      const passed = Math.max(1, event.timeStamp - now.at);
      now.speed = 0.6 * now.speed + 0.4 * ((now.lastY - event.clientY) / passed);
      now.at = event.timeStamp;
      now.lastY = event.clientY;
      sheet.current.style.transition = 'none';
      sheet.current.style.height = `${Math.min(full, Math.max(peek, now.height + now.y - event.clientY))}px`;
    },
    onPointerUp: () => {
      const now = drag.current;
      drag.current = null;
      if (!now?.moved || !sheet.current) return;
      justDragged.current = true;
      const at = heights();
      const height = sheet.current.offsetHeight;
      const nearest = ORDER.reduce((best, s) => (Math.abs(at[s] - height) < Math.abs(at[best] - height) ? s : best));
      const next = now.speed > FLICK ? ORDER.find((s) => at[s] > height) ?? 'full'
        : now.speed < -FLICK ? ORDER.findLast((s) => at[s] < height) ?? 'peek' : nearest;
      setSnap(next);
      // Read the height once so the browser animates from here to the new one.
      sheet.current.style.transition = '';
      void sheet.current.offsetHeight;
      sheet.current.style.height = '';
    },
    onPointerCancel: () => {
      drag.current = null;
      if (sheet.current) { sheet.current.style.transition = ''; sheet.current.style.height = ''; }
    },
    onClick: () => {
      if (justDragged.current) { justDragged.current = false; return; }
      setSnap((now) => (now === 'peek' ? 'half' : 'peek'));
    },
  };
  return { snap, setSnap, size, handle };
}
