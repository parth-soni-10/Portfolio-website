#!/usr/bin/env node
/**
 * Refresh the five figures on /analysis/ from their real sources.
 *
 *   node tools/refresh-analysis.mjs            write analysis/index.html
 *   node tools/refresh-analysis.mjs --check    report staleness; write nothing
 *
 * The page is still written as an essay, but every number, chart bar, chart
 * point, caption date and source note in its five data sections is generated
 * here from the sources named beside it:
 *
 *   monthly-volume.csv + last-updated.json   Irish Visa Decision Tracker monthly rows
 *   office-summary.csv                       Irish Visa Decision Tracker office totals
 *   watchlist endpoint                       Content Tracking Dashboard rows and hours
 *   TerraLens summary.json                   NASA MERRA-2 trend counts
 *   RBI dashboard forex-weekly.json          USD/INR and reserves by Friday
 *
 * All five sources are fetched and validated before anything is written. A
 * failed or malformed source throws, names the URL, leaves the last good page
 * untouched and exits 1. No guessed or partial number is written.
 *
 * A run that reads the same figures writes nothing and leaves the read date as
 * it was. The read date moves only when a figure moves, or when it is 22 days
 * old: the freshness test allows 30 days. With one weekly Sunday run, the
 * oldest a read date can be at a run that moves it is 28 days (22 plus up to
 * 6), so 22 days leaves 2 days of margin inside the 30-day guard and uses a
 * real successful fetch for the new date.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import aggregate from '../dash-aggregate.js';
import { MONTHS, readableDate } from './site-meta.mjs';

const { buildLive } = aggregate;

const UA = { 'user-agent': 'parth-portfolio-wb/1.0 (+analysis refresh)' };
const RAW = (path) => `https://raw.githubusercontent.com/parth-soni-10/Irish-Visa-Tracker/main/${path}`;

export const SOURCES = {
  monthlyVolume: RAW('data/study/monthly-volume.csv'),
  officeSummary: RAW('data/study/office-summary.csv'),
  lastUpdated: RAW('data/last-updated.json'),
  watchlist: 'https://contenttrackerdashboard.pages.dev/.netlify/functions/watchlist',
  terralens: 'https://terralensearth.pages.dev/data/top26/trends/summary.json',
  rbi: 'https://rbiweeklydashboard.pages.dev/data/forex-weekly.json',
};

const HERE = new URL('..', import.meta.url);
const PAGE = new URL('analysis/index.html', HERE);

/** The test's limit is 30 days; refresh earlier so the schedule has slack. */
export const MAX_READ_AGE_DAYS = 30;
export const READ_REFRESH_DAYS = 22;

const num = (n) => Number(n).toLocaleString('en-US');
const round = (n, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;
const svgNum = (n) => String(round(n, 2));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function numberWord(n) {
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  return words[n] ?? String(n);
}

function joinAnd(parts) {
  if (parts.length <= 1) return parts[0] ?? '';
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

function isoDay(text, label, url) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error(`${label} is not an ISO date — ${url}`);
  const d = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== text) {
    throw new Error(`${label} is not a real date — ${url}`);
  }
  return d;
}

const longDate = (iso) => {
  const d = isoDay(iso, 'date', iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
const monthDay = (iso) => {
  const d = isoDay(iso, 'date', iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};

async function readSource(fetchImpl, url, label, type = 'text') {
  let res;
  try {
    res = await fetchImpl(url, { headers: UA, cache: 'no-store' });
  } catch (error) {
    throw new Error(`${label} could not be fetched (${error.message}) — ${url}`);
  }
  if (!res || !res.ok) throw new Error(`${label} answered HTTP ${res?.status ?? 'unknown'} — ${url}`);
  let text;
  try {
    text = await res.text();
  } catch (error) {
    throw new Error(`${label} could not be read (${error.message}) — ${url}`);
  }
  if (type === 'json') {
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`${label} did not answer JSON — ${url}`);
    }
  }
  return text;
}

function parseCsv(text, label, url) {
  const clean = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\s+$/, '');
  if (!clean) throw new Error(`${label} was empty — ${url}`);
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (quoted) throw new Error(`${label} has an unclosed quote — ${url}`);
  row.push(cell);
  rows.push(row);
  if (rows.length < 2) throw new Error(`${label} has no data rows — ${url}`);
  const header = rows[0].map((h) => h.trim());
  if (new Set(header).size !== header.length) throw new Error(`${label} has duplicate columns — ${url}`);
  return rows.slice(1).map((cells, index) => {
    if (cells.length !== header.length) {
      throw new Error(`${label} row ${index + 2} has ${cells.length} cells, expected ${header.length} — ${url}`);
    }
    return Object.fromEntries(header.map((key, i) => [key, cells[i].trim()]));
  });
}

function requireColumns(rows, columns, label, url) {
  const header = Object.keys(rows[0] || {});
  for (const col of columns) {
    if (!header.includes(col)) throw new Error(`${label} is missing column ${col} — ${url}`);
  }
}

function intCell(value, label, url) {
  if (!/^\d+$/.test(String(value))) throw new Error(`${label} is not a whole number — ${url}`);
  return Number(value);
}

/* --------------------------------------------------------------- sources */

