/**
 * The chart data and figure of a project page.
 *
 * Every project page carries one small figure drawn from its own file in
 * data/projects/. loadChart() validates that file once for the page, the proof
 * sheet and the CV; chartSection() renders the question, the headline figure, a
 * table of every value and the source line, so the page reads with no script and
 * the table cannot disagree with the drawing.
 */
import { readIfExists } from './file-text.mjs';
import { readableDate } from './site-meta.mjs';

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
export const chartSection = (chart) => {
  const open = `        <figure class="pc" data-chart="/data/projects/${chart.slug}.json">
          <figcaption>
            <h3 class="pc-question" id="project-chart-question">${chart.question}</h3>
            <p class="pc-headline"><b>${chart.headline.value}</b> ${chart.headline.label}</p>
          </figcaption>
`;
  const source = chart.sourceUrl
    ? `<a href="${chart.sourceUrl}" rel="noopener">${chart.source}</a>`
    : chart.source;
  const tail = `          <p class="pc-source">Source: ${source} Read ${readableDate(chart.readOn)}.</p>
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
