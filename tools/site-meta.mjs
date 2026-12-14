/**
 * The few facts every generator tool has to agree on.
 *
 * The site origin, the month names and the "14 December 2026" date format were
 * copied into build-projects.mjs, build-proof.mjs, build-cv.mjs and
 * refresh-charts.mjs. Each copy was a place to change the origin or a month
 * name and miss the others, which is silent: the page still builds, it just
 * points somewhere else. They live here once and the tools import them.
 */

export const SITE = 'https://parth-portfolio-wb.pages.dev';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-12-14" → "14 December 2026". */
export const readableDate = (iso) => {
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
};
