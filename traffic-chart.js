/* Day-on-day traffic chart - page views and visits per day, each day beside
 * the day before, from the site's own build-time traffic file.
 *
 *   <figure class="traffic-card" data-traffic-chart="allSites"> ... </figure>
 *
 * `data/traffic.json` is written by tools/refresh-traffic.mjs from Cloudflare
 * Web Analytics and committed by a scheduled workflow. The page reads only
 * that same-origin file: no API call and no key reach the browser.
 *
 * Bars are grouped by day: the day before (lighter) then the day itself
 * (solid), in page views and visits. A day Cloudflare returned no rows for
 * carries `hasData: false`: it is shown as "no data" in the plot's read-out
 * and in the table, never as a zero bar or a zero figure. The first day of the
 * window has no earlier day to compare with and says so. Hover, tap and the
 * arrow keys move one cursor and print one sentence in [data-traffic-read],
 * with the change against the day before. The table of every day is a real
 * <table> inside the figure's <details>, so a screen reader can read the whole
 * series without walking the bars. Cloudflare's page-load data has no click
 * count, so the chart shows none.
 *
 * A failed read says so in the card and shows no numbers: a missing file is
 * never turned into a zero. Each read tries a few times with a short backoff
 * and a timeout on every attempt, so a slow or failed first response gets
 * another chance before the card gives up. When every attempt fails the card
 * shows "Traffic unavailable" with a "Try again" button that reads this
 * chart again.
 *
 * Loaded by script.js after the window load event, and only on a page that has
 * a [data-traffic-chart] figure, so it is not in the first paint's path.
 *
 * The pure helpers (dayPairs, summarise, change, changeCell, sentence,
 * rangeText, notesFor, niceScale, validSeries, validData, fetchJson) are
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
  const SOURCE = '/data/traffic.json';
  /* One attempt gives up after this long; a failed or timed-out attempt is
     tried again after each delay in RETRY_DELAYS_MS, then the card fails. */
  const REQUEST_TIMEOUT_MS = 4000;
  const RETRY_DELAYS_MS = [300, 800];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const num = (n) => Number(n).toLocaleString('en-US');
  const iso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  const dateOf = (s) => new Date(`${s}T00:00:00Z`);
  const dayNum = (s) => dateOf(s).getUTCDate();
  const shortDay = (s) => `${dayNum(s)} ${MONTHS[dateOf(s).getUTCMonth()]}`;
  const longDay = (s) => `${dayNum(s)} ${MONTHS_FULL[dateOf(s).getUTCMonth()]} ${dateOf(s).getUTCFullYear()}`;
  const weekdayOf = (s) => WEEKDAYS[dateOf(s).getUTCDay()];
  const shortWithWeekday = (s) => `${weekdayOf(s)} ${shortDay(s)}`;
  const longWithWeekday = (s) => `${weekdayOf(s)} ${longDay(s)}`;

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
  const validDay = (day) => day && iso(day.date) && typeof day.hasData === 'boolean'
    && isAmount(day.pageViews) && isAmount(day.visits);

  function validSeries(series) {
    return !!(series && Array.isArray(series.days) && series.days.length && series.days.every(validDay));
  }

  function validData(data) {
    return !!(data && iso(data.updatedOn) && iso(data.from) && iso(data.to) && validSeries(data.allSites));
  }

  const hasData = (day) => !!(day && day.hasData);

  /* One entry per day in the file, in order: the day itself and the day before
     it (the previous entry), or null for the first day. A single day gives one
     pair with nothing before it; an empty series gives no pairs. */
  function dayPairs(series) {
    const days = series && Array.isArray(series.days) ? series.days : [];
    return days.map((day, index) => ({
      date: day.date,
      day,
      previous: index > 0 ? days[index - 1] : null,
    }));
  }

  /* Page views and visits summed over the days that have data. */
  function summarise(series) {
    const days = series && Array.isArray(series.days) ? series.days : [];
    const withData = days.filter(hasData);
    const sum = withData.reduce(
      (total, day) => ({ pageViews: total.pageViews + day.pageViews, visits: total.visits + day.visits }),
      { pageViews: 0, visits: 0 },
    );
    return { pageViews: sum.pageViews, visits: sum.visits, days: days.length, daysWithData: withData.length };
  }

  function rangeText(days) {
    if (!days || !days.length) return '';
    const first = dateOf(days[0].date);
    const last = dateOf(days[days.length - 1].date);
    if (first.getUTCMonth() === last.getUTCMonth() && first.getUTCFullYear() === last.getUTCFullYear()) {
      const day = first.getUTCDate() === last.getUTCDate() ? `${last.getUTCDate()}` : `${first.getUTCDate()}\u2013${last.getUTCDate()}`;
      return `${day} ${MONTHS_FULL[last.getUTCMonth()]} ${last.getUTCFullYear()} UTC`;
    }
    if (first.getUTCFullYear() === last.getUTCFullYear()) {
      return `${shortDay(days[0].date)} \u2013 ${shortDay(days[days.length - 1].date)} ${last.getUTCFullYear()} UTC`;
    }
    return `${shortDay(days[0].date)} ${first.getUTCFullYear()} \u2013 ${shortDay(days[days.length - 1].date)} ${last.getUTCFullYear()} UTC`;
  }

  /* "15–20 December" for a run of days with no data; comma-separated when split. */
  function dateRanges(dates) {
    if (!dates.length) return '';
    const runs = [];
    let start = 0;
    for (let i = 1; i <= dates.length; i++) {
      const prev = dateOf(dates[i - 1]);
      const next = i < dates.length ? dateOf(dates[i]) : null;
      if (next && Math.round((next - prev) / 86400000) === 1) continue;
      const a = dateOf(dates[start]);
      const b = prev;
      const from = `${a.getUTCDate()}${a.getUTCMonth() === b.getUTCMonth() ? '' : ` ${MONTHS[a.getUTCMonth()]}`}`;
      runs.push(start === i - 1 ? `${from} ${MONTHS[a.getUTCMonth()]}` : `${from}\u2013${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]}`);
      start = i;
    }
    return runs.join(', ');
  }

  function notesFor(key, data, series) {
    const notes = [];
    const days = series.days;
    const missing = days.filter((day) => !hasData(day)).map((day) => day.date);
    if (iso(data.to) && days.some((day) => day.date === data.to)) {
      notes.push(`${longDay(data.to)} is the day the data was last refreshed, so its bar is a part-day.`);
    }
    if (missing.length) {
      const ranges = dateRanges(missing);
      notes.push(`Cloudflare returned no rows for ${ranges}, so ${missing.length === 1 ? 'that day shows' : 'those days show'} no data, not zero.`);
    }
    if (key === 'allSites') {
      const noSites = (data.sites || []).filter((site) => site && !site.hasData);
      if (noSites.length) {
        const names = noSites.map((site) => site.name).join(', ');
        notes.push(`${names} ${noSites.length === 1 ? 'has' : 'have'} no page views recorded in this window.`);
      }
    } else if (!series.hasData) {
      notes.push('Cloudflare returned no rows for this site in this window, so no numbers are shown.');
    }
    notes.push('Page views and visits are separate series and are never added together.');
    return notes.join(' ');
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
  const signed = (value) => (value > 0 ? `+${num(value)}` : `\u2212${num(Math.abs(value))}`);

  /* The change against the day before, or null when there is no earlier day
     with data to compare with. */
  function change(current, previous, label, prevLabel) {
    if (previous == null) return null;
    const diff = current - previous;
    const against = ` vs ${prevLabel || 'the day before'}`;
    return diff === 0 ? `no change in ${label}${against}` : `${signed(diff)} ${label}${against}`;
  }

  /* The change alone, for a table cell whose column already names the metric. */
  function changeCell(current, previous, prevLabel) {
    if (previous == null) return '\u2014';
    const diff = current - previous;
    if (diff === 0) return 'no change';
    return prevLabel ? `${signed(diff)} vs ${prevLabel}` : signed(diff);
  }

  /* One plain sentence for a day and the day before it. A day with no row
     says "no data" and never prints a zero. */
  function sentence(pair, data) {
    const day = pair.day;
    const previous = pair.previous;
    const partDay = data && data.to === day.date ? ' (part-day)' : '';
    const name = `${shortWithWeekday(day.date)}${partDay}`;
    const prevName = previous ? shortWithWeekday(previous.date) : null;
    if (!hasData(day)) {
      if (!previous) return `${name}: no data from Cloudflare.`;
      if (!hasData(previous)) return `${name}: no data from Cloudflare. The day before (${prevName}) has no data either.`;
      return `${name}: no data from Cloudflare. The day before (${prevName}): ${num(previous.pageViews)} page views and ${num(previous.visits)} visits.`;
    }
    const own = `${num(day.pageViews)} page views and ${num(day.visits)} visits`;
    if (!previous) return `${name}: ${own}. No earlier day in this data to compare with.`;
    if (!hasData(previous)) return `${name}: ${own}. The day before (${prevName}): no data from Cloudflare.`;
    const pv = change(day.pageViews, previous.pageViews, 'page views', prevName);
    const visits = change(day.visits, previous.visits, 'visits', prevName);
    return `${name}: ${own} (${pv}; ${visits}). Day before (${prevName}): ${num(previous.pageViews)} page views and ${num(previous.visits)} visits.`;
  }

  function draw(fig, key, data, enter) {
    const series = data[key];
    const plot = fig.querySelector('[data-traffic-plot]');
    const read = fig.querySelector('[data-traffic-read]');
    if (!plot || !read || !validSeries(series)) return false;

    const width = Math.floor(plot.clientWidth);
    if (width < 240) return false;

    const points = series.days;
    const pairs = dayPairs(series);
    const total = summarise(series);
    const height = width < 460 ? 190 : 210;
    const pad = { top: 24, right: 8, bottom: 30, left: 42 };
    const innerW = width - pad.left - pad.right;
    const innerH = height - pad.top - pad.bottom;
    const values = [];
    pairs.forEach(({ day, previous }) => {
      if (hasData(previous)) values.push(previous.pageViews, previous.visits);
      if (hasData(day)) values.push(day.pageViews, day.visits);
    });
    const scale = niceScale(values.length ? Math.max(...values) : 0);
    const y = (value) => pad.top + innerH - (value / scale.max) * innerH;
    const slot = innerW / points.length;
    const midGap = Math.max(3, Math.min(6, slot * 0.08));
    const pairGap = Math.max(1.5, Math.min(3, slot * 0.04));
    const barW = Math.max(3.5, Math.min(11, (slot * 0.9 - midGap - 2 * pairGap) / 4));
    const centre = (i) => pad.left + slot * (i + 0.5);
    const base = y(0);

    const latest = points.slice().reverse().find(hasData) || points[points.length - 1];
    const summary = `${series.name}, day on day, ${rangeText(points)}. ` +
      `${num(total.pageViews)} page views and ${num(total.visits)} visits on ${total.daysWithData} of ${total.days} days with data. ` +
      'Each day is drawn beside the day before in lighter bars. ' +
      (hasData(latest) ? `The latest day with data is ${longWithWeekday(latest.date)}: ${num(latest.pageViews)} page views and ${num(latest.visits)} visits. ` : '') +
      'The values are in the table below.';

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
    pairs.forEach(({ day, previous }, i) => {
      const c = centre(i);
      const prevPvX = c - midGap / 2 - pairGap - 2 * barW;
      const prevVisitsX = prevPvX + barW + pairGap;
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
      if (hasData(previous)) {
        pair.push(bar(prevPvX, previous.pageViews, 'pv', true));
        pair.push(bar(prevVisitsX, previous.visits, 'visits', true));
      }
      if (hasData(day)) {
        pair.push(bar(thisPvX, day.pageViews, 'pv', false));
        pair.push(bar(thisVisitsX, day.visits, 'visits', false));
      }
      bars.push(pair);
      pair.forEach((node) => svg.appendChild(node));
      svg.appendChild(svgEl('text', { class: 'tr-axis', x: c.toFixed(1), y: height - 10, 'text-anchor': 'middle' }, String(dayNum(day.date))));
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

    const lastWithData = pairs.reduce((best, pair, i) => (hasData(pair.day) ? i : best), 0);
    let at = lastWithData;

    function show(index) {
      at = Math.max(0, Math.min(pairs.length - 1, index));
      const pair = pairs[at];
      const x = centre(at);
      cross.style.display = '';
      cross.setAttribute('x1', x.toFixed(1));
      cross.setAttribute('x2', x.toFixed(1));
      bars.forEach((nodes, i) => nodes.forEach((node) => node.classList.toggle('is-on', i === at)));
      read.textContent = sentence(pair, data);
    }

    function rest() {
      cross.style.display = 'none';
      bars.forEach((nodes) => nodes.forEach((node) => node.classList.remove('is-on')));
      at = lastWithData;
      read.textContent = `Latest \u00b7 ${sentence(pairs[lastWithData], data)}`;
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
      const keys = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: pairs.length - 1 };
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
    plot.setAttribute('aria-label', `${series.name} traffic day on day. Use the left and right arrow keys to read each day and the day before it.`);
    fig.classList.toggle('tr-enter', !!enter);
    fig.dataset.trafficReady = '1';
    rest();
    return true;
  }

  function fillHead(fig, key, data, series) {
    const range = fig.querySelector('[data-traffic-range]');
    const headline = fig.querySelector('[data-traffic-headline]');
    const note = fig.querySelector('[data-traffic-note]');
    const points = series.days;
    const total = summarise(series);
    if (range) range.textContent = rangeText(points);
    if (headline) {
      headline.classList.remove('skeleton');
      headline.textContent = '';
      if (!total.daysWithData) {
        headline.textContent = 'No data from Cloudflare';
      } else {
        const pv = el('b', null, num(total.pageViews));
        const visits = el('b', null, num(total.visits));
        headline.appendChild(pv);
        headline.appendChild(document.createTextNode(' page views and '));
        headline.appendChild(visits);
        headline.appendChild(document.createTextNode(total.daysWithData === total.days
          ? ` visits in ${total.days} days`
          : ` visits on ${total.daysWithData} of ${total.days} days with data`));
      }
    }
    if (note) note.textContent = notesFor(key, data, series);
  }

  function fillTable(fig, series) {
    const details = fig.querySelector('[data-traffic-details]');
    if (!details) return;
    const old = details.querySelector('table');
    if (old) old.remove();
    const table = el('table', 'tr-table');
    table.appendChild(el('caption', null, `${series.name}, day on day (UTC). Each day is shown against the day before; the first day has no earlier day in this data. A day with no Cloudflare row says no data, not zero.`));
    const head = document.createElement('thead');
    const headRow = document.createElement('tr');
    ['Day', 'Page views', 'Visits'].forEach((label) => headRow.appendChild(el('th', null, label)));
    head.appendChild(headRow);
    table.appendChild(head);
    const body = document.createElement('tbody');
    series.days.forEach((day, index) => {
      const previous = index > 0 ? series.days[index - 1] : null;
      const prevOk = hasData(previous);
      const row = document.createElement('tr');
      const date = el('th', null, shortWithWeekday(day.date));
      date.setAttribute('scope', 'row');
      row.appendChild(date);
      const cell = (field) => {
        const td = el('td');
        if (!hasData(day)) {
          td.textContent = 'no data';
          td.appendChild(el('span', 'tr-delta', previous ? (prevOk ? `day before ${num(previous[field])}` : 'day before no data') : 'first day'));
          return td;
        }
        td.textContent = num(day[field]);
        td.appendChild(el('span', 'tr-delta', previous
          ? (prevOk ? changeCell(day[field], previous[field], shortDay(previous.date)) : 'day before: no data')
          : '\u2014'));
        return td;
      };
      row.appendChild(cell('pageViews'));
      row.appendChild(cell('visits'));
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
    const charts = Array.from(document.querySelectorAll('[data-traffic-chart]'));
    charts.filter((fig) => fig.getAttribute('data-traffic-chart') === key).forEach((fig) => {
      const plot = fig.querySelector('[data-traffic-plot]');
      const headline = fig.querySelector('[data-traffic-headline]');
      const read = fig.querySelector('[data-traffic-read]');
      const note = fig.querySelector('[data-traffic-note]');
      if (plot) {
        plot.classList.remove('skeleton');
        plot.textContent = '';
        plot.appendChild(el('p', 'traffic-loading', 'Traffic data could not be loaded right now.'));
        if (retry) {
          const button = el('button', 'traffic-retry', 'Try again');
          button.type = 'button';
          button.setAttribute('data-traffic-retry', '');
          button.addEventListener('click', retry);
          plot.appendChild(button);
        }
      }
      if (headline) { headline.classList.remove('skeleton'); headline.textContent = 'Traffic unavailable'; }
      read && (read.textContent = '');
      note && (note.textContent = '');
      fig.dataset.trafficError = '1';
    });
  }

  function init() {
    const charts = Array.from(document.querySelectorAll('[data-traffic-chart]'));
    if (!charts.length) return;
    let busy = false;

    function load() {
      if (busy) return;
      busy = true;
      const updated = document.querySelector('[data-traffic-updated]');
      if (updated) updated.textContent = '';
      charts.forEach((fig) => {
        delete fig.dataset.trafficError;
        delete fig.dataset.trafficReady;
        const plot = fig.querySelector('[data-traffic-plot]');
        const headline = fig.querySelector('[data-traffic-headline]');
        const read = fig.querySelector('[data-traffic-read]');
        const note = fig.querySelector('[data-traffic-note]');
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
            if (updated) updated.textContent = ' Traffic data could not be loaded.';
            charts.forEach((fig) => fail(fig.getAttribute('data-traffic-chart'), load));
            return;
          }
          if (updated) updated.textContent = ` Last refreshed ${longDay(data.updatedOn)} UTC.`;
          for (const fig of charts) {
            const key = fig.getAttribute('data-traffic-chart');
            const series = data[key];
            if (!validSeries(series)) {
              fail(key, load);
              continue;
            }
            fillHead(fig, key, data, series);
            const total = summarise(series);
            if (!total.daysWithData) {
              const plot = fig.querySelector('[data-traffic-plot]');
              const read = fig.querySelector('[data-traffic-read]');
              if (plot) {
                plot.classList.remove('skeleton');
                plot.textContent = '';
                plot.appendChild(el('p', 'traffic-loading', 'Cloudflare returned no rows for any day in this window, so no numbers are shown.'));
              }
              if (read) read.textContent = '';
              fig.dataset.trafficReady = '1';
              continue;
            }
            fillTable(fig, series);
            const plot = fig.querySelector('[data-traffic-plot]');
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
                if (fig.dataset.trafficReady === '1') draw(fig, key, data, false);
              });
              watcher.observe(plot);
            }
          }
        })
        .catch(() => {
          busy = false;
          if (updated) updated.textContent = ' Traffic data could not be loaded.';
          charts.forEach((fig) => fail(fig.getAttribute('data-traffic-chart'), load));
        });
    }

    load();
  }

  return {
    SOURCE,
    dayPairs,
    summarise,
    change,
    changeCell,
    sentence,
    rangeText,
    dateRanges,
    notesFor,
    niceScale,
    validSeries,
    validData,
    REQUEST_TIMEOUT_MS,
    RETRY_DELAYS_MS,
    fetchJson,
    init,
  };
});