export async function getVisaMonthly(fetchImpl = fetch) {
  const url = SOURCES.monthlyVolume;
  const updatedUrl = SOURCES.lastUpdated;
  const [csv, updated] = await Promise.all([
    readSource(fetchImpl, url, 'the monthly volume CSV'),
    readSource(fetchImpl, updatedUrl, 'the last-updated file', 'json'),
  ]);
  const parsed = parseCsv(csv, 'the monthly volume CSV', url);
  requireColumns(parsed, ['month', 'label', 'abu_dhabi', 'abuja', 'ankara', 'new_delhi_file_growth', 'total'], 'the monthly volume CSV', url);
  const rows = parsed.map((row) => {
    if (!/^\d{4}-\d{2}$/.test(row.month)) throw new Error(`the monthly volume CSV has a bad month "${row.month}" — ${url}`);
    const month = Number(row.month.slice(5, 7));
    if (month < 1 || month > 12) throw new Error(`the monthly volume CSV has a bad month "${row.month}" — ${url}`);
    const entry = {
      month: row.month,
      monthNum: month,
      label: row.label,
      abuDhabi: intCell(row.abu_dhabi, 'abu_dhabi', url),
      abuja: intCell(row.abuja, 'abuja', url),
      ankara: intCell(row.ankara, 'ankara', url),
      newDelhi: intCell(row.new_delhi_file_growth, 'new_delhi_file_growth', url),
      total: intCell(row.total, 'total', url),
    };
    if (entry.abuDhabi + entry.abuja + entry.ankara + entry.newDelhi !== entry.total) {
      throw new Error(`the monthly volume CSV total does not match its office columns for ${row.month} — ${url}`);
    }
    return entry;
  });
  if (!rows.length) throw new Error(`the monthly volume CSV has no rows — ${url}`);
  rows.sort((a, b) => a.month.localeCompare(b.month));
  if (new Set(rows.map((r) => r.month)).size !== rows.length) throw new Error(`the monthly volume CSV repeats a month — ${url}`);

  const year = rows[rows.length - 1].month.slice(0, 4);
  const months = rows.filter((r) => r.month.startsWith(`${year}-`));
  months.forEach((row, index) => {
    if (row.monthNum !== index + 1) throw new Error(`the monthly volume CSV for ${year} is not a contiguous run of months — ${url}`);
  });

  const report = typeof updated === 'object' && updated ? updated.report : null;
  const reportDate = isoDay(report, 'the last-updated report date', updatedUrl);
  const last = months[months.length - 1];
  if (report.slice(0, 7) !== last.month) {
    throw new Error(`the last-updated report date ${report} does not match the latest month ${last.month} — ${updatedUrl}`);
  }
  const dateText = `${reportDate.getUTCDate()} ${MONTHS[reportDate.getUTCMonth()]}`;
  const total = months.reduce((sum, row) => sum + row.total, 0);
  const periodRows = months.filter((row) => row.monthNum >= 9);
  const sepDec = periodRows.reduce((sum, row) => sum + row.total, 0);
  const first = (key) => {
    const row = months.find((r) => r[key] > 0);
    return row ? { month: MONTHS[row.monthNum - 1], monthNum: row.monthNum, value: row[key] } : null;
  };
  const starts = {
    abuDhabi: first('abuDhabi'),
    ankara: first('ankara'),
    newDelhi: first('newDelhi'),
  };
  const early = months.filter((row) => row.monthNum <= 8);
  const earlyAllAbuja =
    early.length === 8 &&
    early.every((row) => row.abuDhabi === 0 && row.ankara === 0 && row.newDelhi === 0 && row.abuja === row.total);

  return {
    year,
    months,
    last,
    report,
    dateText,
    total,
    sepDec,
    periodRows,
    periodPhrase: periodRows.length
      ? periodRows[0].monthNum === 9
        ? `September to ${MONTHS[last.monthNum - 1]}`
        : `${MONTHS[periodRows[0].monthNum - 1]} to ${MONTHS[last.monthNum - 1]}`
      : '',
    starts,
    startsLater: [starts.abuDhabi, starts.ankara, starts.newDelhi].filter((start) => start && start.monthNum > 8),
    early,
    earlyAllAbuja,
  };
}

export async function getVisaOffices(fetchImpl = fetch) {
  const url = SOURCES.officeSummary;
  const csv = await readSource(fetchImpl, url, 'the office summary CSV');
  const parsed = parseCsv(csv, 'the office summary CSV', url);
  requireColumns(parsed, ['office', 'slug', 'latest_report_date', 'decisions', 'approved', 'refused', 'approval_rate'], 'the office summary CSV', url);
  const order = ['new-delhi', 'beijing', 'abu-dhabi', 'abuja', 'ankara', 'dublin'];
  const rows = parsed.map((row) => {
    const decisions = intCell(row.decisions, 'decisions', url);
    const approved = intCell(row.approved, 'approved', url);
    const refused = intCell(row.refused, 'refused', url);
    if (approved + refused !== decisions) throw new Error(`the office summary CSV counts do not add up for ${row.office} — ${url}`);
    if (!/^\d{1,3}(\.\d)?%$/.test(row.approval_rate)) throw new Error(`the office summary CSV has a bad approval rate for ${row.office} — ${url}`);
    const rate = Number(row.approval_rate.replace('%', ''));
    if (!(rate > 0 && rate <= 100)) throw new Error(`the office summary CSV approval rate is out of range for ${row.office} — ${url}`);
    const computed = (approved / decisions) * 100;
    if (Math.abs(computed - rate) > 0.06) {
      throw new Error(`the office summary CSV approval rate does not match its counts for ${row.office} — ${url}`);
    }
    isoDay(row.latest_report_date, `latest_report_date for ${row.office}`, url);
    return {
      name: row.office,
      slug: row.slug,
      date: row.latest_report_date,
      decisions,
      approved,
      refused,
      rate: round(rate, 1),
      rateText: `${rate.toFixed(1)}%`,
    };
  });
  if (rows.length !== order.length || new Set(rows.map((r) => r.slug)).size !== rows.length) {
    throw new Error(`the office summary CSV does not list the six expected offices — ${url}`);
  }
  const bySlug = new Map(rows.map((row) => [row.slug, row]));
  for (const slug of order) {
    if (!bySlug.has(slug)) throw new Error(`the office summary CSV is missing ${slug} — ${url}`);
  }
  const offices = order.map((slug) => bySlug.get(slug));
  const dates = offices.map((office) => office.date).sort();
  return { offices, earliest: dates[0], latest: dates[dates.length - 1] };
}

