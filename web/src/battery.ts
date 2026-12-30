interface Battery extends EventTarget { level: number }

let percent: number | undefined;
/** Chrome on Android can tell. Safari and Firefox can't, so there it stays unknown. */
(navigator as { getBattery?: () => Promise<Battery> }).getBattery?.().then((battery) => {
  const read = () => { percent = Math.round(battery.level * 100); };
  read();
  battery.addEventListener('levelchange', read);
}, () => undefined);

export const batteryPercent = () => percent;
