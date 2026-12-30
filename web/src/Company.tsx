import { t } from './i18n.tsx';

const SITE = 'https://www.phoenixsoftware.studio/';
const EMAIL = 'hello@phoenixsoftware.studio';
const SINCE = 2026;

/** Who makes GeoGang. The phone number is on the privacy page only, away from the emergency numbers. */
export function Company() {
  const year = new Date().getFullYear();
  return (
    <footer className="company">
      <p>{t('© {years} {company}. All rights reserved.', { years: year > SINCE ? `${SINCE}–${year}` : SINCE, company: 'Phoenix Software Studio' })}</p>
      <p><a href={SITE} target="_blank" rel="noopener">phoenixsoftware.studio</a> <a href={`mailto:${EMAIL}`}>{EMAIL}</a></p>
    </footer>
  );
}
