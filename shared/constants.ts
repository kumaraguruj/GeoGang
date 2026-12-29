/** Stored as shareUntil when someone picks "Until I stop". */
export const FOREVER = 253_402_300_799_000;

/** How often a phone sends its position. */
export const SEND_INTERVAL_MS = 5_000;
/** An unmoving phone still confirms its position this often. */
export const HEARTBEAT_MS = 30_000;
/** Older than this, a position is shown as "last seen". */
export const LIVE_WINDOW_MS = 75_000;