/** The watchlist's own newest Watch Date for a year, read like refresh-charts. */
function lastWatchDate(rows, year) {
  let best = null;
  for (const row of rows) {
    if (String(row.Year) !== String(year)) continue;
    const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/.exec(String(row['Watch Date'] || '').trim());
    if (!m) continue;
    const month = MONTHS.findIndex((name) => name.toLowerCase().startsWith(m[2].toLowerCase()));
    if (month < 0) continue;
    const when = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const key = when * 10000 + month * 100 + Number(m[1]);
    if (!best || key > best.key) best = { key, month, day: Number(m[1]) };
  }
  if (!best) throw new Error('the watchlist carries no usable Watch Date for the latest counted year');
  return `${best.day} ${MONTHS[best.month]}`;
}

export async function getWatchlist(fetchImpl = fetch) {
  const url = `${SOURCES.watchlist}?_ts=${Date.now()}`;
  const rows = await readSource(fetchImpl, url, 'the watchlist', 'json');
  if (!Array.isArray(rows) || !rows.length) throw new Error(`the watchlist did not return a non-empty array — ${SOURCES.watchlist}`);
  if (!rows.every((row) => row && typeof row === 'object' && row.Year !== undefined)) {
    throw new Error(`the watchlist carries a malformed row — ${SOURCES.watchlist}`);
  }
  const built = buildLive(rows);
  if (!built || !built.periods || !Array.isArray(built.yearOrder) || !built.yearOrder.length) {
    throw new Error(`the watchlist could not be aggregated — ${SOURCES.watchlist}`);
  }
  const years = built.yearOrder.slice().sort((a, b) => String(a).localeCompare(String(b)));
  for (const year of [...years, 'all']) {
    const period = built.periods[year];
    if (!period || !Number.isFinite(period.hours) || period.hours < 0 || !Number.isFinite(period.titles)) {
      throw new Error(`the watchlist aggregation has no usable figures for ${year} — ${SOURCES.watchlist}`);
    }
  }
  const countedYears = years.filter((year) => built.periods[year].hours > 0);
  if (countedYears.length < 2) throw new Error(`the watchlist has fewer than two years with screentime — ${SOURCES.watchlist}`);
  const counted = countedYears[countedYears.length - 1];
  const newest = lastWatchDate(rows, counted);
  const empty = years
    .filter((year) => built.periods[year].hours === 0)
    .map((year) => ({ year, count: rows.filter((row) => String(row.Year) === String(year)).length }));
  return {
    rowsCount: rows.length,
    built,
    years,
    countedYears,
    counted,
    newest,
    empty,
  };
}

export async function getTerralens(fetchImpl = fetch) {
  const url = SOURCES.terralens;
  const summary = await readSource(fetchImpl, url, 'the TerraLens summary', 'json');
  if (!summary || typeof summary !== 'object' || !Array.isArray(summary.variables)) {
    throw new Error(`the TerraLens summary has no variables array — ${url}`);
  }
  const start = summary.period_start;
  const end = summary.period_end;
  if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start) {
    throw new Error(`the TerraLens summary has a bad period — ${url}`);
  }
  const wanted = ['t2m', 'qv2m', 'lwgab', 'aerosol'];
  const byId = new Map();
  for (const variable of summary.variables) {
    if (variable && typeof variable.variable_id === 'string') byId.set(variable.variable_id, variable);
  }
  const variables = {};
  for (const id of wanted) {
    const v = byId.get(id);
    if (!v) throw new Error(`the TerraLens summary is missing ${id} — ${url}`);
    for (const key of ['tested', 'significant', 'increasing', 'decreasing', 'not_significant']) {
      if (!Number.isInteger(v[key]) || v[key] < 0) throw new Error(`the TerraLens summary has a bad ${key} for ${id} — ${url}`);
    }
    if (v.significant > v.tested || v.increasing + v.decreasing !== v.significant) {
      throw new Error(`the TerraLens summary counts do not add up for ${id} — ${url}`);
    }
    if (v.significant + v.not_significant > v.tested) {
      throw new Error(`the TerraLens summary tested counts do not add up for ${id} — ${url}`);
    }
    variables[id] = v;
  }
  const tileCounts = new Set(wanted.map((id) => variables[id].tested));
  if (tileCounts.size !== 1) throw new Error(`the TerraLens summary signals do not share one tile count — ${url}`);
  return { start, end, years: end - start + 1, tested: variables.t2m.tested, variables };
}

export async function getRbi(fetchImpl = fetch) {
  const url = SOURCES.rbi;
  const data = await readSource(fetchImpl, url, 'the RBI weekly JSON', 'json');
  if (!data || typeof data !== 'object' || !Array.isArray(data.records) || data.records.length < 2) {
    throw new Error(`the RBI weekly JSON carries fewer than two records — ${url}`);
  }
  const records = data.records.map((record) => {
    if (!record || typeof record !== 'object') throw new Error(`the RBI weekly JSON has a malformed record — ${url}`);
    const iso = typeof record.iso === 'string' ? record.iso : '';
    const d = isoDay(iso, 'RBI record date', url);
    if (d.getUTCDay() !== 5) throw new Error(`the RBI weekly JSON has a non-Friday record ${iso} — ${url}`);
    for (const [key, value] of [['usd_inr', record.usd_inr], ['total_usd', record.total_usd]]) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        throw new Error(`the RBI weekly JSON has a bad ${key} on ${iso} — ${url}`);
      }
    }
    return { iso, usdInr: record.usd_inr, totalUsd: record.total_usd };
  });
  records.sort((a, b) => a.iso.localeCompare(b.iso));
  if (new Set(records.map((r) => r.iso)).size !== records.length) throw new Error(`the RBI weekly JSON repeats a Friday — ${url}`);
  const first = records[0];
  const last = records[records.length - 1];
  return { records, first, last };
}

