#!/usr/bin/env node
/**
 * Build the portfolio's project pages from the panels on the home page.
 *
 *   node tools/build-projects.mjs            write projects/<slug>/index.html
 *   node tools/build-projects.mjs --check    verify the committed pages match, exit 1 if not
 *
 * The home page already carries every project's title, status badge, image,
 * description, stack tags and links — the `#projects` panels. A project page
 * that retyped any of that would be a second copy of the same content, free to
 * drift the moment the panel changes, which is exactly the failure the
 * dashboard section was rewritten to remove. So the panels are the source and
 * these pages are generated: edit index.html, run this tool.
 *
 * The CSP is copied out of index.html rather than written here, because the
 * policy exists twice (meta + _headers) and a third hand-kept copy inside this
 * file would be a third thing to forget. `tools/check-headers.mjs` keeps the
 * first two in step; this keeps every project page on the same string.
 *
 * Slugs are keyed by the panel's own id, not by its position: the panels are
 * numbered in display order but their ids are not sequential, and a slug is a
 * URL someone may have linked to. Adding a project means adding its panel and
 * one line to SLUGS.
 *
 * The exceptions to "everything comes from the panel" are PROJECT_META and
 * CASE_STUDIES below: every project page carries a complete search description,
 * structured data and a short case study (question, contribution, source,
 * method, evidence, limitations) that would be repetitive on the home page.
 * They are hand-written here - once, in the generator, so the page and the
 * panel still cannot disagree about the facts they share. Every number in a
 * case study is one the panel already publishes, and the precision figure is
 * attributed to its own evaluation.
 */

import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { SITE, YEAR, mailto, AUTHOR, SITE_NAME, OG_IMAGE_ALT, readableDate } from './site-meta.mjs';
import contracts from '../site-contracts.js';

const ROOT = new URL('..', import.meta.url);
const PANEL = contracts.panelClasses;
const escapePattern = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasClass = (html, name) => new RegExp(`class="[^"]*\\b${escapePattern(name)}\\b`).test(html);

/** panel id → slug. URLs, so never derive these from a title. */
const SLUGS = {
  '01': 'content-tracking-dashboard',
  '04': 'irish-visa-decision-tracker',
  '05': 'cents-expense-tracker',
  '06': 'excel-python-eda',
  '07': 'pink-eye-cnn',
  '08': 'interactive-tableau-dashboards',
  '09': 'rbi-weekly-dashboard',
  '10': 'csnl-module-picker',
  '11': 'terralens-earth',
  '12': 'herbarium-expense-tracker',
  '13': 'job-ad-scraper',
};

/**
 * Search/social copy and structured-data facts that are specific to the project
 * page rather than its home-page panel. Descriptions are complete sentences,
 * never a slice through a clause. The dates are the project page's first
 * publication and its last substantive content review; update `modified` when
 * the case study changes, not whenever the generator happens to run.
 */
const PROJECT_META = {
  'content-tracking-dashboard': {
    description: 'A personal media dashboard built with vanilla JavaScript, Cloudflare Workers and D1, turning 380+ logged titles into KPIs, trends and interactive charts.',
    type: 'SoftwareApplication', category: 'DataVisualizationApplication', operatingSystem: 'Web', modified: '2026-12-14',
  },
  'job-ad-scraper': {
    description: 'Auto Apply reads Irish data analyst job ads, matches each to my skills and preferences, and records every skip with its reason. It runs locally.',
    type: 'SoftwareApplication', category: 'BusinessApplication', operatingSystem: 'Local computer', modified: '2026-12-14',
  },
  'irish-visa-decision-tracker': {
    description: 'A live public tracker of 61,154 Irish visa decisions from six offices, with daily summaries, processing trends, Stamp 1G dates and a public correction ledger.',
    type: 'SoftwareApplication', category: 'ReferenceApplication', operatingSystem: 'Web', modified: '2026-12-14',
  },
  'cents-expense-tracker': {
    description: 'A privacy-first expense tracker with plain-language entry, local storage, optional Cloudflare KV sync, separate profiles and PIN or biometric protection.',
    type: 'SoftwareApplication', category: 'FinanceApplication', operatingSystem: 'Web', modified: '2026-12-14',
  },
  'excel-python-eda': {
    description: 'Seven real-world datasets cleaned and analysed in Excel and pandas, from bank churn to airline delays, with Tableau charts and every workbook in the repo.',
    type: 'CreativeWork', modified: '2026-12-14',
  },
  'pink-eye-cnn': {
    description: 'A convolutional neural network and Flask camera app that classifies eye images as healthy or infected with conjunctivitis for early, non-diagnostic screening.',
    type: 'SoftwareApplication', category: 'HealthApplication', operatingSystem: 'Web', modified: '2026-12-14',
  },
  'interactive-tableau-dashboards': {
    description: 'Two Tableau Public dashboards for customer analysis and CO2 emissions, using filters, parameters and calculated fields to let viewers explore the data.',
    type: 'CreativeWork', modified: '2026-12-14',
  },
  'rbi-weekly-dashboard': {
    description: 'A scheduled weekly RBI dashboard with 10/26/52-week trends, two-Friday comparisons, policy annotations, an RSS feed and offline access to the latest data.',
    type: 'SoftwareApplication', category: 'FinanceApplication', operatingSystem: 'Web', modified: '2026-12-14',
  },
  'csnl-module-picker': {
    description: 'A live UCD Computer Science module picker that builds clash-free timetables from current university data, with no hardcoded module list or class times.',
    type: 'SoftwareApplication', category: 'EducationalApplication', operatingSystem: 'Web', modified: '2026-12-14',
  },
  'terralens-earth': {
    description: 'TerraLens reads 46 years of NASA MERRA-2 data across 259 tiles and 26 signals, publishing statistical trends with uncertainty, provenance and clear limits.',
    type: 'SoftwareApplication', category: 'DataVisualizationApplication', operatingSystem: 'Web', modified: '2026-12-14',
  },
  'herbarium-expense-tracker': {
    description: 'An Android expense tracker built in Kotlin and Jetpack Compose, with medicine-jar budgets, plain-sentence entry, PIN lock and a ledger kept on the phone.',
    type: 'SoftwareApplication', category: 'FinanceApplication', operatingSystem: 'Android', modified: '2026-12-14',
  },
};

