/**
 * Rebuild the project charts that have a machine-readable source.
 *
 *   node tools/refresh-charts.mjs [--check]
 *
 * Each project page draws one small chart from `data/projects/<slug>.json`. Some
 * of those files describe a source this job can read: a repository's own data
 * file, a set of dataset files, a release's asset sizes, and the Content
 * Tracking Dashboard's watchlist. For those the numbers are fetched
 * and counted here, by the same rule the page's text explains, so a figure is
 * never typed by hand and never drifts in method — only in time, which `readOn`
 * records. `readOn` moves only when a figure moves: a week in which the source
 * reads the same writes nothing and leaves the date as it was, so a run that
 * finds nothing can say so instead of faking a change with a new date.
 *
 * The files it writes, and where each number comes from:
 *
 *   csnl-module-picker          modules.json in UCD-CSNL-Module_Picker:
 *                               courses per theme in the catalogue
 *   excel-python-eda            the dataset files in Excel_EDA: every row
 *                               in each CSV and in the first sheet of each
 *                               workbook (header included, so the rule is one
 *                               rule for both)
 *   herbarium-expense-tracker   the APK in each GitHub release, in MB
 *   content-tracking-dashboard  the watchlist endpoint, hours per year
 *   rbi-weekly-dashboard        the RBI dashboard’s weekly JSON, USD/INR per Friday
 *
 * A chart whose source is an app endpoint with its own shape — the visa
 * tracker, Terralens, Cents — is left alone and named in the output. Those
 * files are curated by hand and this job does not pretend otherwise.
 *
 * A source that does not answer is a failure: nothing is written — not even the
 * files a source before it did answer for — the run exits 1, and the message
 * names the URL. A failed fetch never becomes a zero, which is the one way a
 * refresh job can quietly make a chart lie, and a half-refreshed set of charts
 * is not left behind on disk either.
 *
 *   --check   report whether every file still matches its source; write
 *             nothing, exit 1 when any of them is stale
 *
 * No dependencies: Node's fetch and zlib, plus the two modules the pages
 * themselves load. Exit codes go through process.exitCode rather than
 * process.exit(), so a keep-alive socket from a fetch is never torn down
 * mid-close.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import aggregate from '../dash-aggregate.js';

import { MONTHS } from './site-meta.mjs';

const { buildLive, MONTH_NAMES } = aggregate;

const UA = { 'user-agent': 'parth-portfolio-wb/1.0 (+chart refresh)' };
const RAW = (repo, path) => `https://raw.githubusercontent.com/parth-soni-10/${repo}/main/${path}`;
const API = (repo, path) => `https://api.github.com/repos/parth-soni-10/${repo}/${path}`;
const WATCHLIST = 'https://contenttrackerdashboard.pages.dev/.netlify/functions/watchlist';
const RBI_FOREX = 'https://rbiweeklydashboard.pages.dev/data/forex-weekly.json';

/** Long month names, for a label that reads as prose. */
const today = () => new Date().toISOString().slice(0, 10);
const num = (n) => n.toLocaleString('en-US');

