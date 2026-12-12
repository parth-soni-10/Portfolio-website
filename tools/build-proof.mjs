#!/usr/bin/env node
/**
 * Generate the printable proof sheet at /proof/.
 *
 *   node tools/build-proof.mjs            write proof/index.html
 *   node tools/build-proof.mjs --check    verify the committed page matches, exit 1 if not
 *
 * One A4 page a hiring manager can print or save, with the name, one line, the
 * strongest numbers and every project with one figure and one link.
 *
 * The figures are not typed here. Each one is the headline of that project's
 * chart data file (data/projects/<slug>.json), the same file the project's
 * chart is drawn from, so the sheet cannot claim a number the project page does
 * not show. The project list and the order of it come from index.html's panels
 * through build-projects.mjs, for the same reason.
 *
 * A generated page, not a hand-kept one: run this after changing a figure, and
 * `--check` (CI) fails when the committed sheet has drifted from the data.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { buildAll } from './build-projects.mjs';

const ROOT = new URL('..', import.meta.url);
const SITE = 'https://parth-portfolio-wb.pages.dev';

const esc = (text) =>
  String(text).replace(/&(?![a-z#0-9]+;)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const readableDate = (iso) => {
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
};

const loadChart = async (slug) => JSON.parse(await readFile(new URL(`data/projects/${slug}.json`, ROOT), 'utf8'));

const DESCRIPTION =
  'One printable A4 sheet: Parth Soni, data analyst in Dublin, his best numbers and twelve projects each with one figure and a link.';

export const buildProof = async () => {
  const index = await readFile(new URL('index.html', ROOT), 'utf8');
  const csp = index.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i)?.[1];
  const referrer = index.match(/<meta\s+name="referrer"\s+content="([^"]+)"/i)?.[1];
  if (!csp || !referrer) throw new Error('index.html has no meta CSP / referrer to copy');

  const { projects } = await buildAll();
  const rows = [];
  for (const project of projects) {
    const chart = await loadChart(project.slug);
    rows.push({ project, chart });
  }

  const readOn = rows.map((row) => row.chart.readOn).sort().pop();
  const featured = rows.filter((row) => row.chart.featured).slice(0, 3);
  if (featured.length < 3) throw new Error('the proof sheet needs three featured figures in data/projects/');

  const best = featured
    .map(
      ({ project, chart }) => `        <div class="pf-best-item">
          <p class="pf-best-num">${esc(chart.headline.value)}</p>
          <p class="pf-best-label">${esc(chart.headline.label)}</p>
          <p class="pf-best-src">${esc(project.title)}</p>
        </div>`,
    )
    .join('\n');

  const items = rows
    .map(
      ({ project, chart }) => `        <article class="pf-item">
          <p class="pf-item-top"><span class="pf-item-num">${esc(project.num)}</span><span class="pf-item-name">${esc(project.title)}</span></p>
          <p class="pf-item-value">${esc(chart.headline.value)} <span>${esc(chart.headline.label)}</span></p>
          <p class="pf-item-link"><a href="${SITE}/projects/${project.slug}/">/projects/${project.slug}/</a></p>
        </article>`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en-IE">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />

  <!-- GENERATED FILE - do not edit by hand.
       tools/build-proof.mjs writes this page from data/projects/*.json (the same
       files the project charts are drawn from) and the #projects panels in
       index.html. Edit a figure in its data file, then run:
         node tools/build-proof.mjs
       The CSP below is copied from index.html. This page carries no executable
       script and no inline style (the one script element holds JSON-LD, which
       is data and never runs), so it prints with nothing left to fail. -->

  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="referrer" content="${referrer}" />
  <meta name="description" content="${DESCRIPTION}" />
  <link rel="canonical" href="${SITE}/proof/" />
  <meta name="theme-color" content="#ffffff" />
  <title>Proof sheet | Parth Soni</title>
  <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebPage",
          "@id": "${SITE}/proof/#webpage",
          "url": "${SITE}/proof/",
          "name": "Proof sheet",
          "description": "${DESCRIPTION}",
          "inLanguage": "en-IE",
          "isPartOf": { "@id": "${SITE}/#website" },
          "about": { "@id": "${SITE}/#parth-soni" },
          "breadcrumb": { "@id": "${SITE}/proof/#breadcrumb" }
        },
        {
          "@type": "BreadcrumbList",
          "@id": "${SITE}/proof/#breadcrumb",
          "itemListElement": [
            { "@type": "ListItem", "position": 1, "name": "Home", "item": "${SITE}/" },
            { "@type": "ListItem", "position": 2, "name": "Proof sheet", "item": "${SITE}/proof/" }
          ]
        }
      ]
    }
  </script>
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="icon" href="/favicon.ico" sizes="any" />
  <link rel="stylesheet" href="/proof.css" />
</head>
<body>

  <p class="pf-screen-note">This page is one A4 sheet. Print it, or save it as a PDF, and pass it on.</p>

  <main class="pf">
    <header class="pf-head">
      <h1 class="pf-name">Parth Soni</h1>
      <p class="pf-role">Data analyst, Dublin &middot; soni.soni.parth@gmail.com &middot; parth-portfolio-wb.pages.dev</p>
      <p class="pf-line">I take messy public data &mdash; scraped reports, raw CSV, forty years of climate reanalysis &mdash; and turn it into figures a reader can check, with the source beside every number.</p>
    </header>

    <section class="pf-best" aria-label="Best numbers">
      <h2 class="pf-h2">Best numbers</h2>
      <div class="pf-best-grid">
${best}
      </div>
    </section>

    <section class="pf-work" aria-label="Projects">
      <h2 class="pf-h2">Twelve projects, one key figure each</h2>
      <div class="pf-grid">
${items}
      </div>
    </section>

    <footer class="pf-foot">
      <p>Every figure is the one the project&rsquo;s own data or live site publishes, and each is shown with its source on its page. Read ${readableDate(readOn)}.</p>
      <p><a href="${SITE}/">${SITE.replace('https://', '')}</a></p>
    </footer>
  </main>

</body>
</html>
`;
};

const main = async () => {
  const check = process.argv.includes('--check');
  const content = await buildProof();
  const path = new URL('proof/index.html', ROOT);
  if (check) {
    let onDisk = null;
    try {
      onDisk = await readFile(path, 'utf8');
    } catch {
      /* missing is a drift too */
    }
    if (onDisk !== content) {
      console.error('proof sheet is out of date - run node tools/build-proof.mjs');
      process.exit(1);
    }
    console.log('proof sheet OK');
    return;
  }
  await mkdir(new URL('proof/', ROOT), { recursive: true });
  await writeFile(path, content);
  console.log('wrote proof/index.html');
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await main();
}
