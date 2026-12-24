/* Weekly traffic charts - page views and visits per week, read live from this
 * site's own /api/traffic Function.
 *
 *   <figure class="traffic-card" data-weekly-chart="allSites"> ... </figure>
 *
 * The Function asks Cloudflare Web Analytics server-side with the account's
 * API token (a Pages secret) and sums the daily rows into Monday-to-Sunday UTC
 * weeks. The page reads only that same-origin JSON: no API call and no key
 * reach the browser.
 *
 * Bars are grouped by week: page views beside visits. The current week is
 * still in progress, so its bars are lighter and marked "so far". Hover, tap
 * and the arrow keys move one cursor and print the same sentence in
 * .weekly-read, with the change against the previous week. The table of every
 * week is a real <table> inside the figure's <details>, with the same change
 * in each cell. Cloudflare's page-load data has no click count, so no click
 * figure is shown.
 *
 * A failed read says so in the card and shows no numbers: a missing answer is
 * never turned into a zero.
 *
 * Loaded by script.js after the window load event, and only on a page that has
 * a [data-weekly-chart] figure, so it is not in the first paint's path.
 */
(function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const charts = Array.from(document.querySelectorAll('[data-weekly-chart]'));
  if (!charts.length) return;

  const SOURCE = '/api/traffic';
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

  function validWeek(week) {
    return week && iso(week.weekStart) && iso(week.weekEnd)
      && typeof week.pageViews === 'number' && isFinite(week.pageViews) && week.pageViews >= 0
      && typeof week.visits === 'number' && isFinite(week.visits) && week.visits >= 0;
  }

  function validTotals(value) {
    return value && typeof value.pageViews === 'number' && isFinite(value.pageViews) && value.pageViews >= 0
      && typeof value.visits === 'number' && isFinite(value.visits) && value.visits >= 0;
  }

  function validSeries(series) {
    if (!series || !Array.isArray(series.weeks) || !series.weeks.length) return false;
    if (!series.weeks.every(validWeek)) return false;
    if (series.previous != null && !validTotals(series.previous)) return false;
    return true;
  }

  function validData(data) {
    return data && validSeries(data.allSites) && validSeries(data.irishVisa) && iso(data.to);
  }

  const sums = (weeks) => weeks.reduce(
    (sum, week) => ({ pageViews: sum.pageViews + week.pageViews, visits: sum.visits + week.visits }),
    { pageViews: 0, visits: 0 },
  );

  function rangeText(weeks) {
    const first = dateOf(weeks[0].weekStart);
    const last = dateOf(weeks[weeks.length - 1].weekEnd);
    if (first.getUTCFullYear() === last.getUTCFullYear()) {
      if (first.getUTCMonth() === last.getUTCMonth()) {
        return `${first.getUTCDate()}\u2013${last.getUTCDate()} ${MONTHS_FULL[last.getUTCMonth()]} ${last.getUTCFullYear()}`;
      }
      return `${first.getUTCDate()} ${MONTHS_FULL[first.getUTCMonth()]} \u2013 ${last.getUTCDate()} ${MONTHS_FULL[last.getUTCMonth()]} ${last.getUTCFullYear()}`;
    }
    return `${shortDay(weeks[0].weekStart)} ${first.getUTCFullYear()} \u2013 ${shortDay(weeks[weeks.length - 1].weekEnd)} ${last.getUTCFullYear()}`;
  }

  /* "2–8 November" or "30 November – 6 December", with " (so far)" while the
     week is still in progress. Used in the live read-out. */
  function shortWeek(week) {
    const a = dateOf(week.weekStart);
    const b = dateOf(week.weekEnd);
    let label;
    if (a.getUTCMonth() === b.getUTCMonth()) label = `${a.getUTCDate()}\u2013${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]}`;
    else label = `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]} \u2013 ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]}`;
    return week.partial ? `${label} (so far)` : label;
  }

  /* The same with the year, for the table and the aria label. */
  function longWeek(week) {
    const a = dateOf(week.weekStart);
    const b = dateOf(week.weekEnd);
    let label;
    if (a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear()) {
      label = `${a.getUTCDate()}\u2013${b.getUTCDate()} ${MONTHS_FULL[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
    } else if (a.getUTCFullYear() === b.getUTCFullYear()) {
      label = `${a.getUTCDate()} ${MONTHS_FULL[a.getUTCMonth()]} \u2013 ${b.getUTCDate()} ${MONTHS_FULL[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
    } else {
      label = `${a.getUTCDate()} ${MONTHS_FULL[a.getUTCMonth()]} ${a.getUTCFullYear()} \u2013 ${b.getUTCDate()} ${MONTHS_FULL[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
    }
    return week.partial ? `${label} (so far)` : label;
  }

  function notesFor(key, data, series) {
    const notes = [];
    const partial = series.weeks.find((week) => week.partial);
    if (partial) {
      const days = Number.isFinite(partial.daysElapsed) ? partial.daysElapsed : 7;
      notes.push(`The week of ${shortDay(partial.weekStart)} is still in progress: it covers ${days} of 7 days so far (data through ${longDay(data.to)}), so its bars are lighter and its total will grow.`);
    }
    if (key === 'allSites') {
      const missing = (data.sites || []).filter((site) => site && !site.hasData);
      if (missing.length) {
        const names = missing.map((site) => site.name).join(', ');
        notes.push(`${names} ${missing.length === 1 ? 'has' : 'have'} no page views recorded in these weeks.`);
      }
    } else if (!series.hasData) {
      notes.push('Cloudflare returned no rows for this site in these weeks, so no numbers are shown.');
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

  /* The change against the previous week, or null when there is no earlier
     week to compare with. */
  function change(current, previous, label) {
    if (previous == null) return null;
    const diff = current - previous;
    return diff === 0 ? `no change in ${label}` : `${signed(diff)} ${label} vs previous week`;
  }

  /* The change alone, for a table cell whose column already names the metric. */
  function changeCell(current, previous) {
    if (previous == null) return '\u2014';
    const diff = current - previous;
    return diff === 0 ? 'no change' : `${signed(diff)} vs previous week`;
  }

  function sentence(week, index, series) {
    const previous = index > 0 ? series.weeks[index - 1] : series.previous;
    const pv = change(week.pageViews, previous && previous.pageViews, 'page views');
    const visits = change(week.visits, previous && previous.visits, 'visits');
    return `${shortWeek(week)}: ${num(week.pageViews)} page views${pv ? ` (${pv})` : ''} and ${num(week.visits)} visits${visits ? ` (${visits})` : ''}.`;
  }

  /* Week start ticks: the first week and any week that starts a new month
     carry the month; the rest carry the day number so eight labels fit. */
  function tickLabel(week, index, weeks) {
    if (index === 0) return shortDay(week.weekStart);
    const prev = dateOf(weeks[index - 1].weekStart);
    const here = dateOf(week.weekStart);
    if (prev.getUTCMonth() !== here.getUTCMonth() || prev.getUTCFullYear() !== here.getUTCFullYear()) {
      return shortDay(week.weekStart);
    }
    return String(dayNum(week.weekStart));
  }

  function draw(fig, key, data, enter) {
    const series = data[key];
    const plot = fig.querySelector('[data-weekly-plot]');
    const read = fig.querySelector('[data-weekly-read]');
    if (!plot || !read || !validSeries(series)) return false;

    const width = Math.floor(plot.clientWidth);
    if (width < 240) return false;

    const weeks = series.weeks;
    const total = sums(weeks);
    const height = width < 460 ? 190 : 210;
    const pad = { top: 24, right: 8, bottom: 30, left: 42 };
    const innerW = width - pad.left - pad.right;
    const innerH = height - pad.top - pad.bottom;
    const values = weeks.flatMap((week) => [week.pageViews, week.visits]);
    const scale = niceScale(Math.max(...values));
    const y = (value) => pad.top + innerH - (value / scale.max) * innerH;
    const slot = innerW / weeks.length;
    const barW = Math.max(5, Math.min(22, slot * 0.3));
    const gap = Math.max(2, Math.min(5, barW * 0.28));
    const centre = (i) => pad.left + slot * (i + 0.5);
    const base = y(0);

    const busiest = weeks.reduce((best, week) => (week.pageViews > best.pageViews ? week : best), weeks[0]);
    const summary = `${series.name}, ${rangeText(weeks)}: ${num(total.pageViews)} page views and ${num(total.visits)} visits across ${weeks.length} weeks. ` +
      `The busiest week by page views is ${longWeek(busiest)} with ${num(busiest.pageViews)} page views and ${num(busiest.visits)} visits. ` +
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
    weeks.forEach((week, i) => {
      const c = centre(i);
      const pvTop = y(week.pageViews);
      const visitsTop = y(week.visits);
      const partial = week.partial ? ' is-partial' : '';
      const pv = svgEl('rect', {
        class: `tr-bar tr-pv${partial}`,
        x: (c - barW - gap / 2).toFixed(1),
        y: pvTop.toFixed(1),
        width: barW.toFixed(1),
        height: Math.max(0, base - pvTop).toFixed(1),
        rx: 2,
      });
      const visits = svgEl('rect', {
        class: `tr-bar tr-visits${partial}`,
        x: (c + gap / 2).toFixed(1),
        y: visitsTop.toFixed(1),
        width: barW.toFixed(1),
        height: Math.max(0, base - visitsTop).toFixed(1),
        rx: 2,
      });
      bars.push([pv, visits]);
      svg.appendChild(pv);
      svg.appendChild(visits);
      svg.appendChild(svgEl('text', { class: 'tr-axis', x: c.toFixed(1), y: height - 10, 'text-anchor': 'middle' }, tickLabel(week, i, weeks)));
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

    let at = weeks.length - 1;

    function show(index) {
      at = Math.max(0, Math.min(weeks.length - 1, index));
      const week = weeks[at];
      const x = centre(at);
      cross.style.display = '';
      cross.setAttribute('x1', x.toFixed(1));
      cross.setAttribute('x2', x.toFixed(1));
      bars.forEach((pair, i) => {
        pair[0].classList.toggle('is-on', i === at);
        pair[1].classList.toggle('is-on', i === at);
      });
      read.textContent = sentence(week, at, series);
    }

    function rest() {
      cross.style.display = 'none';
      bars.forEach((pair) => {
        pair[0].classList.remove('is-on');
        pair[1].classList.remove('is-on');
      });
      const lastIndex = weeks.length - 1;
      read.textContent = `Latest \u00b7 ${sentence(weeks[lastIndex], lastIndex, series)}`;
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
      const keys = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: weeks.length - 1 };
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
    plot.setAttribute('aria-label', `${series.name} traffic by week. Use the left and right arrow keys to read each week.`);
    fig.classList.toggle('tr-enter', !!enter);
    fig.dataset.weeklyReady = '1';
    rest();
    return true;
  }

  function fillHead(fig, key, data, series) {
    const range = fig.querySelector('[data-weekly-range]');
    const headline = fig.querySelector('[data-weekly-headline]');
    const note = fig.querySelector('[data-weekly-note]');
    const total = sums(series.weeks);
    if (range) range.textContent = rangeText(series.weeks);
    if (headline) {
      headline.classList.remove('skeleton');
      headline.textContent = '';
      const pv = el('b', null, num(total.pageViews));
      const visits = el('b', null, num(total.visits));
      headline.appendChild(pv);
      headline.appendChild(document.createTextNode(' page views and '));
      headline.appendChild(visits);
      headline.appendChild(document.createTextNode(` visits in ${series.weeks.length} weeks`));
    }
    if (note) note.textContent = notesFor(key, data, series);
  }

  function fillTable(fig, series) {
    const details = fig.querySelector('[data-weekly-details]');
    if (!details) return;
    const old = details.querySelector('table');
    if (old) old.remove();
    const table = el('table', 'tr-table');
    table.appendChild(el('caption', null, `${series.name} by week. Change is against the previous week.`));
    const head = document.createElement('thead');
    const headRow = document.createElement('tr');
    ['Week', 'Page views', 'Visits'].forEach((label) => headRow.appendChild(el('th', null, label)));
    head.appendChild(headRow);
    table.appendChild(head);
    const body = document.createElement('tbody');
    series.weeks.forEach((week, index) => {
      const previous = index > 0 ? series.weeks[index - 1] : series.previous;
      const row = document.createElement('tr');
      const date = el('th', null, longWeek(week));
      date.setAttribute('scope', 'row');
      row.appendChild(date);
      const pvCell = el('td', null, num(week.pageViews));
      pvCell.appendChild(el('span', 'tr-delta', changeCell(week.pageViews, previous && previous.pageViews)));
      row.appendChild(pvCell);
      const visitsCell = el('td', null, num(week.visits));
      visitsCell.appendChild(el('span', 'tr-delta', changeCell(week.visits, previous && previous.visits)));
      row.appendChild(visitsCell);
      body.appendChild(row);
    });
    table.appendChild(body);
    details.appendChild(table);
  }

  function fail(key) {
    charts.filter((fig) => fig.getAttribute('data-weekly-chart') === key).forEach((fig) => {
      const plot = fig.querySelector('[data-weekly-plot]');
      const headline = fig.querySelector('[data-weekly-headline]');
      const read = fig.querySelector('[data-weekly-read]');
      const note = fig.querySelector('[data-weekly-note]');
      if (plot) {
        plot.classList.remove('skeleton');
        plot.textContent = '';
        plot.appendChild(el('p', 'traffic-loading', 'Weekly traffic could not be loaded right now.'));
      }
      if (headline) { headline.classList.remove('skeleton'); headline.textContent = 'Traffic unavailable'; }
      read && (read.textContent = '');
      note && (note.textContent = '');
      fig.dataset.weeklyError = '1';
    });
  }

  function updatedText(value) {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return '';
    const hh = String(date.getUTCHours()).padStart(2, '0');
    const mm = String(date.getUTCMinutes()).padStart(2, '0');
    return ` Last updated ${longDay(date.toISOString().slice(0, 10))}, ${hh}:${mm} UTC.`;
  }

  fetch(SOURCE, { credentials: 'same-origin', cache: 'no-store' })
    .then((res) => {
      if (!res.ok) throw new Error(`${SOURCE} answered ${res.status}`);
      return res.json();
    })
    .then((data) => {
      const updated = document.querySelector('[data-weekly-updated]');
      if (!validData(data)) {
        if (updated) updated.textContent = ' Weekly traffic could not be loaded.';
        charts.forEach((fig) => fail(fig.getAttribute('data-weekly-chart')));
        return;
      }
      if (updated) updated.textContent = updatedText(data.updatedAt);
      for (const fig of charts) {
        const key = fig.getAttribute('data-weekly-chart');
        const series = data[key];
        if (!validSeries(series)) {
          fail(key);
          continue;
        }
        fillHead(fig, key, data, series);
        const total = sums(series.weeks);
        if (total.pageViews === 0 && total.visits === 0) {
          const plot = fig.querySelector('[data-weekly-plot]');
          const read = fig.querySelector('[data-weekly-read]');
          const headline = fig.querySelector('[data-weekly-headline]');
          if (plot) {
            plot.classList.remove('skeleton');
            plot.textContent = '';
            plot.appendChild(el('p', 'traffic-loading', 'Cloudflare returned no page views or visits in these weeks.'));
          }
          if (headline) { headline.classList.remove('skeleton'); headline.textContent = 'No page views recorded yet'; }
          if (read) read.textContent = '';
          const note = fig.querySelector('[data-weekly-note]');
          if (note) note.textContent = [note.textContent, 'No numbers are shown because Cloudflare returned none.'].filter(Boolean).join(' ');
          fig.dataset.weeklyReady = '1';
          continue;
        }
        fillTable(fig, series);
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
    })
    .catch(() => {
      const updated = document.querySelector('[data-weekly-updated]');
      if (updated) updated.textContent = ' Weekly traffic could not be loaded.';
      charts.forEach((fig) => fail(fig.getAttribute('data-weekly-chart')));
    });
})();