export async function fetchAnalysisSources(fetchImpl = fetch) {
  const [monthly, offices, watchlist, terralens, rbi] = await Promise.all([
    getVisaMonthly(fetchImpl),
    getVisaOffices(fetchImpl),
    getWatchlist(fetchImpl),
    getTerralens(fetchImpl),
    getRbi(fetchImpl),
  ]);
  return { monthly, offices, watchlist, terralens, rbi };
}

/* -------------------------------------------------------------- rendering */

function officeDateRange(earliest, latest) {
  const a = isoDay(earliest, 'office date', earliest);
  const b = isoDay(latest, 'office date', latest);
  if (earliest === latest) return `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]} ${a.getUTCFullYear()}`;
  if (a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth()) {
    return `${a.getUTCDate()}&ndash;${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
  }
  if (a.getUTCFullYear() === b.getUTCFullYear()) {
    return `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]}&ndash;${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
  }
  return `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]} ${a.getUTCFullYear()}&ndash;${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
}

function plainDateRange(firstIso, lastIso) {
  const a = isoDay(firstIso, 'date', firstIso);
  const b = isoDay(lastIso, 'date', lastIso);
  if (a.getUTCFullYear() === b.getUTCFullYear()) {
    return `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]} to ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
  }
  return `${longDate(firstIso)} to ${longDate(lastIso)}`;
}

function renderMonthly(data, readDate) {
  const { year, months, last, dateText, total, sepDec, periodRows, periodPhrase, starts, startsLater, early, earlyAllAbuja } = data;
  const max = Math.max(1, ...months.map((row) => row.total));
  const x0 = 4.17;
  const slot = 292 / 12;
  const bars = months.map((row) => {
    const height = round((row.total / max) * 120, 2);
    const y = round(150 - height, 2);
    const x = round(x0 + (row.monthNum - 1) * slot, 2);
    return `            <rect class="an-bar" x="${svgNum(x)}" y="${svgNum(y)}" width="16" height="${svgNum(height)}" />`;
  }).join('\n');
  const letters = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  const ticks = months.map((row) => {
    const x = round(x0 + (row.monthNum - 1) * slot + 8, 2);
    return `            <text class="an-tick" x="${svgNum(x)}" y="165" text-anchor="middle">${letters[row.monthNum - 1]}</text>`;
  }).join('\n');

  const parts = [];
  if (starts.abuDhabi) parts.push(`Abu Dhabi appears in ${starts.abuDhabi.month} (${num(starts.abuDhabi.value)} rows)`);
  if (starts.ankara) parts.push(`Ankara in ${starts.ankara.month} (${num(starts.ankara.value)})`);
  if (starts.newDelhi) parts.push(`New Delhi&rsquo;s running file only begins to add rows in ${starts.newDelhi.month} (${num(starts.newDelhi.value)})`);
  const startsSentence = parts.length ? `${joinAnd(parts)}.` : '';
  const volumeSentence = periodRows.length
    ? `${num(total)} new rows in ${year} to ${dateText}, and ${num(sepDec)} of them arrive in ${periodPhrase}.`
    : `${num(total)} new rows in ${year} to ${dateText}.`;

  let prose = `<b>What it showed.</b> ${volumeSentence}`;
  if (earlyAllAbuja && startsLater.length) prose += ' That is not a rush of decisions: it is the record starting.';
  if (startsSentence) prose += ` ${startsSentence}`;
  prose += earlyAllAbuja
    ? ` For the first ${numberWord(early.length).toLowerCase()} months the same chart is all Abuja, so a month-on-month comparison across ${year} would compare offices, not time.`
    : ` The offices enter the record at different times, so a month-on-month comparison across ${year} would compare offices, not time.`;

  const desc = `Monthly count of new decision rows for the four offices that publish a running or weekly file, from ${num(months[0].total)} in ${MONTHS[months[0].monthNum - 1]} to ${num(last.total)} in ${MONTHS[last.monthNum - 1]}, through ${dateText}.`;

  return `        <p class="an-skill">01 &middot; Scraping and cleaning a public dataset</p>
        <h2 id="an-scrape">Six flat reports, one table</h2>
        <p class="an-copy">
          <b>The question.</b> The Irish visa offices publish their decisions as flat
          files with no history and no shared shape. Could those files become one table
          that answers &ldquo;what was decided, where, and when&rdquo;?
        </p>
        <p class="an-copy">
          <b>What I did.</b> A scheduled Python scraper fetches each office report,
          reads the decision rows, and writes them to one store with the office and the
          report period attached. Reports get corrected and reissued, so the run records
          what changed instead of overwriting the row it replaced.
        </p>
        <figure class="an-figure">
          <svg class="an-chart" viewBox="0 0 300 190" role="img" aria-labelledby="c1t c1d">
            <title id="c1t">New decision rows per month in ${year} to ${dateText}</title>
            <desc id="c1d">${desc}</desc>
            <line class="an-rule" x1="0" y1="150" x2="300" y2="150" />
${bars}
${ticks}
            <text class="an-label" x="0" y="184">New decision rows per month, ${year}</text>
          </svg>
          <figcaption>
            <b>Source:</b> Irish Visa Decision Tracker, <code>data/study/monthly-volume.csv</code>
            in its repository, read ${readDate}; ${MONTHS[last.monthNum - 1]} covers the month to ${dateText}.
            It counts Abu Dhabi, Abuja, Ankara and New Delhi&rsquo;s file growth; Beijing and
            Dublin publish a different shape of file and are counted on their own pages.
          </figcaption>
        </figure>
        <p class="an-copy">
          ${prose}
        </p>
        <a class="an-link" href="/projects/irish-visa-decision-tracker/">Irish Visa Decision Tracker &rarr;</a>`;
}

