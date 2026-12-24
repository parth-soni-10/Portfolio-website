/* Project charts - one small series, drawn from the project's own data file.
 *
 *   <figure class="pc" data-chart="/data/projects/<slug>.json"> ...
 *
 * Loaded by script.js after the first screen has painted, and only on a page
 * that has a [data-chart] figure, so no project chart code runs on the home
 * page and nothing here delays a first paint. Each figure fetches its JSON when
 * it scrolls into view and draws an inline SVG at the width the card gives it.
 *
 * The figure ships a table of every value (built from the same JSON by
 * tools/build-projects.mjs), so the page says the same thing with no script at
 * all. That table is not removed when the chart draws: it is the accessible
 * copy, not a fallback.
 *
 * Hover, tap and the arrow keys all move one cursor and print the same
 * sentence, "Nov 2026: 4,229 new rows", in the line under the plot. A tooltip
 * that only exists on hover is a chart three people can read.
 *
 * The bars grow once from the baseline on the first draw, in CSS (style.css:
 * .pc-enter .pc-bar). This file only tags the first draw with .pc-enter and
 * drops the class on a resize redraw, so a new width does not replay it; the
 * reduced-motion blocks in style.css turn the growth off.
 */
(function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const figures = Array.from(document.querySelectorAll('[data-chart]'));
  if (!figures.length) return;

  const cache = new Map();

  const el = (name, attrs, text) => {
    const node = document.createElementNS(NS, name);
    if (attrs) Object.keys(attrs).forEach((key) => node.setAttribute(key, attrs[key]));
    if (text != null) node.textContent = text;
    return node;
  };

  const pointsOf = (data) =>
    (data.points || []).filter((point) => typeof point.value === 'number' && isFinite(point.value));

  const sentence = (data, point) => `${point.label}: ${point.display} ${data.unit}`.trim();

  const load = (src) => {
    if (!cache.has(src)) {
      cache.set(
        src,
        fetch(src, { credentials: 'same-origin' })
          .then((res) => {
            if (!res.ok) throw new Error(`${src} answered ${res.status}`);
            return res.json();
          })
          .catch(() => null),
      );
    }
    return cache.get(src);
  };

  function draw(fig, data, enter) {
    const plot = fig.querySelector('[data-pc-plot]');
    const read = fig.querySelector('[data-pc-read]');
    if (!plot || !read) return false;
    const points = pointsOf(data);
    if (points.length < 2) return false;

    const width = Math.floor(plot.clientWidth);
    if (width < 220) return false; // not laid out yet; the resize observer retries

    const height = width < 460 ? 168 : 196;
    const pad = { top: 34, right: 12, bottom: 34, left: 12 };
    const innerW = width - pad.left - pad.right;
    const innerH = height - pad.top - pad.bottom;
    const line = data.kind === 'line';
    const values = points.map((point) => point.value);
    const max = Math.max(...values);
    const min = Math.min(...values);
    const floor = line ? min - (max - min || 1) * 0.35 : 0;
    const ceiling = max + (max - floor) * 0.12;
    const y = (value) => pad.top + innerH - ((value - floor) / (ceiling - floor)) * innerH;
    const slot = innerW / points.length;
    const steps = points.length > 1 ? innerW / (points.length - 1) : 0;
    const centre = (i) => (line ? pad.left + i * steps : pad.left + slot * (i + 0.5));
    const barW = Math.max(5, Math.min(30, slot * 0.6));

    const svg = el('svg', {
      class: 'pc-svg',
      viewBox: `0 0 ${width} ${height}`,
      width,
      height,
      role: 'img',
      'aria-label': `${data.question} ${points.length} readings, from ${points[0].display} ${data.unit} on ${points[0].label} to ${points[points.length - 1].display} ${data.unit} on ${points[points.length - 1].label}. The values are in the table below.`,
    });

    // Baseline and one quiet top rule: enough to read a height, not a grid.
    svg.appendChild(el('line', { class: 'pc-rule', x1: pad.left, x2: width - pad.right, y1: y(floor), y2: y(floor) }));
    svg.appendChild(el('line', { class: 'pc-rule pc-rule-soft', x1: pad.left, x2: width - pad.right, y1: Math.round(pad.top), y2: Math.round(pad.top) }));

    const bars = [];
    if (line) {
      const path = points.map((point, i) => `${i ? 'L' : 'M'}${centre(i).toFixed(1)} ${y(point.value).toFixed(1)}`).join(' ');
      svg.appendChild(el('path', { class: 'pc-line', d: path }));
      points.forEach((point, i) => {
        svg.appendChild(el('circle', { class: 'pc-dot', cx: centre(i).toFixed(1), cy: y(point.value).toFixed(1), r: 3.5 }));
      });
    } else {
      points.forEach((point, i) => {
        const top = y(point.value);
        const bar = el('rect', {
          class: 'pc-bar',
          x: (centre(i) - barW / 2).toFixed(1),
          y: top.toFixed(1),
          width: barW.toFixed(1),
          height: Math.max(1, y(floor) - top).toFixed(1),
          rx: 2,
        });
        bars.push(bar);
        svg.appendChild(bar);
      });
    }

    // One cursor for hover, tap and the keyboard: a rule, a marker, a value.
    const cross = el('line', {
      class: 'pc-cross',
      y1: pad.top - 6,
      y2: y(floor),
      x1: 0,
      x2: 0,
    });
    cross.style.display = 'none';
    svg.appendChild(cross);
    const marker = el('circle', { class: 'pc-marker', r: 4.5, cx: 0, cy: 0 });
    marker.style.display = 'none';
    svg.appendChild(marker);
    const value = el('text', { class: 'pc-value', x: 0, y: 20, 'text-anchor': 'middle' });
    value.style.display = 'none';
    svg.appendChild(value);

    // Axis labels: the ends always, and a middle label only when it clears
    // the ends and every label already placed.
    const edge = !line && width < 460;
    const boxes = [];
    const addLabel = (point, i) => {
      const last = i === points.length - 1;
      const anchor = i === 0 ? 'start' : last ? 'end' : 'middle';
      const x = i === 0 ? (edge ? 2 : pad.left) : last ? (edge ? width - 2 : width - pad.right) : centre(i);
      const text = el('text', { class: 'pc-axis', x: x.toFixed(1), y: height - 10, 'text-anchor': anchor }, point.label);
      svg.appendChild(text);
      const w = text.getComputedTextLength() || point.label.length * 7;
      const left = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
      const box = { left, right: left + w };
      if (i !== 0 && !last && boxes.some((b) => box.left < b.right + 6 && box.right > b.left - 6)) {
        text.remove();
        return;
      }
      boxes.push(box);
    };
    if (points.length) addLabel(points[0], 0);
    if (points.length > 1) addLabel(points[points.length - 1], points.length - 1);
    const room = Math.max(2, Math.floor(innerW / 52));
    const every = Math.ceil(points.length / room);
    points.forEach((point, i) => {
      if (i === 0 || i === points.length - 1) return;
      if (i % every !== 0) return;
      if (points.length - 1 - i < every) return; // no crowd at the end
      addLabel(point, i);
    });

    // The hit area is the whole plot, so a tap anywhere answers.
    const hit = el('rect', {
      class: 'pc-hit',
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
      const top = y(point.value);

      cross.style.display = '';
      cross.setAttribute('x1', x.toFixed(1));
      cross.setAttribute('x2', x.toFixed(1));
      if (line) {
        marker.style.display = '';
        marker.setAttribute('cx', x.toFixed(1));
        marker.setAttribute('cy', top.toFixed(1));
      } else {
        marker.style.display = 'none';
      }
      value.style.display = '';
      value.setAttribute('x', Math.min(Math.max(x, 32), width - 32).toFixed(1));
      value.setAttribute('y', String(Math.max(16, top - 10)));
      value.textContent = point.display;

      bars.forEach((bar, i) => bar.classList.toggle('is-on', i === at));
      read.textContent = sentence(data, point);
    }

    function rest() {
      cross.style.display = 'none';
      marker.style.display = 'none';
      value.style.display = 'none';
      bars.forEach((bar) => bar.classList.remove('is-on'));
      read.textContent = `${data.read || 'Latest · '}${sentence(data, points[points.length - 1])}`;
    }

    const indexAt = (clientX) => {
      const box = svg.getBoundingClientRect();
      const scale = width / box.width;
      const x = (clientX - box.left) * scale;
      if (line) return Math.round((x - pad.left) / (steps || 1));
      return Math.floor((x - pad.left) / slot);
    };

    hit.addEventListener('pointermove', (event) => show(indexAt(event.clientX)));
    // A tap shows the value and keeps it: a finger cannot hover, and a value
    // that disappears when the finger lifts is not an answer. Mouse-out goes
    // back to the latest reading, and focus is never taken by a pointer, so the
    // focus ring stays a sign that someone is using the keyboard.
    hit.addEventListener('pointerdown', (event) => {
      show(indexAt(event.clientX));
    });
    hit.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'touch') return;
      if (document.activeElement !== plot) rest();
    });

    plot.addEventListener('keydown', (event) => {
      const keys = {
        ArrowRight: at + 1,
        ArrowLeft: at - 1,
        Home: 0,
        End: points.length - 1,
      };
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

    plot.textContent = '';
    plot.appendChild(svg);
    plot.setAttribute('tabindex', '0');
    plot.setAttribute('role', 'group');
    plot.setAttribute('aria-label', `${data.question} Use the left and right arrow keys to read each value.`);
    fig.classList.toggle('pc-enter', !!enter);
    fig.dataset.chartReady = '1';
    rest();
    return true;
  }

  function begin(fig) {
    if (fig.dataset.chartStart) return;
    fig.dataset.chartStart = '1';
    const src = fig.getAttribute('data-chart');
    load(src).then((data) => {
      const plot = fig.querySelector('[data-pc-plot]');
      if (!data) { // the table is the whole series
        plot.hidden = true;
        return;
      }
      let entered = false;
      const attempt = () => {
        if (!draw(fig, data, !entered)) return false;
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
        /* Seeded with the current width so the watcher's first callback is
           the frame it already drew, not a redraw that would drop .pc-enter. */
        let width = Math.floor(plot.clientWidth);
        const watcher = new ResizeObserver(() => {
          const next = Math.floor(plot.clientWidth);
          if (!next || Math.abs(next - width) < 12) return;
          width = next;
          draw(fig, data, false);
        });
        watcher.observe(plot);
      }
    });
  }

  if ('IntersectionObserver' in window) {
    const seen = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          seen.unobserve(entry.target);
          begin(entry.target);
        });
      },
      { rootMargin: '280px 0px' },
    );
    figures.forEach((fig) => seen.observe(fig));
  } else {
    figures.forEach(begin);
  }
})();
