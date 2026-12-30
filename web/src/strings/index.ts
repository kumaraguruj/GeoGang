import { app } from './app.ts';
import { problems } from './problems.ts';
import { sos } from './sos.ts';

/**
 * Phrases are keyed by their English text. {name} parts are filled in, and *stars* mark bold text.
 * Names stand alone or after a colon: these languages add endings to names, which can't be done for a name we don't know.
 */
export type Phrases = Record<string, readonly [ta: string, ml: string, te: string, kn: string, hi: string]>;

export const strings = { ...app, ...sos, ...problems };
export type Phrase = keyof typeof strings;