function renderOffices(data, readDate) {
  const { offices, earliest, latest } = data;
  const dateRange = officeDateRange(earliest, latest);
  const desc = offices
    .map((office, index) => `${office.name} ${office.rateText.replace('%', ' percent')} of ${num(office.decisions)}${index === 0 ? ' decisions' : ''}`)
    .join('; ') + '.';
  const rows = offices.map((office, index) => {
    const top = 15 + index * 38;
    const labelY = 11 + index * 38;
    const valueY = 23 + index * 38;
    const width = round(office.rate * 2.5, 2);
    return `            <text class="an-label" x="0" y="${labelY}">${office.name} &middot; ${num(office.decisions)}</text>
            <rect class="an-bar" x="0" y="${top}" width="${svgNum(width)}" height="8" />
            <text class="an-value" x="300" y="${valueY}" text-anchor="end">${office.rateText}</text>`;
  }).join('\n');

  const bySlug = new Map(offices.map((office) => [office.slug, office]));
  const lowest = offices.slice().sort((a, b) => a.rate - b.rate)[0];
  const ankara = bySlug.get('ankara');
  const delhi = bySlug.get('new-delhi');
  const beijing = bySlug.get('beijing');
  const dublin = bySlug.get('dublin');
  const lowestKind =
    lowest.slug === 'new-delhi'
      ? 'its cumulative official file'
      : lowest.slug === 'beijing'
        ? 'its cumulative snapshot'
        : lowest.slug === 'dublin'
          ? 'its latest snapshot'
          : 'one weekly report';
  const pp = 100 / ankara.decisions;
  const ppText = Math.abs(pp - 1) < 0.15 ? 'one' : pp >= 1 ? String(Math.round(pp)) : pp.toFixed(1);
  const ppWord = Math.abs(pp - 1) < 0.15 || Math.round(pp) === 1 ? 'point' : 'points';
  const prose = `<b>What it showed.</b> ${lowest.name}&rsquo;s ${lowest.rateText} is the lowest share, on ${num(lowest.decisions)} decisions in
          ${lowestKind}; ${ankara.name}&rsquo;s ${ankara.rateText} stands on ${num(ankara.decisions)}. New Delhi&rsquo;s ${num(delhi.decisions)}
          decisions are a cumulative file and Beijing&rsquo;s ${num(beijing.decisions)} a cumulative snapshot,
          while Dublin&rsquo;s latest snapshot holds ${num(dublin.decisions)} decisions. One case moves
          Ankara&rsquo;s rate by about ${ppText} percentage ${ppWord}, far more than it moves New
          Delhi&rsquo;s ${num(delhi.decisions)}. Put the count next to the share and the comparison stays
          honest; a single weekly report is still a small sample.`;

  return `        <p class="an-skill">03 &middot; Comparing groups with sample sizes</p>
        <h2 id="an-groups">One rate, six sample sizes</h2>
        <p class="an-copy">
          <b>The question.</b> Which visa office approves the most? The honest answer
          starts with how many decisions each rate stands on.
        </p>
        <p class="an-copy">
          <b>What I did.</b> Counted approvals and refusals per office from each
          office&rsquo;s published report, then put the count beside the share instead of
          ranking the shares on their own.
        </p>
        <figure class="an-figure">
          <svg class="an-chart" viewBox="0 0 300 232" role="img" aria-labelledby="c3t c3d">
            <title id="c3t">Approval share by office, with the number of decisions behind each share</title>
            <desc id="c3d">${desc}</desc>
${rows}
          </svg>
          <figcaption>
            <b>Source:</b> Irish Visa Decision Tracker, <code>data/study/office-summary.csv</code>,
            counts and shares from each office&rsquo;s latest published file (${dateRange}),
            read ${readDate}. New Delhi publishes a cumulative official file and
            Beijing a cumulative snapshot; Abu Dhabi, Abuja and Ankara publish one recent weekly
            report, and Dublin&rsquo;s count is its latest decision snapshot.
          </figcaption>
        </figure>
        <p class="an-copy">
          ${prose}
        </p>
        <a class="an-link" href="/projects/irish-visa-decision-tracker/">Irish Visa Decision Tracker &rarr;</a>`;
}

