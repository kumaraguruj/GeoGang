import { useSyncExternalStore } from 'react';

const query = matchMedia('(prefers-color-scheme: dark)');
const subscribe = (changed: () => void) => { query.addEventListener('change', changed); return () => query.removeEventListener('change', changed); };

/** Follows the phone's dark mode, live. */
export const useDark = () => useSyncExternalStore(subscribe, () => query.matches);
