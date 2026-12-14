/**
 * The few facts every generator tool has to agree on.
 *
 * The site origin, the month names, the "14 December 2026" date format and the
 * footer year were copied into build-projects.mjs, build-proof.mjs,
 * build-cv.mjs and refresh-charts.mjs. Each copy was a place to change the
 * origin, a month name or the year and miss the others, which is silent: the
 * page still builds, it just points somewhere else or carries last year's
 * footer. They live here once and the tools import them; a test checks the
 * hand-written pages against YEAR so a footer cannot go stale.
 */

export const SITE = 'https://parth-portfolio-wb.pages.dev';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The year the footer copyright and "Updated …" lines say. */
export const YEAR = 2026;

/** The one contact address and the one way a mail link is built. */
export const EMAIL = 'soni.soni.parth@gmail.com';
export const mailto = (address = EMAIL) => `mailto:${address}`;

/*
 * The home page's own metadata: the title, description and author a visitor's
 * browser tab, a search result and a shared link already show. The generators
 * build their site-level tags from these, and the manifest and the home page
 * are checked against them so the app and the HTML cannot say different things.
 */
export const AUTHOR = 'Parth Shirish Soni';
export const SITE_NAME = 'Parth Soni | Data Analyst';
export const SITE_TITLE = 'Parth Soni | Data Analyst Portfolio in Dublin';
export const SITE_DESCRIPTION = "Data Analyst in Dublin turning data into clear decisions with SQL, Python, Power BI and Tableau. Explore Parth Soni's analytics portfolio and experience.";
export const OG_IMAGE_ALT = 'Parth Soni, Data Analyst in Dublin - portfolio and selected analytics projects';

/** "2026-12-14" → "14 December 2026". */
export const readableDate = (iso) => {
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
};