function renderWatchlist(data, readDate) {
  const { rowsCount, built, countedYears, newest, empty } = data;
  const values = countedYears.map((year) => ({ year, value: built.periods[year].hours }));
  const max = Math.max(1, ...values.map((v) => v.value));
  const n = values.length;
  const width = 240 / (2 * n - 1);
  const gap = width;
  const bars = values.map(({ year, value }, index) => {
    const height = round((value / max) * 88, 1);
    const y = round(132 - height, 1);
    const x = round(30 + index * (width + gap), 2);
    const center = round(x + width / 2, 2);
    const cls = index === n - 1 ? 'an-bar-soft' : 'an-bar';
    const labelY = round(Math.max(12, y - 8), 1);
    return {
      svg: `            <rect class="${cls}" x="${svgNum(x)}" y="${svgNum(y)}" width="${svgNum(width)}" height="${svgNum(height)}" />
            <text class="an-value" x="${svgNum(center)}" y="${svgNum(labelY)}" text-anchor="middle">${num(value)}</text>`,
      label: `            <text class="an-label" x="${svgNum(center)}" y="150" text-anchor="middle">${year}</text>`,
      center,
    };
  });
  const lastCenter = bars[bars.length - 1].center;
  const newestShort = newest.replace(/([A-Za-z]+)$/, (month) => month.slice(0, 3));
  const descParts = values.map(({ year, value }) => `${num(value)} hours in ${year}`);
  const lastDesc = descParts.pop();
  const desc = `${descParts.join(', ')}${descParts.length ? ' and ' : ''}${lastDesc} up to ${newest}.`;

  const emptySentence = empty.length
    ? `${empty.length === 1 ? 'One' : numberWord(empty.length)} ${empty.length === 1 ? 'entry' : 'entries'} dated ${joinAnd(empty.map((e) => e.year))} with no screentime ${empty.length === 1 ? 'is' : 'are'} left out.`
    : 'Every dated entry has screentime.';

  const previous = countedYears[countedYears.length - 2];
  const prior = countedYears[countedYears.length - 3];
  const contrast =
    previous !== undefined && prior !== undefined
      ? `${previous} carried ${num(built.periods[previous].hours)} hours against ${num(built.periods[prior].hours)} in ${prior}, on ${built.periods[previous].titles} logged titles against ${built.periods[prior].titles}. ${
          built.periods[previous].hours > built.periods[prior].hours
            ? 'So the busier year is real, not a rounding of the same habit.'
            : 'So the years differ, not by a rounding of the same habit.'
        } `
      : '';
  const latestYear = countedYears[countedYears.length - 1];
  const latest = built.periods[latestYear];
  const lighter = previous !== undefined && latest.hours < built.periods[previous].hours ? 'lighter' : 'heavier';
  const prose = `<b>What it showed.</b> ${contrast}${latestYear} stands at ${num(latest.hours)} hours to ${newest} on ${latest.titles} logged titles: a ${lighter}
          year so far, and a number that will keep moving because the year is not over.`;

  return `        <p class="an-skill">02 &middot; Tracking a published number over time</p>
        <h2 id="an-track">A watch log, measured by the year</h2>
        <p class="an-copy">
          <b>The question.</b> A dashboard shows this week and this year. Is the year
          actually different from the one before it, or does it only feel that way?
        </p>
        <p class="an-copy">
          <b>What I did.</b> Every logged title carries a watch date and a screentime, so
          I summed the screentime by year instead of by month. The dashboard reads the
          same rows from its own store, which is why its totals and these agree.
        </p>
        <figure class="an-figure">
          <svg class="an-chart" viewBox="0 0 300 170" role="img" aria-labelledby="c2t c2d">
            <title id="c2t">Hours logged per year</title>
            <desc id="c2d">${desc}</desc>
            <line class="an-rule" x1="0" y1="132" x2="300" y2="132" />
${bars.map((b) => b.svg).join('\n')}
${bars.map((b) => b.label).join('\n')}
            <text class="an-tick" x="${svgNum(lastCenter)}" y="163" text-anchor="middle">to ${newestShort}</text>
          </svg>
          <figcaption>
            <b>Source:</b> the Content Tracking Dashboard&rsquo;s own watchlist rows (${num(rowsCount)}
            entries), read from its endpoint on ${readDate}. Hours are the
            <code>Screentime</code> column in minutes, summed per year and divided by 60.
            ${emptySentence}
          </figcaption>
        </figure>
        <p class="an-copy">
          ${prose}
        </p>
        <a class="an-link" href="/projects/content-tracking-dashboard/">Content Tracking Dashboard &rarr;</a>`;
}

function renderTerra(data, readDate) {
  const { start, end, years, tested, variables } = data;
  const rows = [
    { id: 't2m', label: 'Air temperature (2 m)', short: 'Air temperature at 2 metres' },
    { id: 'qv2m', label: 'Specific humidity (2 m)', short: 'Specific humidity at 2 metres' },
    { id: 'lwgab', label: 'Downward longwave flux', short: 'Downward longwave flux' },
    { id: 'aerosol', label: 'Aerosol optical depth', short: 'Aerosol optical depth' },
  ].map((row, index) => {
    const variable = variables[row.id];
    const width = round((variable.significant / tested) * 200, 1);
    const yLabel = 11 + index * 40;
    const yBar = 15 + index * 40;
    const yValue = 23 + index * 40;
    return {
      ...row,
      variable,
      width,
      svg: `            <text class="an-label" x="0" y="${yLabel}">${row.label}</text>
            <rect class="an-bar" x="0" y="${yBar}" width="${svgNum(width)}" height="8" />
            <text class="an-value" x="300" y="${yValue}" text-anchor="end">${variable.significant} / ${tested}</text>`,
    };
  });
  const desc = `${rows[0].short}: ${rows[0].variable.significant} of ${tested} tiles. ${rows[1].short}: ${rows[1].variable.significant}. ${rows[2].short}: ${rows[2].variable.significant}. ${rows[3].short}: ${rows[3].variable.significant}.`;
  const t2m = variables.t2m;
  const aerosol = variables.aerosol;
  const risingClause =
    t2m.increasing > t2m.decreasing
      ? `and ${t2m.increasing} of those ${t2m.significant} are rising: the trend is not universal, but it is widespread and one-directional.`
      : `with ${t2m.increasing} rising and ${t2m.decreasing} falling.`;
  const aerosolClause =
    aerosol.decreasing > aerosol.increasing
      ? `Aerosols go the other way, with ${aerosol.decreasing} of ${aerosol.significant} significant tiles falling, which fits cleaner air over parts of the record.`
      : `Aerosols show ${aerosol.increasing} of ${aerosol.significant} significant tiles rising and ${aerosol.decreasing} falling.`;
  const prose = `<b>What it showed.</b> The temperature signal clears the test in ${t2m.significant} of ${tested}
          tiles, ${risingClause} ${aerosolClause} The
          ${t2m.not_significant} temperature tiles that do not clear the test are reported as &ldquo;not
          clear&rdquo;, not as &ldquo;no change&rdquo;.`;

  return `        <p class="an-skill">04 &middot; Geospatial and trend analysis</p>
        <h2 id="an-geo">Where a ${years}-year trend can be read</h2>
        <p class="an-copy">
          <b>The question.</b> &ldquo;The planet is warming&rdquo; is a global average. Where in a
          ${tested}-tile grid can the record actually show it, and where can it not?
        </p>
        <p class="an-copy">
          <b>What I did.</b> For each tile I fitted Sen&rsquo;s slope per decade on ${years} years
          of NASA MERRA-2 data, then ran a seasonal Mann&ndash;Kendall test with a
          Hamed&ndash;Rao-style correction and Benjamini&ndash;Hochberg adjustment across the
          ${tested} tiles of that signal. A tile counts only when the adjusted test clears the
          threshold.
        </p>
        <figure class="an-figure">
          <svg class="an-chart" viewBox="0 0 300 152" role="img" aria-labelledby="c4t c4d">
            <title id="c4t">Tiles with a significant trend, of ${tested} per signal</title>
            <desc id="c4d">${desc}</desc>
${rows.map((row) => row.svg).join('\n')}
          </svg>
          <figcaption>
            <b>Source:</b> TerraLens, <code>data/top26/trends/summary.json</code>, ${start}&ndash;${end},
            ${tested} tiles per signal, Benjamini&ndash;Hochberg correction within each signal; read
            ${readDate}.
          </figcaption>
        </figure>
        <p class="an-copy">
          ${prose}
        </p>
        <a class="an-link" href="/projects/terralens-earth/">TerraLens: NASA Earth Trend Explorer &rarr;</a>`;
}