/** "7 December 2026" from a repository timestamp. */
function longDate(iso) {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "7 Dec 2026", which fits a chart label. */
function shortDate(iso) {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`;
}

async function getText(url, what) {
  const res = await fetch(url, { headers: UA, cache: 'no-store' });
  if (!res.ok) throw new Error(`${what} answered HTTP ${res.status} — ${url}`);
  return res.text();
}

async function getJson(url, what) {
  const text = await getText(url, what);
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`${what} did not answer JSON — ${url}`);
  }
}

/**
 * The entries of a zip file, by name, inflated. An `.xlsx` is a zip: the row
 * counts it reports live in `xl/worksheets/sheet1.xml`, and reading that needs
 * no library — just the central directory and one inflate.
 */
function zipEntries(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i > buf.length - 70000; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip file: no end-of-central-directory record');
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  const out = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error('damaged zip: bad central header');
    const method = buf.readUInt16LE(off + 10);
    const csize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const local = buf.readUInt32LE(off + 42);
    const name = buf.subarray(off + 46, off + 46 + nameLen).toString('utf8');
    const dataStart = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(dataStart, dataStart + csize);
    out.set(name, method === 0 ? raw : inflateRawSync(raw));
    off += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** Every row in a CSV, header included — the same rule the xlsx count uses. */
function csvRows(text) {
  const body = text.replace(/^\uFEFF/, '').replace(/\s+$/, '');
  return body ? body.split(/\r?\n/).length : 0;
}

/** Every row in the first sheet of a workbook, header included. */
function xlsxRows(buf) {
  const entries = zipEntries(buf);
  const sheet = [...entries.entries()].find(([name]) => /^xl\/worksheets\/sheet1\.xml$/.test(name));
  if (!sheet) throw new Error('no first sheet in the workbook');
  const xml = sheet[1].toString('utf8');
  return (xml.match(/<row\b/g) || []).length;
}

/** A chart object in the same key order every file on disk uses. */
function chart(existing, fields) {
  return {
    slug: existing.slug,
    question: fields.question ?? existing.question,
    kind: fields.kind,
    unit: fields.unit,
    ...(fields.read ? { read: fields.read } : {}),
    headline: fields.headline,
    featured: existing.featured,
    note: fields.note,
    source: fields.source,
    ...(fields.sourceUrl ? { sourceUrl: fields.sourceUrl } : {}),
    readOn: today(),
    points: fields.points,
  };
}

/* ------------------------------------------------------------------ sources */

/** Courses per theme, from the catalogue the picker itself is built from. */
const THEMES = {
  'Artificial Intelligence': 'Artificial intelligence',
  'Machine Learning and Data Science': 'Machine learning and data',
  'Networks and Distributed Computing': 'Networks and distributed',
  'Software Engineering': 'Software engineering',
  'Information and Communication Sciences, and Languages': 'Info and communication',
};

async function csnl(existing) {
  const url = RAW('UCD-CSNL-Module_Picker', 'modules.json');
  const catalogue = await getJson(url, "the picker's catalogue");
  const themes = Object.values(catalogue).map((t) => {
    const label = THEMES[t.theme];
    if (!label) throw new Error(`no short label for the theme "${t.theme}" in ${url} — add one to THEMES`);
    return { label, value: t.courses.length };
  });
  const total = themes.reduce((s, t) => s + t.value, 0);
  const biggest = themes.slice().sort((a, b) => b.value - a.value)[0];
  return chart(existing, {
    question: 'Which theme carries most of the CSNL catalogue?',
    kind: 'bar',
    unit: 'courses',
    read: 'Largest · ',
    headline: {
      value: String(biggest.value),
      label: `courses in the ${biggest.label.toLowerCase()} theme, the largest of ${themes.length}`,
    },
    note: 'A course counts once, in the theme the picker lists it under; credits are not weighted.',
    source: `modules.json in parth-soni-10/UCD-CSNL-Module_Picker, the catalogue the picker reads: ${total} courses across ${themes.length} themes.`,
    sourceUrl: 'https://github.com/parth-soni-10/UCD-CSNL-Module_Picker/blob/main/modules.json',
    points: themes
      .sort((a, b) => b.value - a.value)
      .map((t) => ({ label: t.label, value: t.value, display: num(t.value) })),
  });
}

/** The datasets the notebooks clean, counted row by row. */
const DATASETS = [
  { path: 'BankChurners/BankChurners.xlsx', label: 'Bank churners' },
  { path: 'Coursera IBM EDA/CarSalesByModelEnd.xlsx', label: 'Car sales by model' },
  { path: 'Coursera IBM EDA/Montgomery_Fleet_Equipment_Inventory_FA_PART_2_END.xlsx', label: 'Fleet inventory' },
  { path: 'Lufthansa.xlsx', label: 'Lufthansa flights' },
  { path: 'Pizza Sale Data/Enhanced_pizza_sell_data_2024-25.xlsx', label: 'Pizza sales' },
  { path: 'Sleep-Lifestyle/Sleep_health_and_lifestyle_dataset.csv', label: 'Sleep and lifestyle' },
  { path: 'bmtc analysis.xlsx', label: 'BMTC buses' },
  { path: 'us_airline_data.csv', label: 'US airline delays' },
];

async function excel(existing) {
  const rows = [];
  for (const dataset of DATASETS) {
    const url = RAW('Excel_EDA', encodeURI(dataset.path));
    const res = await fetch(url, { headers: UA, cache: 'no-store' });
    if (!res.ok) throw new Error(`${dataset.path} answered HTTP ${res.status} — ${url}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const value = dataset.path.endsWith('.csv') ? csvRows(buf.toString('utf8')) : xlsxRows(buf);
    rows.push({ label: dataset.label, value });
  }
  const total = rows.reduce((s, r) => s + r.value, 0);
  const biggest = rows.slice().sort((a, b) => b.value - a.value)[0];
  return chart(existing, {
    question: 'How many rows does each cleaned dataset carry?',
    kind: 'bar',
    unit: 'rows',
    read: 'Largest · ',
    headline: { value: num(total), label: `rows across the ${rows.length} dataset files in the repository` },
    note: `Every row in every file counts, header included, and the fleet inventory counts from its finished second part; ${biggest.label} is the largest at ${num(biggest.value)}.`,
    source: `The dataset files in parth-soni-10/Excel_EDA, counted from each CSV and the first sheet of each workbook: ${datasetsSentence(rows)}.`,
    sourceUrl: 'https://github.com/parth-soni-10/Excel_EDA',
    points: rows.sort((a, b) => b.value - a.value).map((r) => ({ label: r.label, value: r.value, display: num(r.value) })),
  });
}

