#!/usr/bin/env node
/**
 * Does script.js still work on a real browser?
 *
 * Every other check in this repo reads files. None of them would notice the
 * page shipping with a script that throws on line 3: the HTML is valid, the CSS
 * is whole, the tests pass, and the live site is a blank dashboard. This one
 * opens the page in Chrome and drives it the way a visitor does - scrolls to
 * the dashboard, opens the menu, waits for the reads to land - then prints what
 * it saw and exits non-zero if anything did not happen.
 *
 * It talks to Chrome over the DevTools protocol with a WebSocket written here
 * in about eighty lines, because the repository has no dependencies and CI pins
 * Node 20 (which has no global WebSocket). Chrome is found through CHROME_BIN,
 * then the usual paths; GitHub's ubuntu runners ship Google Chrome.
 *
 * Run it against the live site (its default), or a local one:
 *
 *   node tools/check-browser.mjs
 *   node tools/check-browser.mjs --url http://127.0.0.1:8788/
 *
 * It waits for each value (polls until the page answers, up to a timeout); it
 * never sleeps a fixed number of seconds and hopes. That matters because the
 * dashboard and the calendar fill from two reads that start after `load`.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

const LIVE = 'https://parth-portfolio-wb.pages.dev/';
const argUrl = process.argv.indexOf('--url');
const URL_UNDER_TEST = argUrl > -1 ? process.argv[argUrl + 1] : LIVE;
const argWidth = process.argv.indexOf('--width');
const WIDTH = argWidth > -1 ? Number(process.argv[argWidth + 1]) : 390;
if (!Number.isFinite(WIDTH) || WIDTH < 320) throw new Error(`bad --width: ${process.argv[argWidth + 1]}`);
const WAIT_MS = 25000;

/* Pages whose skip link targets #main. The home page targets #hero and is
   checked above. */
const SKIP_PAGES = [
  'analysis/',
  'privacy',
  'projects/cents-expense-tracker/',
  'projects/content-tracking-dashboard/',
  'projects/csnl-module-picker/',
  'projects/excel-python-eda/',
  'projects/game-hours/',
  'projects/herbarium-expense-tracker/',
  'projects/interactive-tableau-dashboards/',
  'projects/irish-visa-decision-tracker/',
  'projects/pink-eye-cnn/',
  'projects/rbi-weekly-dashboard/',
  'projects/terralens-earth/',
];

/* ── Chrome ─────────────────────────────────────────────────────────────── */

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  for (const c of candidates) if (existsSync(c)) return c;
  throw new Error(
    'no Chrome found: set CHROME_BIN to a Chrome or Chromium binary (CI runners have /usr/bin/google-chrome)',
  );
}

/* ── A WebSocket client, just enough of RFC 6455 for the DevTools protocol ── */