function renderRbi(data, readDate) {
  const { records, first, last } = data;
  const n = records.length;
  const countLower = numberWord(n);
  const countWord = `${countLower[0].toUpperCase()}${countLower.slice(1)}`;
  const shortMonthDay = (iso) => {
    const d = isoDay(iso, 'date', iso);
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`;
  };
  const min = Math.min(...records.map((r) => r.usdInr));
  const max = Math.max(...records.map((r) => r.usdInr));
  const points = records.map((record, index) => {
    const x = round(4 + (index * 292) / (n - 1), 1);
    const y = max === min ? 60 : round(100 - ((record.usdInr - min) / (max - min)) * 80, 1);
    return { ...record, display: round(record.usdInr, 2).toFixed(2), x, y };
  });
  let high = points[0];
  let low = points[0];
  for (const point of points) {
    if (point.usdInr > high.usdInr) high = point;
    if (point.usdInr < low.usdInr) low = point;
  }
  const lastPoint = points[points.length - 1];
  const pointList = points.map((p) => `${svgNum(p.x)},${svgNum(p.y)}`).join(' ');
  const circles = points.map((p) => `            <circle class="an-dot" cx="${svgNum(p.x)}" cy="${svgNum(p.y)}" r="3" />`).join('\n');
  const highLabelY = Math.max(8, round(high.y - 7, 1));
  const highLabel = high === lastPoint
    ? `            <text class="an-value" x="${svgNum(round(high.x - 6, 1))}" y="${svgNum(highLabelY)}" text-anchor="end">${high.display}</text>`
    : `            <text class="an-value" x="${svgNum(high.x)}" y="${svgNum(highLabelY)}">${high.display}</text>`;
  const lastLabel = high === lastPoint
    ? ''
    : `            <text class="an-value" x="${svgNum(round(lastPoint.x - 6, 1))}" y="${svgNum(round(lastPoint.y - 8.3, 1))}" text-anchor="end">${lastPoint.display}</text>`;
  const firstTick = `            <text class="an-tick" x="${svgNum(points[0].x)}" y="118">${shortMonthDay(points[0].iso)}</text>`;
  const lastTick = `            <text class="an-tick" x="${svgNum(lastPoint.x)}" y="118" text-anchor="end">${shortMonthDay(lastPoint.iso)}</text>`;

  const dateRange = plainDateRange(first.iso, last.iso);
  const desc = `The rate starts at ${points[0].display} on ${longDate(first.iso)} and ends at ${lastPoint.display} on ${longDate(last.iso)}, with a high of ${high.display} on ${longDate(high.iso)} and a low of ${low.display} on ${longDate(low.iso)}.`;

  const rupeeChange = ((first.usdInr - last.usdInr) / first.usdInr) * 100;
  const reservesChange = ((first.totalUsd - last.totalUsd) / first.totalUsd) * 100;
  const rupeeVerb = rupeeChange >= 0 ? 'gained' : 'lost';
  const reservesVerb = reservesChange >= 0 ? 'fell' : 'rose';
  const year = last.iso.slice(0, 4);
  const within = (iso) => (iso.slice(0, 4) === year ? monthDay(iso) : longDate(iso));
  const highIndex = points.indexOf(high);
  const lowIndex = points.indexOf(low);
  const turnsUpAgain =
    highIndex > 0 && highIndex < lowIndex && lowIndex < points.length - 1 && lastPoint.usdInr > low.usdInr;
  const pathSentence = turnsUpAgain
    ? `Neither is a straight line: the rate rose to ${high.display} on ${within(high.iso)}, then fell to ${low.display} on ${within(low.iso)} before turning up again; a single Friday would have shown none of the direction.`
    : `The series moved between ${low.display} on ${within(low.iso)} and ${high.display} on ${within(high.iso)}; a single Friday would not show the whole path.`;
  const prose = `<b>What it showed.</b> The rupee ${rupeeVerb} ${Math.abs(rupeeChange).toFixed(1)}% against the dollar over the ${countLower}
          weeks, from ${points[0].display} to ${lastPoint.display}, and reserves ${reservesVerb} ${Math.abs(reservesChange).toFixed(1)}%, from ${num(first.totalUsd)} to ${num(last.totalUsd)}
          million dollars. ${pathSentence} ${countWord} points is still a short series, so this is a
          reading of ${countLower} weeks and not a forecast.`;

  return `        <p class="an-skill">05 &middot; Reading a short series without overclaiming</p>
        <h2 id="an-week">${countWord} Fridays of the rupee</h2>
        <p class="an-copy">
          <b>The question.</b> The Reserve Bank of India publishes a fresh spreadsheet
          every week. What does a week tell you, and what does it hide?
        </p>
        <p class="an-copy">
          <b>What I did.</b> The dashboard stores each Friday&rsquo;s figures rather than
          replacing them, so the weekly reports become a line. I plotted the USD/INR rate
          it holds and checked the reserves over the same ${countLower} weeks.
        </p>
        <figure class="an-figure">
          <svg class="an-chart" viewBox="0 0 300 125" role="img" aria-labelledby="c5t c5d">
            <title id="c5t">USD to INR rate on ${countLower} consecutive Fridays</title>
            <desc id="c5d">${desc}</desc>
            <line class="an-rule" x1="4" y1="100" x2="296" y2="100" />
            <polyline class="an-line" points="${pointList}" />
${circles}
${highLabel}
${lastLabel}
${firstTick}
${lastTick}
          </svg>
          <figcaption>
            <b>Source:</b> RBI Weekly Dashboard, <code>data/forex-weekly.json</code>: the USD/INR
            rate it stores for ${countLower} Fridays, ${dateRange}, from the RBI Weekly
            Statistical Supplement; read ${readDate}.
          </figcaption>
        </figure>
        <p class="an-copy">
          ${prose}
        </p>
        <a class="an-link" href="/projects/rbi-weekly-dashboard/">RBI Weekly Dashboard &rarr;</a>`;
}

/** Read the read date from the page's WebPage JSON-LD node. */
function pageReadOn(html) {
  const block = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  if (!block) throw new Error('analysis/index.html carries no JSON-LD block');
  const graph = JSON.parse(block[1])['@graph'];
  const page = graph.find((node) => node && node['@type'] === 'WebPage');
  if (!page || !/^\d{4}-\d{2}-\d{2}$/.test(page.dateModified || '')) {
    throw new Error('analysis/index.html WebPage node has no dateModified');
  }
  isoDay(page.dateModified, 'the analysis page dateModified', 'analysis/index.html');
  return page.dateModified;
}

export function renderAnalysisHtml(currentHtml, data, readOn) {
  const readDate = readableDate(readOn);
  const sections = [
    ['an-scrape', renderMonthly(data.monthly, readDate)],
    ['an-track', renderWatchlist(data.watchlist, readDate)],
    ['an-groups', renderOffices(data.offices, readDate)],
    ['an-geo', renderTerra(data.terralens, readDate)],
    ['an-week', renderRbi(data.rbi, readDate)],
  ];
  let html = currentHtml;
  for (const [id, content] of sections) {
    const pattern = new RegExp(`(<section class="an-block" aria-labelledby="${id}">)[\\s\\S]*?(\\n      </section>)`);
    if (!pattern.test(html)) throw new Error(`analysis/index.html has no section for ${id}`);
    html = html.replace(pattern, (_, open) => `${open}\n${content}\n      </section>`);
  }
  const datePattern = /("dateModified": ")\d{4}-\d{2}-\d{2}(")/;
  if (!datePattern.test(html)) throw new Error('analysis/index.html has no JSON-LD dateModified to update');
  html = html.replace(datePattern, `$1${readOn}$2`);
  return html;
}

function ageInDays(readOn, today) {
  return Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${readOn}T00:00:00Z`)) / 86400000);
}