/** "US airline delays 21,404" … for the source line. */
function datasetsSentence(rows) {
  return rows.map((r) => `${r.label} ${num(r.value)}`).join(', ');
}

/** The APK each release publishes, in MB. */
async function herbarium(existing) {
  const url = API('herbarium-expense-tracker', 'releases');
  const releases = await getJson(url, 'the release list');
  if (!Array.isArray(releases) || !releases.length) throw new Error(`no releases — ${url}`);
  const apks = [];
  let bundle = 0;
  for (const rel of releases) {
    for (const asset of rel.assets || []) {
      if (asset.name.endsWith('.apk')) {
        apks.push({
          date: rel.published_at,
          label: `${shortDate(rel.published_at)} ${rel.tag_name.replace('-latest', '')}`,
          value: Math.round((asset.size / 1e6) * 100) / 100,
        });
      }
      if (asset.name.endsWith('.aab')) bundle = Math.round((asset.size / 1e6) * 100) / 100;
    }
  }
  if (!apks.length) throw new Error(`no APK asset in any release — ${url}`);
  apks.sort((a, b) => a.date.localeCompare(b.date));
  const stable = apks.find((a) => a.label.endsWith('stable')) || apks[apks.length - 1];
  const listed = apks.map((a) => `herbarium-${a.label.split(' ').pop()}.apk (${longDate(a.date)})`);
  return chart(existing, {
    question: 'How heavy is the app on the phone?',
    kind: 'bar',
    unit: 'MB',
    headline: { value: `${stable.value.toFixed(2)} MB`, label: 'APK download for the stable release' },
    note: `Both are the APK itself, not the ${bundle.toFixed(2)} MB Android app bundle that Play would deliver.`,
    source: `GitHub release assets for parth-soni-10/herbarium-expense-tracker: ${listed.join(' and ')}, at ${apks.map((a) => a.value.toFixed(2)).join(' MB and ')} MB.`,
    sourceUrl: 'https://github.com/parth-soni-10/herbarium-expense-tracker/releases',
    points: apks.map((a) => ({ label: a.label, value: a.value, display: a.value.toFixed(2) })),
  });
}

