/* Daily traffic charts - page views and visits per day, from the site's own
 * build-time traffic file.
 *
 *   <figure class="traffic-card" data-traffic-chart="allSites"> ... </figure>
 *
 * `data/traffic.json` is written by tools/refresh-traffic.mjs from Cloudflare
 * Web Analytics and committed by a scheduled workflow. The page reads only
 * that same-origin file: no API call and no key reach the browser.
 *
 * Bars are grouped by day: page views beside visits. Hover, tap and the arrow
 * keys move one cursor and print the same sentence in .traffic-read, with the
 * change against the previous day. The table of every value is a real <table>
 * inside the figure's <details>, with the same change in each cell, so a
 * screen reader can read the whole series without walking the bars. The
 * Cloudflare data has no click count, so the chart shows none.
 *
 * A failed read says so in the card and shows no numbers: a missing file is
 * never turned into a zero.
 *
 * Loaded by script.js after the window load event, and only on a page that has
 * a [data-traffic-chart] figure, so it is not in the first paint's path.
 */
(function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const charts = Array.from(document.querySelectorAll('[data-traffic-chart]'));
  if (!charts.length) return;

  const SOURCE = '/data/traffic.json';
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

  function validSeries(series) {
    if (!series || !Array.isArray(series.days) || !series.days.length) return false;
    return series.days.every((day) => iso(day.date)
      && typeof day.pageViews === 'number' && isFinite(day.pageViews) && day.pageViews >= 0
      && typeof day.visits === 'number' && isFinite(day.visits) && day.visits >= 0);
  }

  const sums = (days) => days.reduce(
    (sum, day) => ({ pageViews: sum.pageViews + day.pageViews, visits: sum.visits + day.visits }),
    { pageViews: 0, visits: 0 },
  );

  function rangeText(days) {
    const first = dateOf(days[0].date);
    const last = dateOf(days[days.length - 1].date);
    if (first.getUTCMonth() === last.getUTCMonth() && first.getUTCFullYear() === last.getUTCFullYear()) {
      const day = first.getUTCDate() === last.getUTCDate() ? `${last.getUTCDate()}` : `${first.getUTCDate()}\u2013${last.getUTCDate()}`;
      return `${day} ${MONTHS_FULL[last.getUTCMonth()]} ${last.getUTCFullYear()}`;
    }
    return `${shortDay(days[0].date)} \u2013 ${shortDay(days[days.length - 1].date)} ${last.getUTCFullYear()}`;
  }

  /* "15–20 December" for a run of empty days; comma-separated when split. */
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
    if (iso(data.to)) notes.push(`${longDay(data.to)} is the day the data was last refreshed, so its bar is a part-day.`);
    if (key === 'allSites') {
      const missing = (data.sites || []).filter((site) => site && !site.hasData);
      if (missing.length) {
        const names = missing.map((site) => site.name).join(', ');
        notes.push(`${names} ${missing.length === 1 ? 'has' : 'have'} no page views recorded in this window.`);
      }
    } else if (!series.hasData) {
      notes.push('Cloudflare returned no rows for this site in this window, so no numbers are shown.');
    } else {
      const empty = series.days.filter((day) => day.pageViews === 0 && day.visits === 0).map((day) => day.date);
      if (empty.length) {
        const ranges = dateRanges(empty);
        notes.push(`Cloudflare returned no rows for ${ranges}, so ${empty.length === 1 ? 'that day shows' : 'those days show'} zero.`);
      }
    }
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

  /* The change against the previous day in the window, or null when this is
     the first day and there is no earlier day to compare with. */
  function change(current, previous, label) {
    if (previous == null) return null;
    const diff = current - previous;
    return diff === 0 ? `no change in ${label}` : `${signed(diff)} ${label} vs yesterday`;
  }

  /* The change alone, for a table cell whose column already names the metric. */
  function changeCell(current, previous) {
    if (previous == null) return '\u2014';
    const diff = current - previous;
    return diff === 0 ? 'no change' : `${signed(diff)} vs yesterday`;
  }

  function sentence(point, index, points, partDay) {
    const day = `${shortDay(point.date)}${partDay ? ' (part-day)' : ''}`;
    const previous = index > 0 ? points[index - 1] : null;
    const pv = change(point.pageViews, previous && previous.pageViews, 'page views');
    const visits = change(point.visits, previous && previous.visits, 'visits');
    const pvText = pv ? ` (${pv})` : '';
    const visitsText = visits ? ` (${visits})` : '';
    return `${day}: ${num(point.pageViews)} page views${pvText} and ${num(point.visits)} visits${visitsText}.`;
  }

  function draw(fig, key, data, enter) {
    const series = data[key];
    const plot = fig.querySelector('[data-traffic-plot]');
    const read = fig.querySelector('[data-traffic-read]');
    if (!plot || !read || !validSeries(series)) return false;

    const width = Math.floor(plot.clientWidth);
    if (width < 240) return false;

    const points = series.days;
    const total = sums(points);
    const height = width < 460 ? 190 : 210;
    const pad = { top: 24, right: 8, bottom: 30, left: 42 };
    const innerW = width - pad.left - pad.right;
    const innerH = height - pad.top - pad.bottom;
    const values = points.flatMap((point) => [point.pageViews, point.visits]);
    const scale = niceScale(Math.max(...values));
    const y = (value) => pad.top + innerH - (value / scale.max) * innerH;
    const slot = innerW / points.length;
    const barW = Math.max(5, Math.min(18, slot * 0.28));
    const gap = Math.max(2, Math.min(4, barW * 0.28));
    const centre = (i) => pad.left + slot * (i + 0.5);
    const base = y(0);

    const busiest = points.reduce((best, point) => (point.pageViews > best.pageViews ? point : best), points[0]);
    const summary = `${series.name}, ${rangeText(points)}: ${num(total.pageViews)} page views and ${num(total.visits)} visits across ${points.length} days. ` +
      `The busiest day by page views is ${longDay(busiest.date)} with ${num(busiest.pageViews)} page views and ${num(busiest.visits)} visits. ` +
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
    points.forEach((point, i) => {
      const c = centre(i);
      const pvTop = y(point.pageViews);
      const visitsTop = y(point.visits);
      const pv = svgEl('rect', {
        class: 'tr-bar tr-pv',
        x: (c - barW - gap / 2).toFixed(1),
        y: pvTop.toFixed(1),
        width: barW.toFixed(1),
        height: Math.max(0, base - pvTop).toFixed(1),
        rx: 2,
      });
      const visits = svgEl('rect', {
        class: 'tr-bar tr-visits',
        x: (c + gap / 2).toFixed(1),
        y: visitsTop.toFixed(1),
        width: barW.toFixed(1),
        height: Math.max(0, base - visitsTop).toFixed(1),
        rx: 2,
      });
      bars.push([pv, visits]);
      svg.appendChild(pv);
      svg.appendChild(visits);
      svg.appendChild(svgEl('text', { class: 'tr-axis', x: c.toFixed(1), y: height - 10, 'text-anchor': 'middle' }, String(dayNum(point.date))));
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

    let at = points.length - 1;

    function show(index) {
      at = Math.max(0, Math.min(points.length - 1, index));
      const point = points[at];
      const x = centre(at);
      cross.style.display = '';
      cross.setAttribute('x1', x.toFixed(1));
      cross.setAttribute('x2', x.toFixed(1));
      bars.forEach((pair, i) => {
        pair[0].classList.toggle('is-on', i === at);
        pair[1].classList.toggle('is-on', i === at);
      });
      read.textContent = sentence(point, at, points, point.date === data.to);
    }

    function rest() {
      cross.style.display = 'none';
      bars.forEach((pair) => {
        pair[0].classList.remove('is-on');
        pair[1].classList.remove('is-on');
      });
      const lastIndex = points.length - 1;
      const last = points[lastIndex];
      read.textContent = `Latest \u00b7 ${sentence(last, lastIndex, points, last.date === data.to)}`;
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
      const keys = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: points.length - 1 };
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
    plot.setAttribute('aria-label', `${series.name} traffic by day. Use the left and right arrow keys to read each day.`);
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
    const total = sums(points);
    if (range) range.textContent = rangeText(points);
    if (headline) {
      headline.classList.remove('skeleton');
      headline.textContent = '';
      const pv = el('b', null, num(total.pageViews));
      const visits = el('b', null, num(total.visits));
      headline.appendChild(pv);
      headline.appendChild(document.createTextNode(' page views and '));
      headline.appendChild(visits);
      headline.appendChild(document.createTextNode(` visits in ${points.length} days`));
    }
    if (note) note.textContent = notesFor(key, data, series);
  }

  function fillTable(fig, series) {
    const details = fig.querySelector('[data-traffic-details]');
    if (!details) return;
    const old = details.querySelector('table');
    if (old) old.remove();
    const table = el('table', 'tr-table');
    table.appendChild(el('caption', null, `${series.name} by day. Change is against the previous day; the first day has no earlier day in this window.`));
    const head = document.createElement('thead');
    const headRow = document.createElement('tr');
    ['Day', 'Page views', 'Visits'].forEach((label) => headRow.appendChild(el('th', null, label)));
    head.appendChild(headRow);
    table.appendChild(head);
    const body = document.createElement('tbody');
    series.days.forEach((day, index) => {
      const previous = index > 0 ? series.days[index - 1] : null;
      const row = document.createElement('tr');
      const date = el('th', null, longDay(day.date));
      date.setAttribute('scope', 'row');
      row.appendChild(date);
      const pvCell = el('td', null, num(day.pageViews));
      pvCell.appendChild(el('span', 'tr-delta', changeCell(day.pageViews, previous && previous.pageViews)));
      row.appendChild(pvCell);
      const visitsCell = el('td', null, num(day.visits));
      visitsCell.appendChild(el('span', 'tr-delta', changeCell(day.visits, previous && previous.visits)));
      row.appendChild(visitsCell);
      body.appendChild(row);
    });
    table.appendChild(body);
    details.appendChild(table);
  }

  function fail(key) {
    charts.filter((fig) => fig.getAttribute('data-traffic-chart') === key).forEach((fig) => {
      const plot = fig.querySelector('[data-traffic-plot]');
      const headline = fig.querySelector('[data-traffic-headline]');
      const read = fig.querySelector('[data-traffic-read]');
      const note = fig.querySelector('[data-traffic-note]');
      if (plot) {
        plot.classList.remove('skeleton');
        plot.textContent = '';
        plot.appendChild(el('p', 'traffic-loading', 'Traffic data could not be loaded right now.'));
      }
      if (headline) { headline.classList.remove('skeleton'); headline.textContent = 'Traffic unavailable'; }
      read && (read.textContent = '');
      note && (note.textContent = '');
      fig.dataset.trafficError = '1';
    });
  }

  fetch(SOURCE, { credentials: 'same-origin', cache: 'no-store' })
    .then((res) => {
      if (!res.ok) throw new Error(`${SOURCE} answered ${res.status}`);
      return res.json();
    })
    .then((data) => {
      const updated = document.querySelector('[data-traffic-updated]');
      if (updated && iso(data?.updatedOn)) updated.textContent = ` Last refreshed ${longDay(data.updatedOn)} UTC.`;
      for (const fig of charts) {
        const key = fig.getAttribute('data-traffic-chart');
        const series = data ? data[key] : null;
        if (!validSeries(series)) {
          fail(key);
          continue;
        }
        fillHead(fig, key, data, series);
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
      const updated = document.querySelector('[data-traffic-updated]');
      if (updated) updated.textContent = ' Traffic data could not be loaded.';
      charts.forEach((fig) => fail(fig.getAttribute('data-traffic-chart')));
    });
})();