/**
 * Fetch, validate, render and optionally write the analysis page.
 * No file is written unless every source succeeded and the rendered bytes differ.
 */
export async function refreshAnalysis({
  fetchImpl = fetch,
  today = new Date().toISOString().slice(0, 10),
  pagePath = PAGE,
  write = true,
  writer = writeFile,
} = {}) {
  isoDay(today, 'today', 'clock');
  const current = await readFile(pagePath, 'utf8');
  const oldReadOn = pageReadOn(current);
  const data = await fetchAnalysisSources(fetchImpl);
  const dataHtml = renderAnalysisHtml(current, data, oldReadOn);
  const dataChanged = dataHtml !== current;
  const ageDays = ageInDays(oldReadOn, today);
  if (ageDays < 0) throw new Error(`analysis/index.html read date ${oldReadOn} is in the future`);
  const dateDue = ageDays >= READ_REFRESH_DAYS;
  const nextReadOn = dataChanged || dateDue ? today : oldReadOn;
  const nextHtml = dataChanged || dateDue ? renderAnalysisHtml(current, data, nextReadOn) : current;
  const changed = nextHtml !== current;
  if (changed && write) await writer(pagePath, nextHtml);
  return {
    changed,
    dataChanged,
    dateUpdated: nextReadOn !== oldReadOn,
    oldReadOn,
    readOn: nextReadOn,
    readDate: readableDate(nextReadOn),
    ageDays,
    html: nextHtml,
  };
}

const main = async () => {
  const check = process.argv.includes('--check');
  try {
    const result = await refreshAnalysis({ write: !check });
    if (!result.changed) {
      console.log(`✓ analysis page is current (read ${result.oldReadOn}) — nothing written`);
      return 0;
    }
    if (check) {
      const reasons = [];
      if (result.dataChanged) reasons.push('figures changed at the source');
      if (result.dateUpdated) reasons.push(`read date is ${result.ageDays} days old`);
      console.error(`✗ analysis/index.html is stale — ${reasons.join('; ')}; run node tools/refresh-analysis.mjs`);
      return 1;
    }
    const reasons = [];
    if (result.dataChanged) reasons.push('figures');
    if (result.dateUpdated) reasons.push(`read date ${result.oldReadOn} → ${result.readOn}`);
    console.log(`✓ analysis page refreshed from live sources (${reasons.join('; ')})`);
    return 0;
  } catch (error) {
    console.error(`✗ analysis page left alone: ${error.message}`);
    return 1;
  }
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exitCode = await main();
}