/** Hours logged per year, from the store the dashboard reads. */
async function contentTracker(existing) {
  const url = `${WATCHLIST}?_ts=${Date.now()}`;
  const rows = await getJson(url, 'the watchlist');
  const built = buildLive(rows);
  const years = built.yearOrder.slice().sort();
  const points = years.map((year) => {
    const period = built.periods[year];
    if (!period) throw new Error(`no period built for ${year}`);
    return { label: year, value: period.hours, display: num(period.hours) };
  });
  const all = built.periods.all;

  /* A year the store has rows for but no screentime in is drawn at zero and
     said so, rather than quietly dropped: the bar is what the rows say. The
     date goes on the newest year that has hours, which is the year the eye
     reads as "this one so far". */
  const empty = points.filter((p) => p.value === 0);
  const counted = points.filter((p) => p.value > 0).pop() || points[points.length - 1];
  const emptyNote = empty.map((p) => {
    const count = rows.filter((row) => String(row.Year) === p.label).length;
    return `${p.label} holds ${count === 1 ? 'a single row' : `${count} rows`} with no logged screentime, so it draws at zero`;
  });
  const note = [...emptyNote, `${counted.label} counts to ${lastWatchDate(rows, counted.label)}.`].join('; ');

  return chart(existing, {
    question: 'Is each year of watching really busier than the one before?',
    kind: 'bar',
    unit: 'hours logged',
    headline: { value: num(all.hours), label: `hours logged across ${all.titles} titles since ${years[0]}` },
    note,
    source: `Content Tracking Dashboard's own watchlist endpoint: ${all.titles} rows, each screentime in minutes, summed per year and divided by 60.`,
    sourceUrl: WATCHLIST,
    points,
  });
}

/**
 * "22 November" — the newest date in the store's own `Watch Date` column, which
 * is written `22-Nov-26`. The month name is read from that column rather than
 * trusted from `Month`, so a row with one of them wrong cannot pick the date.
 */
function lastWatchDate(rows, year) {
  let best = null;
  for (const row of rows) {
    if (String(row.Year) !== year) continue;
    const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/.exec(String(row['Watch Date'] || '').trim());
    if (!m) continue;
    const month = MONTHS.findIndex((name) => name.toLowerCase().startsWith(m[2].toLowerCase()));
    if (month < 0) continue;
    const when = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const key = when * 10000 + month * 100 + Number(m[1]);
    if (!best || key > best.key) best = { key, month, day: Number(m[1]) };
  }
  if (!best) throw new Error('the watchlist carries no usable Watch Date');
  return `${best.day} ${MONTHS[best.month]}`;
}

/** The RBI dashboard's weekly USD/INR series, one point per Friday. */
async function rbi(existing) {
  const url = RBI_FOREX;
  const data = await getJson(url, 'the RBI dashboard’s weekly JSON');
  if (!data || typeof data !== 'object' || !Array.isArray(data.records) || data.records.length < 2) {
    throw new Error(`the RBI dashboard’s weekly JSON carries fewer than two records — ${url}`);
  }
  const records = data.records
    .map((record) => {
      const iso = record && typeof record.iso === 'string' ? record.iso : '';
      const when = new Date(`${iso}T00:00:00Z`);
      const value = record && record.usd_inr;
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(iso) ||
        Number.isNaN(when.getTime()) ||
        when.toISOString().slice(0, 10) !== iso ||
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        value <= 0
      ) {
        throw new Error(`the RBI dashboard’s weekly JSON carries a bad record — ${url}`);
      }
      const rounded = Math.round(value * 100) / 100;
      return {
        iso,
        label: `${when.getUTCDate()} ${MONTHS[when.getUTCMonth()].slice(0, 3)}`,
        value: rounded,
        display: rounded.toFixed(2),
      };
    })
    .sort((a, b) => a.iso.localeCompare(b.iso));

  if (new Set(records.map((r) => r.label)).size !== records.length) {
    throw new Error(`the RBI dashboard’s weekly JSON repeats a Friday — ${url}`);
  }

  const first = records[0];
  const last = records[records.length - 1];
  const high = records.reduce((a, b) => (b.value > a.value ? b : a));
  const low = records.reduce((a, b) => (b.value < a.value ? b : a));
  const start = first.iso.slice(0, 4) === last.iso.slice(0, 4)
    ? longDate(first.iso).replace(/ \d{4}$/, '')
    : longDate(first.iso);

  return chart(existing, {
    kind: 'line',
    unit: 'rupees per dollar',
    headline: { value: last.display, label: `rupees per dollar on ${longDate(last.iso)}` },
    note: `The rate moved from ${first.display} on ${longDate(first.iso)} to ${last.display} on ${longDate(last.iso)}, with a high of ${high.display} on ${longDate(high.iso)} and a low of ${low.display} on ${longDate(low.iso)}.`,
    source: `RBI Weekly Dashboard, data/forex-weekly.json, which stores each Friday’s figure from the RBI Weekly Statistical Supplement: ${start} to ${longDate(last.iso)}.`,
    sourceUrl: url,
    points: records.map(({ label, value, display }) => ({ label, value, display })),
  });
}