const PAGE_PUBLISHED = '2026-10-19';

const collapse = (html) => html.replace(/\s+/g, ' ').trim();

/**
 * Original depth for every project page (question, contribution, source,
 * method, evidence, limitations) instead of the home summary repeated. Keyed
 * by slug; the build fails if a panel has no metadata or case study.
 */
const CASE_STUDIES = {
  'content-tracking-dashboard': {
    question: 'What did I watch \u2014 and how has my taste changed year over year?',
    contribution:
      'I built the whole thing end to end: the front end in vanilla HTML, CSS and JavaScript, and the backend as a Cloudflare Worker reading a D1 database \u2014 no framework, no build step.',
    source:
      'My own logged watch history: 380+ titles stored in D1, the same store the dashboard\u2019s watchlist endpoint serves.',
    method:
      'Calculated KPIs and derived metrics over the log, year-over-year comparisons, dynamic filtering and interactive visualisations across eight views - the six dashboard pages plus Random Pick and Submit (Chart.js).',
    evidence:
      'Across about 380 logged titles: 3,090+ hours watched, 44% of that time on Netflix, and 29% in Drama, the largest genre. The dashboard computes these figures from the same D1 store.',
    limitations:
      'A single person\u2019s log, not a representative sample: the figures describe what was logged, not what was watched, and 380+ titles is a personal history, not a market.',
  },
  'job-ad-scraper': {
    question: 'Which Irish data analyst ads are worth applying to \u2014 and why is each of the others skipped?',
    contribution:
      'I wrote the scraper, the profile it matches against and the skip log: every ad is read, checked against the profile, and either queued for an application or closed with the reason that stopped it.',
    source:
      'Public job ads for data analyst roles in Ireland, read from the sites that publish them. The ads, the profile and the skip log stay on my machine.',
    method:
      'Read the title, location, seniority, stated salary and required tools from each ad, score it against the profile, and when a rule fails record which rule failed and what the ad said. The log is the point: a skip I cannot review is a decision I cannot defend.',
    evidence:
      'The pipeline itself: collect, parse, match, then apply or close with a written reason. No counts are published here, because the working data never leaves my machine.',
    limitations:
      'Local and private: there is no hosted version and no live URL, so nothing on this page is a measured hit rate. Job sites change their markup, so the parser needs occasional repair, and no employer or personal detail is reproduced here.',
  },
  'irish-visa-decision-tracker': {
    question: 'What has each Irish visa office decided, and how are decision dates moving?',
    contribution:
      'I built the public tracker and its update pipeline: a scheduled Python scraper on GitHub Actions, a Cloudflare Worker and D1 store, and the searchable front end with daily summaries, trends and a correction ledger.',
    source:
      'Official Irish visa decision reports from New Delhi, Beijing, Abu Dhabi, Abuja, Ankara and Dublin, plus published Stamp 1G and employment-permit processing dates.',
    method:
      'Fetch the flat official reports on a schedule, turn them into structured decision rows, and publish searchable office histories, daily summaries and trend views. Corrections are recorded publicly rather than silently overwriting the record.',
    evidence:
      'The tracker currently publishes 61,154 searchable decision rows across six offices, with a live site and a public correction ledger for checking changes.',
    limitations:
      'The tracker reports official publications; it cannot see an individual case, predict a decision, or provide immigration advice. Office reporting gaps and corrections remain part of the source data.',
  },
  'excel-python-eda': {
    question: 'What do seven messy, real-world datasets actually say once they are clean?',
    contribution:
      'I cleaned and analysed all seven datasets in Excel and pandas, documented the transformations, and published the workbooks, notebooks and Tableau charts in the project repository.',
    source:
      'Bank churn, US airline on-time performance, Bangalore BMTC transit, pizza sales, sleep health, Lufthansa and an IBM Coursera fleet inventory dataset.',
    method:
      'Profile missing values, outliers and type mismatches first; clean and transform each source before charting it; then use Excel, pandas and Tableau to compare distributions and surface correlations worth reporting.',
    evidence:
      'Seven completed exploratory analyses, with the underlying workbooks and notebooks available in the GitHub repository rather than only polished chart screenshots.',
    limitations:
      'These are exploratory analyses of separate datasets, not causal studies or a single combined model. Cleaning choices and source coverage shape the patterns reported.',
  },
  'interactive-tableau-dashboards': {
    question: 'What changes when the viewer, rather than a fixed chart, drives the exploration?',
    contribution:
      'I designed and published two Tableau Public dashboards: a customer analysis dashboard and a CO2 emissions view, including their filters, parameters and calculated fields.',
    source:
      'The customer-analysis and CO2-emissions datasets behind the two published Tableau Public workbooks.',
    method:
      'Model the measures and calculated fields, then expose filters and parameters so a viewer can change the comparison and inspect the data instead of reading one static answer.',
    evidence:
      'Both dashboards are publicly available on Tableau Public; the customer analysis dashboard has collected 24 loves from the Tableau community.',
    limitations:
      'The dashboards demonstrate interactive analysis on their published datasets. They are not a production BI deployment, and Tableau Public makes the underlying workbooks public.',
  },
  'pink-eye-cnn': {
    question: 'Can a camera-based screening aid distinguish healthy eyes from conjunctivitis?',
    contribution:
      'I developed the convolutional neural network and integrated it into a Flask application that accepts real-time camera input for an immediate screening result.',
    source:
      'A labelled image dataset containing healthy eyes and eyes infected with conjunctivitis.',
    method:
      'Train a CNN using Conv2D, MaxPooling, ReLU, Dropout and Dense layers, then serve the trained classifier through Flask so a camera image can be screened in the browser.',
    evidence:
      'The GitHub repository contains the model workflow and Flask integration, connecting image classification to a real-time self-screening interface.',
    limitations:
      'This is a learning project, not a medical device or diagnosis. Dataset size and representativeness, lighting and camera quality can affect predictions; symptoms require a qualified clinician.',
  },
  'rbi-weekly-dashboard': {
    question: 'What moved in this week’s Reserve Bank of India data, and by how much?',
    contribution:
      'I built the scheduled ingestion job, the historical store and the public dashboard, including week comparisons, policy annotations, RSS updates and an offline-capable installable build.',
    source:
      'The RBI’s weekly spreadsheets, covering reserves, gold, exchange rates, market indexes, crude-import estimates and FII flows, plus the World Bank’s quarterly external-debt rankings.',
    method:
      'Fetch each Friday report after publication, commit only the values that changed, and compare the new week with the stored series. The dashboard exposes 10/26/52-week trends and a metric-by-metric comparison of any two Fridays.',
    evidence:
      'The live dashboard turns isolated weekly spreadsheets into a searchable history, annotates RBI MPC and Fed decisions on the rupee chart, and retains the latest fetched week offline.',
    limitations:
      'The dashboard depends on the RBI publication schedule and source layout. It republishes and compares official figures; it does not revise them or provide investment advice.',
  },
  'csnl-module-picker': {
    question: 'Which UCD Computer Science modules fit together without a timetable clash?',
    contribution:
      'I built the unofficial module picker and its live data layer, including clash detection, manual module entry and clear states for modules whose target-year timetable is not yet available.',
    source:
      'UCD’s General Reference Timetable and the university’s own CSNL module list, fetched live and refreshed daily by a scheduled function.',
    method:
      'Read current offerings, titles and class times on every load, then assemble a clash-free weekly timetable. Only the target year is served; when UCD has no schedule for that year, the page says so instead of reusing old times.',
    evidence:
      'The live picker updates when UCD adds or retires modules without a code change, and the repository publishes the data-loading and clash-detection implementation.',
    limitations:
      'This is unofficial and depends on UCD’s public pages remaining available and unchanged in structure. Students should confirm their final selection with UCD.',
  },
  'cents-expense-tracker': {
    question: 'Where did my money go this month without my financial data leaving my device?',
    contribution:
      'I built the tracker in vanilla ES modules, including plain-language transaction parsing, separate profiles, local persistence and optional Cloudflare KV and private GitHub backups.',
    source:
      'Expenses entered by the user, such as “lidl groceries 4.47 revolut”; no bank feed or third-party transaction import is required.',
    method:
      'Parse the amount, category and payment method from a plain-language entry, store records locally in localStorage, and make cloud sync an explicit option protected by a PIN or device biometrics.',
    evidence:
      'The live app works with local-only data and offers optional synchronisation across profiles; the implementation has no framework or build-step dependency.',
    limitations:
      'Local-only records can be lost if browser storage is cleared, and optional sync still requires the user to protect their credentials and devices. This is a personal tracker, not accounting software.',
  },
  'terralens-earth': {
    question: 'What is actually changing in a fixed part of the Earth, and does the record support the trend?',
    contribution:
      'I built the explorer and its statistical presentation, keeping provenance, uncertainty and the limits of the evidence beside every mapped result.',
    source:
      'Forty-six complete years of NASA MERRA-2 observations from 1980–2025, sampled across 259 fixed global tiles and 26 environmental signals.',
    method:
      'For each tile, calculate Sen’s slope per decade with a 95% interval and a seasonal Mann–Kendall test with a Hamed–Rao-style correction; adjust p-values with Benjamini–Hochberg within each variable’s 259-tile family.',
    evidence:
      'The result is a map of evidence rather than one global verdict: each tile exposes its trend, uncertainty and provenance, and “not clear” is never presented as proof of no change.',
    limitations:
      'Reanalysis is not a direct sensor network, and a 480-cell grid cannot resolve every local effect. Leaf area is context-only and excluded from the statistical tests.',
  },
  'herbarium-expense-tracker': {
    question: 'Can tracking your spending feel less like homework?',
    contribution:
      'I built the whole Android app in Kotlin and Jetpack Compose: the drawer-and-jar interface, plain-sentence entry, budgets, the herb-point rewards, the PIN and fingerprint lock, backup and export, and the release pipeline that publishes the APK.',
    source:
      'Expenses the user enters by hand, such as \u201clidl groceries 4.47 yesterday\u201d; there is no bank feed, account or cloud service behind it.',
    method:
      'Parse the amount, drawer, account and date out of one written sentence, store every entry on the device, and make each drawer a budget jar that fills and drains so the safe-to-spend figure is visible at a glance. Saving earns herb points that unlock 26 treasures, and a seven-pot garden grows with the logging streak.',
    evidence:
      'The GitHub repository and its stable APK release: a working app of about 2.3 MB, with every jar, chart and flower drawn in code, plus release notes for each build.',
    limitations:
      'This is a personal app for one household, not accounting software: the data lives only on the phone unless a backup is exported, there is no bank reconciliation, and the latest build installs by sideloading the APK rather than from an app store.',
  },
};

