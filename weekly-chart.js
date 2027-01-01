/* Week-on-week traffic chart - this week against last week, weekday by weekday
 * (Monday to Sunday UTC), in page views and visits, from the site's own
 * build-time data/traffic-weekly.json.
 *
 *   <figure class="traffic-card" data-weekly-chart="allSites"> ... </figure>
 *
 * `data/traffic-weekly.json` is written by tools/refresh-traffic.mjs from
 * Cloudflare Web Analytics in the same twice-a-day job as data/traffic.json.
 * The page reads only that same-origin file: no API call and no key reach the
 * browser.
 *
 * Four bars per weekday: last week's page views and visits (lighter) then
 * this week's page views and visits (solid). The current week is part-day
 * until Sunday; weekdays after the latest data are marked "not yet" instead
 * of drawn as a real zero. A day part with no Cloudflare row (`lastHasData` or
 * `thisHasData` false) is shown as "no data" in the read-out and the table,
 * never as a zero bar. Hover, tap and the arrow keys move one cursor and print
 * the same sentence in [data-weekly-read], with the change against last week.
 * The table of every weekday is a real <table> inside the figure's <details>.
 * Cloudflare's page-load data has no click count, so none is shown.
 *
 * A failed read says so in the card and shows no numbers: a missing file is
 * never turned into a zero. Each read tries a few times with a short backoff
 * and a timeout on every attempt, so a slow or failed first response gets
 * another chance before the card gives up. When every attempt fails the card
 * shows "Traffic unavailable" with a "Try again" button that reads this
 * chart again.
 *
 * Loaded by script.js after the window load event, and only on a page that
 * has a [data-weekly-chart] figure, so it is not in the first paint's path.
 *
 * The pure helpers (spanText, rangeText, totalsOf, change, sentence,
 * notesFor, freshnessText, niceScale, validSeries, validData, fetchJson) are
 * exported under Node for tests; the browser runs init().
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  if (typeof document !== 'undefined') api.init();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const SOURCE = '/data/traffic-weekly.json';
  /* One attempt gives up after this long; a failed or timed-out attempt is
     tried again after each delay in RETRY_DELAYS_MS, then the card fails. */
  const REQUEST_TIMEOUT_MS = 4000;
  const RETRY_DELAYS_MS = [300, 800];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  const num = (n) => Number(n).toLocaleString('en-US');
  const iso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  const dateOf = (s) => new Date(`${s}T00:00:00Z`);
  const dayNum = (s) => dateOf(s).getUTCDate();
  const shortDay = (s) => `${dayNum(s)} ${MONTHS[dateOf(s).getUTCMonth()]}`;
  const longDay = (s) => `${dayNum(s)} ${MONTHS_FULL[dateOf(s).getUTCMonth()]} ${dateOf(s).getUTCFullYear()}`;

  const svgEl = (name, attrs, text) => {
    const node = document.createElementNS(NS, name);
    if (attrs) Object.keys(attrs).forEach((key) => node.setAttribute(key, attrs[key]));
    if (text != null) node.textContent = text;
    return node;
  };
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  const isAmount = (value) => typeof value === 'number' && isFinite(value) && value >= 0;
  const validPoint = (point) => point && isAmount(point.pageViews) && isAmount(point.visits);

  function validWeekday(day) {
    return day && typeof day.weekday === 'string' && iso(day.lastDate) && iso(day.thisDate)
      && typeof day.pending === 'boolean' && typeof day.lastHasData === 'boolean' && typeof day.thisHasData === 'boolean'
      && validPoint(day.last) && validPoint(day.this);
  }

  function validSeries(series) {
    return !!(series && typeof series.name === 'string'
      && Array.isArray(series.weekdays) && series.weekdays.length === 7
      && series.weekdays.every(validWeekday)
      && validPoint(series.thisWeek) && validPoint(series.lastWeek));
  }

  function validData(data) {
    return !!(data && iso(data.updatedOn) && iso(data.from) && iso(data.to) && data.timeZone === 'UTC'
      && data.thisWeek && data.lastWeek && iso(data.thisWeek.start) && iso(data.thisWeek.end)
      && iso(data.lastWeek.start) && typeof data.thisWeek.partial === 'boolean'
      && typeof data.thisWeek.daysElapsed === 'number'
      && validSeries(data.allSites));
  }

  /* "14–20 December 2026", or across a month or year boundary. */
  function spanText(week) {
    const a = dateOf(week.start);
    const b = dateOf(week.end);
    if (a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear()) {
      return `${a.getUTCDate()}\u2013${b.getUTCDate()} ${MONTHS_FULL[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
    }
    if (a.getUTCFullYear() === b.getUTCFullYear()) {
      return `${a.getUTCDate()} ${MONTHS_FULL[a.getUTCMonth()]} \u2013 ${b.getUTCDate()} ${MONTHS_FULL[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
    }
    return `${a.getUTCDate()} ${MONTHS_FULL[a.getUTCMonth()]} ${a.getUTCFullYear()} \u2013 ${b.getUTCDate()} ${MONTHS_FULL[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
  }

  function rangeText(data) {
    const partial = data.thisWeek.partial ? ' (part-day)' : '';
    return `Last week ${spanText(data.lastWeek)} \u00b7 This week ${spanText(data.thisWeek)}${partial}`;
  }

  const signed = (value) => (value > 0 ? `+${num(value)}` : `\u2212${num(Math.abs(value))}`);

  /* The change against last week's same weekday, or null when last week has
     no data for that weekday to compare with. */
  function change(current, previous, label) {
    if (previous == null) return null;
    const diff = current - previous;
    return diff === 0 ? `no change in ${label}` : `${signed(diff)} ${label} vs last week`;
  }

  function sentence(day, data) {
    const lastText = day.lastHasData
      ? `${num(day.last.pageViews)} page views and ${num(day.last.visits)} visits`
      : 'no data from Cloudflare';
    const lastLabel = `Last ${day.weekday} ${shortDay(day.lastDate)}: ${lastText}.`;
    if (day.pending) {
      return `${day.weekday} ${shortDay(day.thisDate)}: not yet \u2014 the data runs to ${longDay(data.updatedOn)} UTC. ${lastLabel}`;
    }
    if (!day.thisHasData) {
      return `${day.weekday} ${shortDay(day.thisDate)}: no data from Cloudflare. ${lastLabel}`;
    }
    const own = `${num(day.this.pageViews)} page views and ${num(day.this.visits)} visits`;
    if (!day.lastHasData) {
      return `${day.weekday} ${shortDay(day.thisDate)}: ${own}. No last-week data for this weekday to compare with. ${lastLabel}`;
    }
    const pv = change(day.this.pageViews, day.last.pageViews, 'page views');
    const visits = change(day.this.visits, day.last.visits, 'visits');
    return `${day.weekday} ${shortDay(day.thisDate)}: ${own} (${pv}; ${visits}). ${lastLabel}`;
  }

  /* Weekdays in either week with no Cloudflare row, by date. */
  function missingDays(series) {
    const out = [];
    series.weekdays.forEach((day) => {
      if (!day.lastHasData) out.push(`${shortDay(day.lastDate)} (last week)`);
      if (!day.pending && !day.thisHasData) out.push(`${shortDay(day.thisDate)} (this week)`);
    });
    return out;
  }

  function notesFor(key, data, series) {
    const notes = [];
    if (data.thisWeek.partial) {
      notes.push(`The current week is part-day: it covers ${data.thisWeek.daysElapsed} of 7 days, Monday ${shortDay(data.thisWeek.start)} to ${longDay(data.updatedOn)} UTC. Days after ${longDay(data.updatedOn)} are marked not yet, not zero.`);
    } else {
      notes.push(`The current week is complete: Monday ${shortDay(data.thisWeek.start)} to Sunday ${longDay(data.thisWeek.end)} UTC.`);
    }
    const missing = missingDays(series);
    if (missing.length) {
      notes.push(`Cloudflare returned no rows for ${missing.join(', ')}, so ${missing.length === 1 ? 'that day shows' : 'those days show'} no data, not zero.`);
    }
    notes.push('Page views and visits are separate series and are never added together.');
    if (key === 'allSites') {
      const noSites = (data.sites || []).filter((site) => site && !site.hasData);
      if (noSites.length) {
        const names = noSites.map((site) => site.name).join(', ');
        notes.push(`Cloudflare returned no rows for ${names} in these two weeks, so ${noSites.length === 1 ? 'it has' : 'they have'} no figure in this chart.`);
      }
    } else if (!series.hasData) {
      notes.push('Cloudflare returned no rows for Irish Visa Tracker in these two weeks, so no figures are shown.');
    }
    return notes.join(' ');
  }

  function freshnessText(data) {
    const missing = (data.sites || []).filter((site) => site && !site.hasData).map((site) => site.name);
    let text = ` Last updated ${longDay(data.updatedOn)} (UTC).`;
    text += data.thisWeek.partial
      ? ` This week is part-day: ${data.thisWeek.daysElapsed} of 7 days received so far.`
      : ' This week is complete.';
    if (missing.length) text += ` No data from Cloudflare for: ${missing.join(', ')}.`;
    return text;
  }

  function niceScale(max) {
    if (!(max > 0)) return { max: 1, ticks: [0, 1] };
    const rough = max / 4;
    const magnitude = Math.pow(10, Math.floor(Math.log10(rough)));
    const norm = rough / magnitude;
    const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * magnitude;
    const top = Math.ceil(max / step) * step;
    return { max: top, ticks: [0, top / 2, top] };
  }

  const tickText = (value) => (Number.isInteger(value) ? num(value) : value.toFixed(1));

  /* The totals are already in the file (validSeries checks both), so read
     them instead of summing the weekdays a second way. */
  function totalsOf(series) {
    return { thisWeek: series.thisWeek, lastWeek: series.lastWeek };
  }

  function draw(fig, key, data, enter) {
    const series = data[key];
    const plot = fig.querySelector('[data-weekly-plot]');
    const read = fig.querySelector('[data-weekly-read]');
    if (!plot || !read || !validSeries(series)) return false;

    const width = Math.floor(plot.clientWidth);
    if (width < 240) return false;

    const days = series.weekdays;
    const totals = totalsOf(series);
    const height = width < 460 ? 190 : 210;
    const pad = { top: 24, right: 8, bottom: 30, left: 42 };
    const innerW = width - pad.left - pad.right;
    const innerH = height - pad.top - pad.bottom;
    const values = [];
    days.forEach((day) => {
      if (day.lastHasData) values.push(day.last.pageViews, day.last.visits);
      if (day.thisHasData && !day.pending) values.push(day.this.pageViews, day.this.visits);
    });
    const scale = niceScale(values.length ? Math.max(...values) : 0);
    const y = (value) => pad.top + innerH - (value / scale.max) * innerH;
    const slot = innerW / days.length;
    const midGap = Math.max(3, Math.min(6, slot * 0.08));
    const pairGap = Math.max(1.5, Math.min(3, slot * 0.04));
    const barW = Math.max(3.5, Math.min(11, (slot * 0.9 - midGap - 2 * pairGap) / 4));
    const centre = (i) => pad.left + slot * (i + 0.5);
    const base = y(0);

    const latest = days.filter((day) => !day.pending && day.thisHasData).slice(-1)[0] || days[0];
    const summary = `${series.name}, this week against last week, Monday to Sunday UTC. ` +
      `This week (${spanText(data.thisWeek)}${data.thisWeek.partial ? `, ${data.thisWeek.daysElapsed} of 7 days so far` : ''}): ` +
      `${num(totals.thisWeek.pageViews)} page views and ${num(totals.thisWeek.visits)} visits. ` +
      `Last week (${spanText(data.lastWeek)}): ${num(totals.lastWeek.pageViews)} page views and ${num(totals.lastWeek.visits)} visits. ` +
      `The latest day with data is ${latest.weekday} ${longDay(latest.thisDate)}. The values are in the table below.`;

    const svg = svgEl('svg', {
      class: 'tr-svg',
      viewBox: `0 0 ${width} ${height}`,
      width,
      height,
      role: 'img',
      'aria-label': summary,
    });

    scale.ticks.forEach((value) => {
      const yy = Math.round(y(value)) + 0.5;
      svg.appendChild(svgEl('line', { class: 'tr-grid', x1: pad.left, x2: width - pad.right, y1: yy, y2: yy }));
      svg.appendChild(svgEl('text', { class: 'tr-axis tr-axis-y', x: pad.left - 6, y: yy + 4, 'text-anchor': 'end' }, tickText(value)));
    });

    const bars = [];
    days.forEach((day, i) => {
      const c = centre(i);
      const lastPvX = c - midGap / 2 - pairGap - 2 * barW;
      const lastVisitsX = lastPvX + barW + pairGap;
      const thisPvX = c + midGap / 2;
      const thisVisitsX = thisPvX + barW + pairGap;
      const bar = (x, value, kind, last) => svgEl('rect', {
        class: `tr-bar tr-${kind}${last ? ' tr-last' : ''}`,
        x: x.toFixed(1),
        y: y(value).toFixed(1),
        width: barW.toFixed(1),
        height: Math.max(0, base - y(value)).toFixed(1),
        rx: 2,
      });
      const pair = [];
      if (day.lastHasData) {
        pair.push(bar(lastPvX, day.last.pageViews, 'pv', true));
        pair.push(bar(lastVisitsX, day.last.visits, 'visits', true));
      }
      if (day.thisHasData && !day.pending) {
        pair.push(bar(thisPvX, day.this.pageViews, 'pv', false));
        pair.push(bar(thisVisitsX, day.this.visits, 'visits', false));
      }
      bars.push(pair);
      pair.forEach((node) => svg.appendChild(node));
      svg.appendChild(svgEl('text', { class: 'tr-axis', x: c.toFixed(1), y: height - 10, 'text-anchor': 'middle' }, day.weekday));
    });

    const cross = svgEl('line', { class: 'tr-cross', y1: pad.top, y2: pad.top + innerH, x1: 0, x2: 0 });
    cross.style.display = 'none';
    svg.appendChild(cross);

    const hit = svgEl('rect', {
      class: 'tr-hit',
      x: pad.left,
      y: 0,
      width: innerW,
      height,
      fill: 'transparent',
    });
    svg.appendChild(hit);

    const lastWithData = days.reduce((best, day, i) => (!day.pending && day.thisHasData ? i : best), 0);
    let at = lastWithData;

    function show(index) {
      at = Math.max(0, Math.min(days.length - 1, index));
      const day = days[at];
      const x = centre(at);
      cross.style.display = '';
      cross.setAttribute('x1', x.toFixed(1));
      cross.setAttribute('x2', x.toFixed(1));
      bars.forEach((pair, i) => {
        pair.forEach((node) => node.classList.toggle('is-on', i === at));
      });
      read.textContent = sentence(day, data);
    }

    function rest() {
      cross.style.display = 'none';
      bars.forEach((pair) => pair.forEach((node) => node.classList.remove('is-on')));
      at = lastWithData;
      read.textContent = `Latest \u00b7 ${sentence(days[lastWithData], data)}`;
    }

    const indexAt = (clientX) => {
      const box = svg.getBoundingClientRect();
      const scaleX = width / box.width;
      const x = (clientX - box.left) * scaleX;
      return Math.floor((x - pad.left) / slot);
    };

    hit.addEventListener('pointermove', (event) => show(indexAt(event.clientX)));
    hit.addEventListener('pointerdown', (event) => show(indexAt(event.clientX)));
    hit.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'touch') return;
      if (document.activeElement !== plot) rest();
    });

    plot.addEventListener('keydown', (event) => {
      const keys = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: days.length - 1 };
      if (!(event.key in keys)) {
        if (event.key === 'Escape') {
          rest();
          event.preventDefault();
        }
        return;
      }
      show(keys[event.key]);
      event.preventDefault();
    });
    plot.addEventListener('focus', () => show(at));
    plot.addEventListener('blur', rest);

    plot.classList.remove('skeleton');
    plot.textContent = '';
    plot.appendChild(svg);
    plot.setAttribute('tabindex', '0');
    plot.setAttribute('role', 'group');
    plot.setAttribute('aria-label', `${series.name} traffic, this week against last week by weekday. Use the left and right arrow keys to read each weekday.`);
    fig.classList.toggle('tr-enter', !!enter);
    fig.dataset.weeklyReady = '1';
    rest();
    return true;
  }

  function fillHead(fig, key, data, series) {
    const range = fig.querySelector('[data-weekly-range]');
    const headline = fig.querySelector('[data-weekly-headline]');
    const note = fig.querySelector('[data-weekly-note]');
    if (range) range.textContent = rangeText(data);
    if (headline) {
      headline.classList.remove('skeleton');
      headline.textContent = '';
      headline.appendChild(document.createTextNode('This week '));
      headline.appendChild(el('b', null, num(series.thisWeek.pageViews)));
      headline.appendChild(document.createTextNode(' page views, '));
      headline.appendChild(el('b', null, num(series.thisWeek.visits)));
      headline.appendChild(document.createTextNode(' visits. Last week '));
      headline.appendChild(el('b', null, num(series.lastWeek.pageViews)));
      headline.appendChild(document.createTextNode(' page views, '));
      headline.appendChild(el('b', null, num(series.lastWeek.visits)));
      headline.appendChild(document.createTextNode(data.thisWeek.partial
        ? ` visits (${data.thisWeek.daysElapsed} of 7 days so far).`
        : ' visits.'));
    }
    if (note) note.textContent = notesFor(key, data, series);
  }

  function fillTable(fig, data, series) {
    const details = fig.querySelector('[data-weekly-details]');
    if (!details) return;
    const old = details.querySelector('table');
    if (old) old.remove();
    const table = el('table', 'tr-table');
    table.appendChild(el('caption', null, `${series.name}, weekday by weekday (UTC). Each cell shows last week \u2192 this week, and the change against last week. A day with no Cloudflare row says no data, not zero.`));
    const head = document.createElement('thead');
    const headRow = document.createElement('tr');
    ['Weekday', 'Page views', 'Visits'].forEach((label) => headRow.appendChild(el('th', null, label)));
    head.appendChild(headRow);
    table.appendChild(head);
    const body = document.createElement('tbody');
    series.weekdays.forEach((day) => {
      const row = document.createElement('tr');
      const name = el('th', null, day.weekday);
      name.setAttribute('scope', 'row');
      const a = dateOf(day.lastDate);
      const b = dateOf(day.thisDate);
      name.appendChild(el('span', 'tr-delta', a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear()
        ? `${a.getUTCDate()}\u2013${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]}`
        : `${shortDay(day.lastDate)} \u2192 ${shortDay(day.thisDate)}`));
      row.appendChild(name);
      const cell = (last, here) => {
        const td = el('td');
        const lastText = day.lastHasData ? num(last) : 'no data';
        const thisText = day.pending ? 'not yet' : (day.thisHasData ? num(here) : 'no data');
        td.textContent = `${lastText} \u2192 ${thisText}`;
        let delta = 'no data';
        if (day.pending) delta = 'not yet';
        else if (day.thisHasData && day.lastHasData) {
          const diff = here - last;
          delta = diff === 0 ? 'no change' : signed(diff);
        } else if (day.thisHasData && !day.lastHasData) delta = 'no last-week data';
        td.appendChild(el('span', 'tr-delta', delta));
        return td;
      };
      row.appendChild(cell(day.last.pageViews, day.this.pageViews));
      row.appendChild(cell(day.last.visits, day.this.visits));
      body.appendChild(row);
    });
    table.appendChild(body);
    details.appendChild(table);
    ensureSortableTable();
  }

  /* The sortable-table kit only matters once a traffic table exists, so it is
     not part of the home page's first-load kits. Load it with the chart. */
  function ensureSortableTable() {
    if (typeof document === 'undefined' || !document.body || window.DataTable) return;
    const script = document.createElement('script');
    script.src = '/data-table.min.js';
    if (typeof assetQuery === 'function') script.src += assetQuery();
    script.defer = true;
    document.body.appendChild(script);
  }

  const defaultFetch = (url, options) => {
    if (typeof fetch !== 'function') return Promise.reject(new Error('fetch is not available'));
    return fetch(url, options);
  };
  const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /* Read and parse the JSON file. Each attempt has its own timeout, so a hung
     request is aborted instead of leaving the card on its placeholder. A
     failed or timed-out attempt is retried after a short backoff, at most
     RETRY_DELAYS_MS.length times, and then the last error is thrown. The
     fetch and sleep functions can be passed in for tests. */
  async function fetchJson(url, options) {
    const opts = options || {};
    const fetchImpl = opts.fetchImpl || defaultFetch;
    const sleep = opts.sleep || defaultSleep;
    const timeoutMs = opts.timeoutMs || REQUEST_TIMEOUT_MS;
    const retryDelays = opts.retryDelaysMs || RETRY_DELAYS_MS;
    let lastError = null;
    for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
      try {
        const request = { credentials: 'same-origin', cache: 'no-store' };
        if (controller) request.signal = controller.signal;
        const res = await fetchImpl(url, request);
        if (!res || !res.ok) throw new Error(`${url} answered ${res ? res.status : 'nothing'}`);
        const data = await res.json();
        if (timer) clearTimeout(timer);
        return data;
      } catch (error) {
        if (timer) clearTimeout(timer);
        lastError = error;
        if (attempt < retryDelays.length) await sleep(retryDelays[attempt]);
      }
    }
    throw lastError;
  }

  function fail(key, retry) {
    const charts = Array.from(document.querySelectorAll('[data-weekly-chart]'));
    charts.filter((fig) => fig.getAttribute('data-weekly-chart') === key).forEach((fig) => {
      const plot = fig.querySelector('[data-weekly-plot]');
      const headline = fig.querySelector('[data-weekly-headline]');
      const read = fig.querySelector('[data-weekly-read]');
      const note = fig.querySelector('[data-weekly-note]');
      if (plot) {
        plot.classList.remove('skeleton');
        plot.textContent = '';
        plot.appendChild(el('p', 'traffic-loading', 'Weekly traffic could not be loaded right now.'));
        if (retry) {
          const button = el('button', 'traffic-retry', 'Try again');
          button.type = 'button';
          button.setAttribute('data-traffic-retry', '');
          button.addEventListener('click', retry);
          plot.appendChild(button);
        }
      }
      if (headline) {
        headline.classList.remove('skeleton');
        headline.textContent = 'Traffic unavailable';
      }
      if (read) read.textContent = '';
      if (note) note.textContent = '';
      fig.dataset.weeklyError = '1';
    });
  }

  function watch(fig, key, data) {
    const plot = fig.querySelector('[data-weekly-plot]');
    let entered = false;
    const attempt = () => {
      if (!draw(fig, key, data, !entered)) return false;
      entered = true;
      return true;
    };
    if (!attempt() && window.ResizeObserver && plot) {
      const observer = new ResizeObserver(() => {
        if (attempt()) observer.disconnect();
      });
      observer.observe(plot);
    }
    if (window.ResizeObserver && plot) {
      let width = Math.floor(plot.clientWidth);
      const watcher = new ResizeObserver(() => {
        const next = Math.floor(plot.clientWidth);
        if (!next || Math.abs(next - width) < 12) return;
        width = next;
        if (fig.dataset.weeklyReady === '1') draw(fig, key, data, false);
      });
      watcher.observe(plot);
    }
  }

  function init() {
    const charts = Array.from(document.querySelectorAll('[data-weekly-chart]'));
    if (!charts.length) return;
    let busy = false;

    function load() {
      if (busy) return;
      busy = true;
      const updated = document.querySelector('[data-weekly-updated]');
      if (updated) updated.textContent = '';
      charts.forEach((fig) => {
        delete fig.dataset.weeklyError;
        delete fig.dataset.weeklyReady;
        const plot = fig.querySelector('[data-weekly-plot]');
        const headline = fig.querySelector('[data-weekly-headline]');
        const read = fig.querySelector('[data-weekly-read]');
        const note = fig.querySelector('[data-weekly-note]');
        if (plot) { plot.classList.add('skeleton'); plot.textContent = ''; }
        if (headline) {
          headline.classList.add('skeleton');
          headline.textContent = '';
          headline.appendChild(el('span', 'sr-only', 'Loading traffic'));
        }
        if (read) read.textContent = '';
        if (note) note.textContent = '';
      });
      fetchJson(SOURCE)
        .then((data) => {
          busy = false;
          if (!validData(data)) {
            if (updated) updated.textContent = ' Weekly traffic could not be loaded.';
            charts.forEach((fig) => fail(fig.getAttribute('data-weekly-chart'), load));
            return;
          }
          if (updated) updated.textContent = freshnessText(data);
          for (const fig of charts) {
            const key = fig.getAttribute('data-weekly-chart');
            const series = data[key];
            if (!validSeries(series)) {
              fail(key, load);
              continue;
            }
            fillHead(fig, key, data, series);
            const totals = totalsOf(series);
            if (!series.hasData || (totals.thisWeek.pageViews === 0 && totals.thisWeek.visits === 0
              && totals.lastWeek.pageViews === 0 && totals.lastWeek.visits === 0)) {
              const plot = fig.querySelector('[data-weekly-plot]');
              const read = fig.querySelector('[data-weekly-read]');
              const headline = fig.querySelector('[data-weekly-headline]');
              if (plot) {
                plot.classList.remove('skeleton');
                plot.textContent = '';
                plot.appendChild(el('p', 'traffic-loading', 'Cloudflare returned no page views or visits for this chart in these two weeks.'));
              }
              if (headline) {
                headline.classList.remove('skeleton');
                headline.textContent = 'No page views recorded';
              }
              if (read) read.textContent = '';
              const note = fig.querySelector('[data-weekly-note]');
              if (note) note.textContent = [note.textContent, 'No numbers are shown because Cloudflare returned none.'].filter(Boolean).join(' ');
              fig.dataset.weeklyReady = '1';
              continue;
            }
            fillTable(fig, data, series);
            watch(fig, key, data);
          }
        })
        .catch(() => {
          busy = false;
          if (updated) updated.textContent = ' Weekly traffic could not be loaded.';
          charts.forEach((fig) => fail(fig.getAttribute('data-weekly-chart'), load));
        });
    }

    load();
  }

  return {
    SOURCE,
    spanText,
    rangeText,
    totalsOf,
    change,
    sentence,
    missingDays,
    notesFor,
    freshnessText,
    niceScale,
    validSeries,
    validData,
    REQUEST_TIMEOUT_MS,
    RETRY_DELAYS_MS,
    fetchJson,
    init,
  };
});