/* -------------------------------------------------------------------- write */

const SOURCES = [
  ['csnl-module-picker', csnl],
  ['excel-python-eda', excel],
  ['herbarium-expense-tracker', herbarium],
  ['content-tracking-dashboard', contentTracker],
  ['rbi-weekly-dashboard', rbi],
];

/** The charts this job does not own, and why. Printed, never written. */
const CURATED = {
  'irish-visa-decision-tracker': 'the tracker’s own data file, read by hand',
  'terralens-earth': 'the Terralens app’s summary JSON, read by hand',
  'cents-expense-tracker': 'the Cents app, read by hand',
  'job-ad-scraper': 'a list, not a series',
  'interactive-tableau-dashboards': 'a list, not a series',
  'pink-eye-cnn': 'a list, not a series',
};

async function main() {
  const check = process.argv.includes('--check');
  const failures = [];
  const pending = [];

  for (const [slug, build] of SOURCES) {
    const path = `data/projects/${slug}.json`;
    try {
      const existing = JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), 'utf8'));
      const built = chart(existing, await build(existing));
      const headline = `${built.headline.value} ${built.headline.label}`;
      const current = await readFile(new URL(`../${path}`, import.meta.url), 'utf8');

      /* Compare the figures, not the clock: the same source read on a later day
         is the same chart, so it keeps the `readOn` already committed and
         nothing is written. Only a figure that moved takes today's date. */
      const unchanged = JSON.stringify({ ...built, readOn: existing.readOn }, null, 2) + '\n';
      if (unchanged === current) {
        console.log(`✓ ${slug} — current (read ${existing.readOn})`);
        continue;
      }

      if (check) {
        console.error(`✗ ${slug} is stale — the source now reads: ${headline}`);
        failures.push(slug);
        continue;
      }
      pending.push({ path, text: JSON.stringify(built, null, 2) + '\n', slug, headline });
    } catch (e) {
      console.error(`✗ ${slug}: ${e.message}`);
      failures.push(slug);
    }
  }

  /* Nothing is written until every source has answered, so the failure message
     below is true: a source that timed out leaves every chart file as it was. */
  if (failures.length) {
    console.error(`\n✗ ${failures.length} source(s) failed: ${failures.join(', ')}`);
    console.error('  nothing was written — every chart keeps its last good figures');
    return 1;
  }

  for (const { path, text, slug, headline } of pending) {
    await writeFile(new URL(`../${path}`, import.meta.url), text);
    console.log(`✓ ${slug} — rewrote ${path}: ${headline}`);
  }

  for (const [slug, why] of Object.entries(CURATED)) {
    console.log(`· ${slug} — left alone: ${why}`);
  }

  console.log(`\n${pending.length} file(s) rewritten, ${SOURCES.length - pending.length} already current.`);
  return 0;
}

process.exitCode = await main();