/** Attribute value of the first tag matching `pattern`. */
const attr = (html, pattern, name) => {
  const tag = html.match(pattern);
  if (!tag) return null;
  const found = tag[0].match(new RegExp(`${name}="([^"]*)"`));
  return found ? found[1] : null;
};

const panelChunks = (html) => {
  const start = html.indexOf(`<div class="${PANEL.panels}"`);
  const end = html.indexOf(`<p class="${PANEL.hint}">`, start);
  if (start < 0 || end < 0) throw new Error('could not find the #projects panels in index.html');
  const body = html.slice(start, end);
  const missing = [PANEL.num, PANEL.title, PANEL.desc, PANEL.media, PANEL.tags, PANEL.tag, PANEL.links, PANEL.link, PANEL.badge]
    .filter((name) => !hasClass(body, name));
  if (missing.length) {
    throw new Error(`index.html #projects has no .${missing.join(', .')} from the panel class contract in site-contracts.js`);
  }
  return body
    .split(new RegExp(`(?=<div class="${escapePattern(PANEL.card)})`))
    .filter((chunk) => chunk.startsWith(`<div class="${PANEL.card}`));
};

const parsePanel = (chunk) => {
  const card = escapePattern(PANEL.card);
  const id = attr(chunk, new RegExp(`<div class="${card}[^>]*>`), 'id')?.match(/spotPanel-(\d+)/)?.[1];
  const num = chunk.match(new RegExp(`<span class="${escapePattern(PANEL.num)}">(\\d+)<\\/span>`))?.[1];
  const title = chunk.match(new RegExp(`<h3 class="${escapePattern(PANEL.title)}">([\\s\\S]*?)<\\/h3>`))?.[1];
  if (!id || !num || !title) throw new Error(`unreadable project panel: ${chunk.slice(0, 120)}`);

  const media = chunk.match(new RegExp(`<div class="${escapePattern(PANEL.media)}">([\\s\\S]*?)<\\/div>`))?.[1] ?? '';
  const img = media.match(/<img\b[^>]*>/)?.[0] ?? '';
  const webp = media.match(/<source\b(?![^>]*media=)[^>]*srcset="([^"]+)"[^>]*type="image\/webp"/)?.[1] ?? null;
  const webpSmall = media.match(/<source\b[^>]*media="[^"]*"[^>]*srcset="([^"]+)"[^>]*type="image\/webp"/)?.[1] ?? null;
  const tags = [...(chunk.match(new RegExp(`<div class="${escapePattern(PANEL.tags)}">([\\s\\S]*?)<\\/div>`))?.[1] ?? '')
    .matchAll(new RegExp(`<span class="${escapePattern(PANEL.tag)}">([\\s\\S]*?)<\\/span>`, 'g'))].map((m) => collapse(m[1]));

  const links = [...(chunk.match(new RegExp(`<div class="${escapePattern(PANEL.links)}">([\\s\\S]*?)<\\/div>`))?.[1] ?? '')
    .matchAll(new RegExp(`<a class="${escapePattern(PANEL.link)}" href="([^"]+)"([^>]*)>([\\s\\S]*?)<\\/a>`, 'g'))]
    .map((m) => ({ href: m[1], attrs: m[2], label: collapse(m[3]) }));

  const desc = chunk.match(new RegExp(`<p class="${escapePattern(PANEL.desc)}">([\\s\\S]*?)<\\/p>`))?.[1];
  if (!desc) throw new Error(`project panel ${id} has no .${PANEL.desc}`);

  return {
    id,
    slug: SLUGS[id],
    num,
    title: collapse(title),
    badge: chunk.match(new RegExp(`<span class="${escapePattern(PANEL.badge)}">([\\s\\S]*?)<\\/span>`))?.[1]?.trim() ?? null,
    description: collapse(desc),
    tags,
    links,
    media: img
      ? {
          src: attr(img, /<img\b[^>]*>/, 'src'),
          webp,
          webpSmall,
          alt: attr(img, /<img\b[^>]*>/, 'alt') ?? '',
          width: attr(img, /<img\b[^>]*>/, 'width') ?? '800',
          height: attr(img, /<img\b[^>]*>/, 'height') ?? '450',
        }
      : null,
  };
};

