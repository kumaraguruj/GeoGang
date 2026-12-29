/** Stored as shareUntil when someone picks "Until I stop". */
export const FOREVER = 253_402_300_799_000;

/** How often a phone sends its position. */
export const SEND_INTERVAL_MS = 5_000;
/** An unmoving phone still confirms its position this often. */
export const HEARTBEAT_MS = 30_000;
/** Older than this, a position is shown as "last seen". */
export const LIVE_WINDOW_MS = 75_000;

/** How close counts as reaching a stop, in metres. */
export const STOP_RADII = [50, 100, 250, 500] as const;
export const MAX_STOPS = 20;
/** Arrivals are forgotten after this long. */
export const ARRIVAL_LIFETIME_MS = 6 * 3_600_000;

/** An SOS nobody ended is over after this long. */
export const SOS_LIFETIME_MS = 12 * 3_600_000;
/** Sending an SOS shares the sender's location for at least this long. */
export const SOS_SHARE_MS = 8 * 3_600_000;

/** Place search made for search-as-you-type, on OpenStreetMap data. Free for reasonable use. */
export const PLACE_SEARCH_ORIGIN = 'https://photon.komoot.io';