function connectWs(url) {
  const { hostname, port, pathname, search } = new URL(url);
  const key = randomBytes(16).toString('base64');
  const socket = net.connect(Number(port), hostname);
  socket.setNoDelay(true);

  let buffer = Buffer.alloc(0);
  let handshakeDone = false;
  const handlers = { message: () => {}, close: () => {} };

  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    if (!handshakeDone) {
      const end = buffer.indexOf('\r\n\r\n');
      if (end === -1) return;
      const head = buffer.subarray(0, end).toString('latin1');
      if (!/^HTTP\/1\.1 101/.test(head)) throw new Error(`WebSocket handshake failed: ${head.split('\r\n')[0]}`);
      buffer = buffer.subarray(end + 4);
      handshakeDone = true;
    }
    for (;;) {
      if (buffer.length < 2) return;
      const opcode = buffer[0] & 0x0f;
      const masked = (buffer[1] & 0x80) !== 0;
      let len = buffer[1] & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (buffer.length < 4) return;
        len = buffer.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (buffer.length < 10) return;
        len = Number(buffer.readBigUInt64BE(2));
        offset = 10;
      }
      const maskLen = masked ? 4 : 0;
      if (buffer.length < offset + maskLen + len) return;
      const mask = masked ? buffer.subarray(offset, offset + 4) : null;
      const payload = Buffer.from(buffer.subarray(offset + maskLen, offset + maskLen + len));
      if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      buffer = buffer.subarray(offset + maskLen + len);
      if (opcode === 0x1) handlers.message(payload.toString('utf8'));
      else if (opcode === 0x8) { handlers.close(); socket.end(); return; }
      else if (opcode === 0x9) sendFrame(0xa, payload);
    }
  });

  function sendFrame(opcode, payload) {
    const data = Buffer.from(payload);
    const mask = randomBytes(4);
    const len = data.length;
    let header;
    if (len < 126) header = Buffer.from([0x80 | opcode, 0x80 | len]);
    else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode; header[1] = 0x80 | 126; header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode; header[1] = 0x80 | 127; header.writeBigUInt64BE(BigInt(len), 2);
    }
    const masked = Buffer.from(data);
    for (let i = 0; i < masked.length; i++) masked[i] ^= mask[i & 3];
    socket.write(Buffer.concat([header, mask, masked]));
  }

  const ready = new Promise((resolve, reject) => {
    socket.on('connect', () => {
      socket.write(
        `GET ${pathname}${search} HTTP/1.1\r\n` +
        `Host: ${hostname}:${port}\r\n` +
        'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
        `Sec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
        'latin1',
      );
      const wait = setInterval(() => {
        if (handshakeDone) { clearInterval(wait); resolve(); }
      }, 10);
      setTimeout(() => { clearInterval(wait); reject(new Error('WebSocket handshake timed out')); }, 10000);
    });
    socket.on('error', reject);
    socket.on('close', () => handlers.close());
  });

  return {
    ready,
    on: (event, fn) => { handlers[event] = fn; },
    send: (text) => sendFrame(0x1, text),
    close: () => socket.end(),
  };
}

/* ── DevTools session ───────────────────────────────────────────────────── */

function devtoolsSession(ws) {
  let nextId = 0;
  const pending = new Map();
  const events = { exceptions: [], consoleErrors: [] };
  ws.on('message', (text) => {
    const msg = JSON.parse(text);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
      else resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      events.exceptions.push(d.exception?.description?.split('\n')[0] || d.text);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      events.consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  return { send, events };
}

async function launch() {
  const chrome = findChrome();
  const profile = mkdtempSync(path.join(tmpdir(), 'ps-browser-'));
  const proc = spawn(
    chrome,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--hide-scrollbars',
      '--no-first-run',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  const portFile = path.join(profile, 'DevToolsActivePort');
  let port = null;
  for (let i = 0; i < 200 && !port; i++) {
    await new Promise((r) => setTimeout(r, 50));
    if (existsSync(portFile)) {
      const [line] = readFileSync(portFile, 'utf8').split('\n');
      if (line.trim()) port = Number(line.trim());
    }
  }
  if (!port) throw new Error('Chrome started but never wrote DevToolsActivePort');

  let target = null;
  for (let i = 0; i < 100 && !target; i++) {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    target = list.find((t) => t.type === 'page');
    if (!target) await new Promise((r) => setTimeout(r, 100));
  }
  if (!target) throw new Error('Chrome has no page target');

  const ws = connectWs(target.webSocketDebuggerUrl);
  await ws.ready;
  const session = devtoolsSession(ws);
  /* Chrome keeps writing its profile for a moment after the kill, so a plain
     recursive delete can throw ENOTEMPTY - and a cleanup error must never turn
     a passing check red. Retry, then give up quietly. */
  const stop = () => {
    try { ws.close(); } catch { /* already gone */ }
    try { proc.kill('SIGKILL'); } catch { /* already gone */ }
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a temp file is not a failure */ }
  };
  return { ...session, stop };
}

/* ── Checks ─────────────────────────────────────────────────────────────── */

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? ` - ${detail}` : ''}`);
}

async function main() {
  const page = await launch();
  const { send, events, stop } = page;
  const evaluate = async (expression) => {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    return res.result?.value;
  };
  const waitFor = async (expression, label) => {
    const started = Date.now();
    while (Date.now() - started < WAIT_MS) {
      try { if (await evaluate(expression)) return Date.now() - started; } catch { /* page still moving */ }
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error(`timed out after ${WAIT_MS} ms waiting for ${label}`);
  };
  /* Real key presses through the DevTools input pipeline, so Tab, Enter and
     Escape move focus the way a keyboard does. */
  const press = async (key, code, keyCode, modifiers = 0) => {
    const base = { key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, modifiers };
    /* Enter activates a button or link on the character event, as a keyboard sends it. */
    await send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(key === 'Enter' ? { text: '\r' } : {}) });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  };
  const tab = (shift = false) => press('Tab', 'Tab', 9, shift ? 8 : 0);
  const focusInfo = () => evaluate(`(() => {
    const a = document.activeElement;
    const p = document.querySelector('.si-panel'), t = document.querySelector('.si-trigger');
    return {
      tag: a ? a.tagName : '', id: a ? a.id : '', cls: a ? a.className : '',
      label: a ? (a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 40) : '',
      inPanel: !!(p && a && p.contains(a)), inHero: !!(a && a.closest && a.closest('#hero')),
      inMain: !!(a && a.closest && a.closest('#main')),
      outline: a ? getComputedStyle(a).outlineStyle : '',
      panelRole: p ? p.getAttribute('role') : null, panelModal: p ? p.getAttribute('aria-modal') : null,
      panelHidden: p ? p.hidden : null, expanded: t ? t.getAttribute('aria-expanded') : null,
      hash: location.hash,
    };
  })()`);

  try {
    await send('Runtime.enable');
    await send('Page.enable');
    /* A phone first: the menu only exists below the breakpoint, and the reads
       are slowest there. */
    await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: WIDTH < 600 ? 823 : 900, deviceScaleFactor: WIDTH < 600 ? 2 : 1, mobile: WIDTH < 600 });
    await send('Page.navigate', { url: URL_UNDER_TEST });
    console.log(`\nchecking ${URL_UNDER_TEST} at ${WIDTH} px\n`);

    /* 1. The opening curtain clears (it removes itself; a stuck page keeps it). */
    const splashMs = await waitFor(
      "document.getElementById('splash') === null && !document.body.classList.contains('is-splashing')",
      'the splash to clear',
    );
    record('splash clears', true, `${splashMs} ms`);

    /* 1a. The skip link moves real focus to its target, and Tab continues
       from there rather than from the top of the page. */
    await tab();
    const skipFocused = await focusInfo();
    await press('Enter', 'Enter', 13);
    await waitFor("document.activeElement && document.activeElement.id === 'hero'", 'the skip link to focus #hero');
    const skipped = await focusInfo();
    record(
      'skip link moves focus to #hero',
      skipFocused.cls === 'skip-link' && skipped.tag === 'SECTION' && skipped.id === 'hero' && skipped.hash === '#hero',
      `${skipFocused.cls} -> ${skipped.tag}#${skipped.id} hash=${skipped.hash}`,
    );
    await tab();
    const afterSkipTab = await focusInfo();
    record(
      'Tab after the skip link stays in #hero',
      afterSkipTab.inHero && afterSkipTab.tag === 'A',
      `${afterSkipTab.tag}.${afterSkipTab.cls} "${afterSkipTab.label}"`,
    );

    /* 1b. The Portfolio sections overlay is a modal dialog: focus opens on the
       current row, Tab and Shift+Tab cycle inside it, Escape closes it and
       returns focus to the pill that opened it. */
    await waitFor(
      "(() => { const r = document.querySelector('.si'); return r && r.getAttribute('data-si-idle') === 'false'; })()",
      'the sections pill to become active',
    );
    await evaluate("document.activeElement && document.activeElement.blur && document.activeElement.blur(); document.querySelector('.si-trigger').focus();");
    await press('Enter', 'Enter', 13);
    await waitFor("document.activeElement && document.activeElement.classList.contains('si-item')", 'the overlay to take focus');
    const opened = await focusInfo();
    record(
      'overlay is a modal dialog with focus on a row',
      opened.panelRole === 'dialog' && opened.panelModal === 'true' && opened.panelHidden === false
        && opened.expanded === 'true' && opened.inPanel,
      `role=${opened.panelRole} aria-modal=${opened.panelModal} focus="${opened.label}"`,
    );
    const pill = await evaluate(`(() => {
      const pill = document.querySelector('.si-panel .si-pill');
      const row = document.querySelector('.si-panel .si-item[aria-checked="true"]');
      if (!pill || !row) return { ok: false, why: 'no pill or current row' };
      const p = pill.getBoundingClientRect(), r = row.getBoundingClientRect();
      return { ok: p.height > 20 && Math.abs(p.top - r.top) < 2 && Math.abs(p.height - r.height) < 2, hidden: pill.getAttribute('aria-hidden'), height: Math.round(p.height), offset: Math.round(p.top - r.top) };
    })()`);
    record(
      'overlay marks the current row with a sliding pill',
      pill.ok === true && pill.hidden === 'true',
      pill.ok ? `pill ${pill.height}px tall, ${pill.offset}px off the current row, aria-hidden=${pill.hidden}` : (pill.why || 'pill not placed'),
    );
    const rowCount = await evaluate("document.querySelectorAll('.si-panel .si-item').length");
    const tabs = [];
    let contained = true;
    for (let i = 0; i < rowCount; i++) {
      await tab();
      const s = await focusInfo();
      tabs.push(s.label);
      if (!s.inPanel || s.panelHidden !== false || s.expanded !== 'true') contained = false;
    }
    const wrapped = tabs[rowCount - 1] === opened.label;
    record(
      'Tab stays inside the open overlay',
      contained && wrapped && rowCount > 1,
      `${rowCount} rows, focus wrapped to "${tabs[rowCount - 1]}"`,
    );
    await evaluate("document.querySelector('.si-panel .si-item').focus()");
    await tab(true);
    const back = await focusInfo();
    const lastLabel = await evaluate("(() => { const r = document.querySelectorAll('.si-panel .si-item'); return r.length ? r[r.length - 1].textContent.trim().slice(0, 40) : ''; })()");
    record(
      'Shift+Tab stays inside the open overlay',
      back.inPanel && back.panelHidden === false && back.label === lastLabel,
      `focus="${back.label}"`,
    );
    await press('Escape', 'Escape', 27);
    await waitFor("document.querySelector('.si-panel').hidden === true", 'the overlay to close on Escape');
    const escaped = await focusInfo();
    record(
      'Escape closes the overlay and returns focus to the opener',
      escaped.panelHidden === true && escaped.expanded === 'false' && escaped.cls === 'si-trigger' && escaped.label === 'Portfolio sections',
      `focus=${escaped.tag}.${escaped.cls} "${escaped.label}" expanded=${escaped.expanded}`,
    );

    /* 2. The menu opens and closes on the toggle the header carries. */
    const menu = await evaluate(`(() => {
      const t = document.getElementById('menuToggle'), n = document.getElementById('mobileNav');
      if (!t || !n) return { error: 'no #menuToggle or #mobileNav' };
      t.click();
      const open = n.classList.contains('open') && t.getAttribute('aria-expanded') === 'true';
      t.click();
      const closed = !n.classList.contains('open') && t.getAttribute('aria-expanded') === 'false';
      return { open, closed };
    })()`);
    record('menu opens and closes', menu.open === true && menu.closed === true, menu.error || `open=${menu.open} closed=${menu.closed}`);

    /* 3-6. The dashboard: it builds when the section comes into view, and it
       builds from the store read, so this is where waiting matters. */
    await evaluate("document.getElementById('dashboard').scrollIntoView({ block: 'start' })");
    const kpiMs = await waitFor(
      `(() => {
        const vals = [...document.querySelectorAll('#dashboard .dash-metrics .dash-card')].map(e => e.innerText.trim());
        return vals.length > 0 && vals.every(v => /\\d/.test(v) && !/[\\u2026]/.test(v));
      })()`,
      'the dashboard KPIs to fill',
    );
    const kpis = await evaluate("[...document.querySelectorAll('#dashboard .dash-metrics .dash-card')].map(e => e.innerText.trim().replace(/\\s+/g, ' ')).join(' | ')");
    record('dashboard KPIs fill', true, `${kpiMs} ms: ${kpis}`);

    const picker = await evaluate(`(() => {
      const s = document.querySelector('#dashFilters select');
      if (!s) return { ok: false, why: 'no picker in #dashFilters' };
      const options = [...s.options].map(o => o.value);
      return { ok: options.length > 1 && options.includes('all'), options };
    })()`);
    record('period picker is built', picker.ok, picker.ok ? picker.options.join(',') : picker.why);

    // The bars grow on the second animation frame after they are built, so
    // wait for that frame instead of reading the transform on the same tick.
    await waitFor(
      "(() => { const b = [...document.querySelectorAll('#dashboard .dash-bar')]; return b.length > 0 && b.every(e => (e.style.transform || '').includes('scaleY')); })()",
      'the dashboard bar chart to grow',
    );
    const bars = await evaluate(`(() => {
      const b = [...document.querySelectorAll('#dashboard .dash-bar')];
      const grown = b.filter(e => (e.style.transform || '').includes('scaleY')).length;
      return { count: b.length, grown };
    })()`);
    record('bar chart draws', bars.count > 0 && bars.grown === bars.count, `${bars.count} bars, ${bars.grown} with a height`);

    const line = await evaluate(`(() => {
      const p = document.querySelector('#lineChart svg path');
      const d = p ? p.getAttribute('d') || '' : '';
      return { paths: document.querySelectorAll('#lineChart svg path').length, points: (d.match(/[ML]/g) || []).length };
    })()`);
    record('line chart draws', line.paths > 0 && line.points > 2, `${line.paths} paths, ${line.points} points`);

    /* 7. The contribution calendar, with the month labels it draws itself. */
    await evaluate("document.getElementById('connect').scrollIntoView({ block: 'start' })");
    const calMs = await waitFor(
      "(() => { const g = document.getElementById('ghGraph'); return g && g.querySelectorAll('.ga-cell').length > 200; })()",
      'the contribution calendar to draw',
    );
    const calendar = await evaluate(`(() => {
      const g = document.getElementById('ghGraph');
      return {
        cells: g.querySelectorAll('.ga-cell').length,
        shaded: g.querySelectorAll('.ga-cell.is-on').length,
        months: [...g.querySelectorAll('.ga-month')].map(m => m.textContent.trim()).filter(Boolean).length,
      };
    })()`);
    record(
      'contribution calendar draws',
      calendar.cells > 200 && calendar.months >= 6 && calendar.shaded > 0,
      `${calMs} ms: ${calendar.cells} cells (${calendar.shaded} shaded), ${calendar.months} month labels`,
    );

    /* 7a. The one day-on-day traffic chart reads the site's own traffic file,
       draws each day against the day before, shows the change against that
       day and keeps every value in a table. No request may go to the
       Cloudflare API from the browser. */
    await evaluate("document.getElementById('traffic').scrollIntoView({ block: 'start' })");
    const trafficMs = await waitFor(
      "(() => { const c = document.querySelectorAll('[data-traffic-chart]'); return c.length === 1 && [...c].every(f => f.dataset.trafficReady === '1'); })()",
      'the day-on-day traffic chart to draw',
    );
    const traffic = await evaluate(`(async () => {
      const cards = [...document.querySelectorAll('[data-traffic-chart]')];
      const json = await fetch('/data/traffic.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null);
      const external = performance.getEntriesByType('resource').map(e => e.name).filter(n => /api\\.cloudflare\\.com/.test(n));
      return {
        cards: cards.length,
        bars: cards.map(f => f.querySelectorAll('.tr-bar').length),
        rows: cards.map(f => f.querySelectorAll('.tr-table tbody tr').length),
        deltas: cards.map(f => f.querySelectorAll('.tr-table .tr-delta').length),
        headers: cards.map(f => [...f.querySelectorAll('.tr-table thead th')].map(th => th.textContent).join('|')),
        reads: cards.map(f => (f.querySelector('[data-traffic-read]') || {}).textContent || ''),
        headline: (cards[0].querySelector('[data-traffic-headline]') || {}).textContent || '',
        allDays: json ? json.allSites.days.length : 0,
        allPv: json ? json.allSites.totals.pageViews.toLocaleString('en-US') : '',
        external,
      };
    })()`);
    record(
      'traffic chart draws from the static JSON',
      traffic.cards === 1 && traffic.bars.every((n) => n >= traffic.allDays * 2) && traffic.rows.every((n) => n === traffic.allDays)
        && traffic.deltas.every((n) => n === traffic.allDays * 2) && traffic.headers.every((h) => !/click/i.test(h))
        && traffic.headline.includes(traffic.allPv) && /page views/.test(traffic.reads[0]) && /visits/.test(traffic.reads[0])
        && /vs [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}|no change|no data/.test(traffic.reads[0])
        && traffic.external.length === 0,
      `${trafficMs} ms: bars ${traffic.bars.join('/')}, tables ${traffic.rows.join('/')} rows, change cells ${traffic.deltas.join('/')}, headline \"${traffic.headline.trim()}\", Cloudflare API calls=${traffic.external.length}`,
    );

    /* 7a-bis. The one week-on-week traffic chart draws the all-sites figure
       from its own static file, with one bar set per weekday. */
    const weeklyMs = await waitFor(
      "(() => { const c = document.querySelectorAll('[data-weekly-chart]'); return c.length === 1 && [...c].every(f => f.dataset.weeklyReady === '1'); })()",
      'the week-on-week traffic chart to draw',
    );
    const weekly = await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-weekly-chart]')];
      return {
        cards: cards.length,
        bars: cards.map(f => f.querySelectorAll('.tr-bar').length),
        rows: cards.map(f => f.querySelectorAll('.tr-table tbody tr').length),
        title: (cards[0].querySelector('.traffic-title') || {}).textContent || '',
        range: (cards[0].querySelector('[data-weekly-range]') || {}).textContent || '',
        read: (cards[0].querySelector('[data-weekly-read]') || {}).textContent || '',
      };
    })()`);
    record(
      'week-on-week chart draws from the static JSON',
      weekly.cards === 1 && weekly.bars.every((n) => n >= 7) && weekly.rows.every((n) => n === 7)
        && /All sites, this week vs last week/.test(weekly.title) && /Last week .* This week /.test(weekly.range)
        && /page views/.test(weekly.read) && /visits/.test(weekly.read),
      `${weeklyMs} ms: bars ${weekly.bars.join('/')}, tables ${weekly.rows.join('/')} rows, title \"${weekly.title.trim()}\", range \"${weekly.range.trim()}\"`,
    );

    /* 7b. The traffic table sorts by any heading from the keyboard: a real
       button in the heading, aria-sort on the heading, ascending then
       descending then the original order on the third click. */
    const sort = await evaluate(`(() => {
      const table = document.querySelector('[data-traffic-chart] .tr-table');
      if (!table) return { ok: false, why: 'no traffic table' };
      const before = [...table.querySelectorAll('tbody tr')].map(r => r.cells[0].textContent.trim());
      const col = [...table.querySelectorAll('thead button.dt-sort')].find(b => /page views/i.test(b.textContent));
      if (!col) return { ok: false, why: 'no sort button on the Page views heading' };
      const th = col.closest('th');
      const values = () => [...table.querySelectorAll('tbody tr')].map(r => Number(r.cells[1].firstChild.textContent.replace(/,/g, '')));
      const sortedAsc = (a) => a.every((v, i) => i === 0 || a[i - 1] <= v);
      const sortedDesc = (a) => a.every((v, i) => i === 0 || a[i - 1] >= v);
      col.click();
      const asc = { state: th.getAttribute('aria-sort'), values: values() };
      col.click();
      const desc = { state: th.getAttribute('aria-sort'), values: values() };
      col.click();
      const after = [...table.querySelectorAll('tbody tr')].map(r => r.cells[0].textContent.trim());
      return {
        ok: asc.state === 'ascending' && desc.state === 'descending' && th.getAttribute('aria-sort') === 'none'
          && sortedAsc(asc.values) && sortedDesc(desc.values) && after.join('|') === before.join('|'),
        asc: asc.state, desc: desc.state, restored: th.getAttribute('aria-sort') === 'none' && after.join('|') === before.join('|'),
        values: asc.values.join(','),
      };
    })()`);
    record(
      'traffic table sorts by click and restores the original order',
      sort.ok === true,
      sort.ok ? `aria-sort ${sort.asc} -> ${sort.desc} -> none, ascending page views ${sort.values}` : (sort.why || JSON.stringify(sort)),
    );

    /* 8. Each inner page whose skip link targets #main: Tab once from the top,
       Enter, and real focus must land on <main> itself (not body) with no ring
       on the container; the next Tab continues inside the page content. */
    for (const pagePath of SKIP_PAGES) {
      const pageUrl = new URL(pagePath, URL_UNDER_TEST).href;
      await send('Page.navigate', { url: pageUrl });
      await waitFor("document.readyState === 'complete' && document.activeElement === document.body", `${pagePath} to load`);
      await tab();
      const beforeSkip = await focusInfo();
      await press('Enter', 'Enter', 13);
      await waitFor("document.activeElement && document.activeElement.id === 'main'", `the skip link on ${pagePath} to focus #main`);
      const onMain = await focusInfo();
      await tab();
      const afterMainTab = await focusInfo();
      record(
        `skip link on /${pagePath} moves focus into main`,
        beforeSkip.cls === 'skip-link' && onMain.tag === 'MAIN' && onMain.id === 'main' && onMain.hash === '#main'
          && onMain.outline === 'none' && afterMainTab.inMain && afterMainTab.tag === 'A',
        `${beforeSkip.cls} -> ${onMain.tag}#${onMain.id} hash=${onMain.hash} outline=${onMain.outline} next=${afterMainTab.tag}.${afterMainTab.cls}`,
      );
    }

    /* An uncaught error anywhere on the page fails this check: that is the
       difference between "the page looks right" and "the page works". */
    record('no uncaught errors', events.exceptions.length === 0, events.exceptions.slice(0, 3).join(' / ') || 'none');
    if (events.consoleErrors.length) {
      console.log(`  note  ${events.consoleErrors.length} console error(s): ${events.consoleErrors.slice(0, 3).join(' / ')}`);
    }
  } finally {
    stop();
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length} browser checks on ${URL_UNDER_TEST}: ${results.length - failed.length} passed, ${failed.length} failed\n`);
  if (failed.length) process.exit(1);
}

main().catch((err) => {
  console.error(`\nbrowser check could not finish: ${err.message}\n`);
  process.exit(1);
});