const decode = (text) =>
  text
    .replace(/<[^>]+>/g, ' ')
    .replace(/&mdash;/g, '-')
    .replace(/&ndash;/g, '–')
    .replace(/&rsquo;|&#8217;/g, '’')
    .replace(/&lsquo;|&#8216;/g, '‘')
    .replace(/&ldquo;|&#8220;/g, '“')
    .replace(/&rdquo;|&#8221;/g, '”')
    .replace(/&hellip;/g, '…')
    .replace(/&times;/g, '×')
    .replace(/&bull;/g, '•')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Fallback for a project without hand-written search copy. Prefer the first
 * complete sentence; otherwise stop at a clause boundary. Never return a bare
 * prefix such as "(New" or "healthy or" just because it fits the byte budget.
 */
const summarise = (text, limit = 158) => {
  if (text.length <= limit) return text;
  const sentence = text.slice(0, limit + 1).match(/^(.{80,}?[.!?])(?:\s|$)/);
  if (sentence) return sentence[1];
  const cut = text.slice(0, limit);
  const clause = Math.max(cut.lastIndexOf(','), cut.lastIndexOf(';'), cut.lastIndexOf(' — '));
  const space = cut.lastIndexOf(' ');
  const boundary = clause >= 80 ? clause : space > 80 ? space : limit;
  return `${cut.slice(0, boundary).replace(/[ ,.;:—-]+$/, '')}…`;
};

const escapeAttr = (text) => text.replace(/&(?![a-z#0-9]+;)/gi, '&amp;').replace(/"/g, '&quot;');

const header = () => `  <header id="site-header">
    <div class="header-blur" aria-hidden="true"><span></span><span></span><span></span></div>
    <div class="header-inner">
      <a class="logo-box" href="/">PARTH SONI<sup>PORTFOLIO</sup></a>
      <nav aria-label="Main navigation">
        <a href="/#about">About</a>
        <a href="/#experience">Experience</a>
        <a href="/#projects">Projects</a>
        <a href="/#skills">Skills</a>
        <a href="/#certificates">Certificates</a>
        <a href="/#contact">Get In Touch</a>
      </nav>
      <button class="menu-toggle" id="menuToggle" aria-label="Toggle menu" aria-controls="mobileNav" aria-expanded="false">&#9776;</button>
    </div>
  </header>

  <nav class="mobile-nav" id="mobileNav" aria-label="Mobile navigation">
    <a href="/#about" class="mobile-link">About</a>
    <a href="/#experience" class="mobile-link">Experience</a>
    <a href="/#projects" class="mobile-link">Projects</a>
    <a href="/#skills" class="mobile-link">Skills</a>
    <a href="/#certificates" class="mobile-link">Certificates</a>
    <a href="/#contact" class="mobile-link">Get In Touch</a>
  </nav>
`;

/**
 * The chart data file for one project. Every project page carries one, so a
 * project without figures says so in its own file (kind: "list") rather than
 * going quietly missing from the generator's output.
 */
/** The three shapes a chart file may describe. A typo used to render as a bar. */
const CHART_KINDS = ['bar', 'line', 'list'];

export const loadChart = async (slug) => {
  const raw = await readIfExists(`data/projects/${slug}.json`);
  if (!raw) throw new Error(`no chart data at data/projects/${slug}.json`);
  const chart = JSON.parse(raw);
  if (!CHART_KINDS.includes(chart.kind)) {
    throw new Error(`${slug}: chart kind "${chart.kind}" is not one of ${CHART_KINDS.join(', ')}`);
  }
  if (!chart.question || !chart.question.trim().endsWith('?')) {
    throw new Error(`${slug}: the chart title is not a question`);
  }
  if (!chart.headline?.value || !chart.headline?.label) {
    throw new Error(`${slug}: the chart has no headline figure`);
  }
  const points = Array.isArray(chart.points) ? chart.points : [];
  if (chart.kind === 'list') {
    if (!Array.isArray(chart.list) || !chart.list.length) throw new Error(`${slug}: list chart with no items`);
  } else if (points.length < 2) {
    throw new Error(`${slug}: ${points.length} point(s) is not a chart`);
  }
  for (const point of points) {
    if (typeof point.value !== 'number' || !isFinite(point.value)) throw new Error(`${slug}: non-numeric point`);
    if (!point.label || !point.display) throw new Error(`${slug}: a point has no label or display value`);
  }
  return chart;
};

/**
 * The figure of a project page. It ships the question, the headline figure and a
 * table of every value, all built from the same JSON that project-chart.js
 * fetches, so the page reads with no script and the table can never disagree
 * with the drawing. The caller wraps it in the section, so the case study reads
 * in one order on every page.
 */
const chartSection = (chart) => {
  const open = `        <figure class="pc" data-chart="/data/projects/${chart.slug}.json">
          <figcaption>
            <h3 class="pc-question" id="project-chart-question">${chart.question}</h3>
            <p class="pc-headline"><b>${chart.headline.value}</b> ${chart.headline.label}</p>
          </figcaption>
`;
  const tail = `          <p class="pc-source">Source: <a href="${chart.sourceUrl}" rel="noopener">${chart.source}</a> Read ${readableDate(chart.readOn)}.</p>
${chart.note ? `          <p class="pc-note">${chart.note}</p>\n` : ''}        </figure>
`;

  if (chart.kind === 'list') {
    return `${open}          <ul class="pc-list">
${chart.list.map((item) => `            <li>${item}</li>`).join('\n')}
          </ul>
${tail}`;
  }

  const last = chart.points[chart.points.length - 1];
  return `${open}          <div class="pc-plot" data-pc-plot></div>
          <p class="pc-read" data-pc-read aria-live="polite">${chart.read || 'Latest &middot; '}${last.label}: ${last.display} ${chart.unit}</p>
          <table class="pc-table">
            <caption>Every value in the chart</caption>
            <thead><tr><th scope="col">${chart.kind === 'line' ? 'Friday' : 'Point'}</th><th scope="col">${chart.unit || 'Value'}</th></tr></thead>
            <tbody>
${chart.points.map((point) => `              <tr><th scope="row">${point.label}</th><td>${point.display}</td></tr>`).join('\n')}
            </tbody>
          </table>
${tail}`;
};

const page = ({ project, previous, next, csp, referrer, chart }) => {
  const url = `${SITE}/projects/${project.slug}/`;
  const title = `${project.title} | Parth Soni`;
  const meta = PROJECT_META[project.slug];
  if (!meta) throw new Error(`no PROJECT_META entry for ${project.slug}`);
  if (!CASE_STUDIES[project.slug]) throw new Error(`no CASE_STUDIES entry for ${project.slug}`);
  // Only a SoftwareApplication reads these two, so a CreativeWork that carried
  // them would lose them without a word. Say so instead of dropping them.
  if (meta.type !== 'SoftwareApplication' && (meta.category || meta.operatingSystem)) {
    throw new Error(`${project.slug}: a ${meta.type} does not publish category or operatingSystem — remove them`);
  }
  const summaryText = meta.description || summarise(decode(project.description));
  const summary = escapeAttr(summaryText);
  const ogTitle = escapeAttr(`${decode(project.title)} - Parth Soni`);
  const image = project.media?.src
    ? `${SITE}/og-${project.slug}.jpg`
    : `${SITE}/og-card.png`;
  const imageType = image.endsWith('.png') ? 'png' : 'jpeg';
  const imageAlt = escapeAttr(project.media?.alt || OG_IMAGE_ALT);
  const workId = `${url}#work`;
  const webpageId = `${url}#webpage`;
  const outwardUrls = project.links
    .map((link) => link.href)
    .filter((href) => /^https:\/\//.test(href) && !href.startsWith('https://medium.com/@'));
  const repository = project.links.find((link) => link.href.startsWith('https://github.com/'))?.href;
  const work = {
    '@type': meta.type,
    '@id': workId,
    name: decode(project.title),
    description: summaryText,
    url,
    image,
    author: { '@id': `${SITE}/#parth-soni` },
    isPartOf: { '@id': `${SITE}/#website` },
    mainEntityOfPage: { '@id': webpageId },
    datePublished: PAGE_PUBLISHED,
    dateModified: meta.modified,
    inLanguage: 'en-IE',
    keywords: project.tags.map(decode).join(', '),
    ...(outwardUrls.length ? { sameAs: outwardUrls } : {}),
    ...(meta.type === 'SoftwareApplication'
      ? {
          applicationCategory: meta.category,
          operatingSystem: meta.operatingSystem,
          ...(repository ? { codeRepository: repository } : {}),
        }
      : {}),
  };
  const structuredData = JSON.stringify(
    {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          '@id': webpageId,
          url,
          name: decode(project.title),
          description: summaryText,
          inLanguage: 'en-IE',
          isPartOf: { '@id': `${SITE}/#website` },
          about: { '@id': workId },
          breadcrumb: { '@id': `${url}#breadcrumb` },
          primaryImageOfPage: { '@type': 'ImageObject', url: image, width: 1200, height: 630 },
          datePublished: PAGE_PUBLISHED,
          dateModified: meta.modified,
        },
        work,
        {
          '@type': 'BreadcrumbList',
          '@id': `${url}#breadcrumb`,
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
            { '@type': 'ListItem', position: 2, name: 'Projects', item: `${SITE}/#projects` },
            { '@type': 'ListItem', position: 3, name: decode(project.title), item: url },
          ],
        },
      ],
    },
    null,
    2,
  ).replace(/</g, '\\u003c');
  const media = project.media
    ? `      <div class="pp-media">
        <picture>
${project.media.webpSmall ? `          <source media="(max-width: 760px)" srcset="/${project.media.webpSmall}" type="image/webp" />
` : ''}${project.media.webp ? `          <source srcset="/${project.media.webp}" type="image/webp" />
` : ''}          <img src="/${project.media.src}" alt="${escapeAttr(project.media.alt)}" width="${project.media.width}" height="${project.media.height}" loading="eager" fetchpriority="high" decoding="async" />
        </picture>
      </div>
`
    : '';

  // The panel links to this very page; a page linking to itself is noise.
  const outward = project.links.filter((link) => link.href !== `/projects/${project.slug}/`);
  const links = outward.length
    ? `      <div class="pp-links">
${outward
  .map(
    (link) =>
      `        <a class="${PANEL.link}" href="${link.href}"${link.attrs ? link.attrs : ''}>${link.label}</a>`,
  )
  .join('\n')}
      </div>
`
    : '';

  const study = CASE_STUDIES[project.slug];
  const chartHtml = chartSection(chart);
  /* Every page reads in one order: the problem, what was built, the figure, the
     stack, the live link, and what the project does not do. The six names are
     the same on all eleven pages so a reader who has seen one can skip to the
     part they want on the next. */
  const live = links || '      <p>No public link is published for this project.</p>\n';
  const caseHtml = `      <section class="pp-case" aria-label="The problem">
        <h2>The problem</h2>
        <p>${study.question}</p>
      </section>
      <section class="pp-case" aria-label="What I built">
        <h2>What I built</h2>
        <p>${study.contribution}</p>
        <p>${study.method}</p>
      </section>
      <section class="pp-case" aria-label="The figure">
        <h2>The figure</h2>
        <div class="pp-chart-wrap">
${chartHtml}        </div>
        <p>${study.evidence}</p>
      </section>
      <section class="pp-case" aria-label="The stack">
        <h2>The stack</h2>
        <div class="pp-tags">
${project.tags.map((tag) => `          <span class="${PANEL.tag}">${tag}</span>`).join('\n')}
        </div>
      </section>
      <section class="pp-case" aria-label="The live link">
        <h2>The live link</h2>
${live}      </section>
      <section class="pp-case" aria-label="What it does not do">
        <h2>What it does not do</h2>
        <p>${study.limitations}</p>
      </section>
`;

  const navLink = (item, direction) =>
    `        <a class="pp-nav-link${direction === 'next' ? ' pp-nav-next' : ''}" href="/projects/${item.slug}/" rel="${direction}">
          <span class="pp-nav-kicker">${direction === 'next' ? 'Next project &rarr;' : '&larr; Previous project'}</span>
          <span class="pp-nav-title">${item.title}</span>
        </a>`;

  return `<!DOCTYPE html>
<html lang="en-IE">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />

  <!-- GENERATED FILE - do not edit by hand.
       tools/build-projects.mjs writes this page from the #projects panel for
       "${project.title}" in index.html, so the page and the panel cannot disagree.
       Edit the panel (or the slug table in the tool), then run:
         node tools/build-projects.mjs
       The CSP below is copied from index.html; _headers carries the full policy
       for every path, so these pages need no second declaration there. -->

  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="referrer" content="${referrer}" />
  <meta name="description" content="${summary}" />
  <meta name="author" content="${AUTHOR}" />
  <link rel="canonical" href="${url}" />
  <meta name="theme-color" content="#f6f5f1" />
  <meta property="og:type" content="article" />
  <meta property="og:locale" content="en_IE" />
  <meta property="og:site_name" content="${SITE_NAME}" />
  <meta property="og:title" content="${ogTitle}" />
  <meta property="og:description" content="${summary}" />
  <meta property="og:url" content="${url}" />
  <meta property="og:image" content="${image}" />
  <meta property="og:image:type" content="image/${imageType}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${imageAlt}" />
  <meta property="article:published_time" content="${PAGE_PUBLISHED}" />
  <meta property="article:modified_time" content="${meta.modified}" />
  <meta property="article:author" content="${SITE}/#parth-soni" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${ogTitle}" />
  <meta name="twitter:description" content="${summary}" />
  <meta name="twitter:image" content="${image}" />
  <meta name="twitter:image:alt" content="${imageAlt}" />
  <title>${title}</title>
  <script type="application/ld+json">
${structuredData}
  </script>
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="icon" href="/favicon.ico" sizes="any" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <link rel="manifest" href="/site.webmanifest" />
  <link rel="preload" href="/fonts/dmsans.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="preload" href="/fonts/dmsans-italic.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="preload" href="/fonts/inter.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="stylesheet" href="/style.css" />
</head>
<body>

  <a class="skip-link" href="#main">Skip to content</a>

${header()}
  <main id="main">
    <article class="project-page" aria-labelledby="project-title">
      <a class="pp-back" href="/#projects"><span aria-hidden="true">&larr;</span> All projects</a>
      <p class="section-kicker"><b>03</b>Projects</p>
      <div class="pp-head">
        <span class="${PANEL.num}">${project.num}</span>
        <h1 class="pp-title" id="project-title">${project.title}</h1>
${project.badge ? `        <span class="${PANEL.badge}">${project.badge}</span>
` : ''}      </div>
${caseHtml}${media}      <nav class="pp-nav" aria-label="More projects">
${navLink(previous, 'prev')}
${navLink(next, 'next')}
      </nav>
    </article>
  </main>

  <footer class="pp-footer">
    <div class="pp-footer-inner">
      <p class="pp-footer-copy">&copy; ${YEAR} Parth Soni &bull; Dublin, Ireland</p>
      <div class="pp-footer-links">
        <a href="/">Portfolio</a>
        <a href="/#projects">All projects</a>
        <a href="${mailto()}">Get in touch</a>
      </div>
    </div>
  </footer>

  <script src="/script.js"></script>
</body>
</html>
`;
};

/** Every generated page, keyed by workspace-relative path. */
export const buildAll = async () => {
  const index = await readFile(new URL('index.html', ROOT), 'utf8');
  const csp = index.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i)?.[1];
  const referrer = index.match(/<meta\s+name="referrer"\s+content="([^"]+)"/i)?.[1];
  if (!csp || !referrer) throw new Error('index.html has no meta CSP / referrer to copy');

  const projects = panelChunks(index).map(parsePanel).sort((a, b) => Number(a.num) - Number(b.num));

  const missing = projects.filter((project) => !project.slug);
  if (missing.length) {
    throw new Error(
      `no slug for panel(s) ${missing.map((project) => project.id).join(', ')} — add them to SLUGS`,
    );
  }
  const seen = new Set();
  for (const project of projects) {
    if (seen.has(project.slug)) throw new Error(`two panels share the slug "${project.slug}"`);
    seen.add(project.slug);
  }

  const charts = new Map();
  for (const project of projects) charts.set(project.slug, await loadChart(project.slug));

  const pages = new Map();
  projects.forEach((project, i) => {
    const previous = projects[(i - 1 + projects.length) % projects.length];
    const next = projects[(i + 1) % projects.length];
    pages.set(
      `projects/${project.slug}/index.html`,
      page({ project, previous, next, csp, referrer, chart: charts.get(project.slug) }),
    );
  });
  return { pages, projects, csp };
};

const readIfExists = async (path) => {
  try {
    return await readFile(new URL(path, ROOT), 'utf8');
  } catch {
    return null;
  }
};

const sitemapProblems = async (projects) => {
  const sitemap = (await readIfExists('sitemap.xml')) ?? '';
  const problems = [];
  const expected = projects.map((project) => `${SITE}/projects/${project.slug}/`);
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => match[1].trim())
    .filter((loc) => loc.startsWith(`${SITE}/projects/`));
  for (const url of expected) {
    if (!listed.includes(url)) problems.push(`sitemap.xml is missing ${new URL(url).pathname}`);
  }
  for (const url of listed) {
    if (!expected.includes(url)) problems.push(`sitemap.xml lists ${new URL(url).pathname}, which has no project panel`);
  }
  for (const url of new Set(listed.filter((value, index) => listed.indexOf(value) !== index))) {
    problems.push(`sitemap.xml lists ${new URL(url).pathname} more than once`);
  }
  const known = listed.filter((url) => expected.includes(url));
  const wanted = expected.filter((url) => listed.includes(url));
  if (known.join('\n') !== wanted.join('\n')) {
    problems.push('sitemap.xml lists the project pages in a different order from the panels in index.html');
  }
  return problems;
};

const main = async () => {
  const check = process.argv.includes('--check');
  const { pages, projects, csp } = await buildAll();
  const problems = [];

  const stale = [];
  for (const [path, content] of pages) {
    const onDisk = await readIfExists(path);
    if (onDisk === content) continue;
    if (check) stale.push(path);
    else {
      await mkdir(new URL(path.replace(/index\.html$/, ''), ROOT), { recursive: true });
      await writeFile(new URL(path, ROOT), content);
    }
  }

  if (check) {
    for (const path of stale) problems.push(`${path} is out of date — run node tools/build-projects.mjs`);
    problems.push(...(await sitemapProblems(projects)));

    // Both published totals must agree with the panels they count, or the page
    // contradicts itself the moment a project is added or removed.
    const home = await readIfExists('index.html');
    const heading = home?.match(new RegExp(`<span class="${escapePattern(PANEL.countLabel)}">(\\d+) works<\\/span>`))?.[1];
    const footer = home?.match(new RegExp(`<div class="${escapePattern(PANEL.countNum)}" data-project-count>(\\d+)<\\/div>`))?.[1];
    if (heading !== String(projects.length)) {
      problems.push(`index.html heading says "${heading ?? '(missing)'} works" for ${projects.length} project panels`);
    }
    if (footer !== String(projects.length).padStart(2, '0')) {
      problems.push(`index.html footer says "${footer ?? '(missing)'} Projects" for ${projects.length} project panels`);
    }

    // A generated page whose CSP meta differs from index.html would enforce an
    // intersection with _headers on that path only, so re-read every page
    // rather than trusting the build we just did.
    for (const project of projects) {
      const path = `projects/${project.slug}/index.html`;
      const onDisk = await readIfExists(path);
      if (!onDisk) {
        problems.push(`${path} does not exist`);
        continue;
      }
      const pageCsp = onDisk.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i)?.[1];
      if (pageCsp !== csp) problems.push(`${path} carries a different CSP from index.html`);
      const canonical = onDisk.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      if (canonical !== `${SITE}/projects/${project.slug}/`) {
        problems.push(`${path} canonical is ${canonical ?? '(missing)'}`);
      }
      for (const src of onDisk.matchAll(/(?:href|src)="(\/[^"]+)"/g)) {
        const target = src[1].split('#')[0];
        if (target.startsWith('/projects/')) continue;
        if (target === '/') continue;
        if (!existsSync(new URL(`.${target}`, ROOT))) problems.push(`${path} links ${src[1]}, which does not exist`);
      }
    }
  }

  // A project that disappears from index.html should not leave a page behind.
  const dir = new URL('projects/', ROOT);
  if (existsSync(dir)) {
    const present = await readdir(dir, { withFileTypes: true });
    const expected = new Set(projects.map((project) => project.slug));
    for (const entry of present) {
      if (!entry.isDirectory()) continue;
      if (expected.has(entry.name)) continue;
      const message = `projects/${entry.name}/ has no panel in index.html`;
      if (check) problems.push(message);
      else {
        await rm(new URL(`${entry.name}/`, dir), { recursive: true, force: true });
        console.log(`removed ${message.slice(0, -' has no panel in index.html'.length)}`);
      }
    }
  }

  if (!check) {
    for (const [path] of pages) console.log(`wrote ${path}`);
    // A page the sitemap does not list is a page search engines are not told
    // about, so a short sitemap is a failure in write mode too, not a warning.
    problems.push(...(await sitemapProblems(projects)));
  }

  if (problems.length) {
    console.error(`\nproject pages FAILED (${problems.length} problem${problems.length === 1 ? '' : 's'})`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  if (check) console.log(`project pages OK (${pages.size} pages: ${projects.map((p) => p.slug).join(', ')})`);
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await main();
}
