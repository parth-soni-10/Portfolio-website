#!/usr/bin/env node
/**
 * Build the one-page-per-section CV at /cv.pdf from the site's own data.
 *
 *   node tools/build-cv.mjs            write cv.pdf
 *   node tools/build-cv.mjs --check    verify the committed PDF matches, exit 1 if not
 *
 * The PDF carries real text, not a picture of text: it is written here, in the
 * PDF format, with the two standard Helvetica faces every reader already has,
 * so a recruiter can select a line, copy a link and search the file. Nothing is
 * rendered through a browser, so the same bytes come out on a laptop, in CI, or
 * on a machine with no Chrome installed - which is why this is Node and not the
 * PowerShell print step that produces parth-soni-resume.pdf.
 *
 * What it does not type by hand: the project list, the order, the stack tags and
 * the links come from the #projects panels in index.html through
 * build-projects.mjs, and each project's one-line figure is the headline of its
 * chart data file. Publish a new project or move a figure and the CV follows on
 * the next run; `--check` (CI) fails when the committed PDF has drifted.
 *
 * Facts that are not in a data file - the two roles, the two degrees, the skill
 * groups and the certificates - are written below, once, from the same text the
 * site and the resume carry. They are not derived, so a change there is a change
 * here too; the check cannot catch a fact left behind, only the figures.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { buildAll } from './build-projects.mjs';

const ROOT = new URL('..', import.meta.url);
const SITE = 'https://parth-portfolio-wb.pages.dev';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/* ------------------------------------------------------------------ content */

const NAME = 'Parth Shirish Soni';
const ROLE = 'Data Analyst';
const CONTACT = [
  [
    ['Dublin, Ireland', null],
    ['soni.soni.parth@gmail.com', 'mailto:soni.soni.parth@gmail.com'],
    ['parth-portfolio-wb.pages.dev', SITE],
  ],
  [
    ['linkedin.com/in/parth-soni-1a6025191', 'https://www.linkedin.com/in/parth-soni-1a6025191/'],
    ['github.com/parth-soni-10', 'https://github.com/parth-soni-10'],
  ],
];

const PROFILE =
  'MSc Computer Science graduate and data analyst who turns messy public data into figures a reader can check. ' +
  'I build the whole path: scrape or collect the source, clean and model it in SQL and Python, then publish a dashboard or report with the source beside every number.';

const EXPERIENCE = [
  {
    role: 'Inventory Analyst Intern',
    company: 'ANKO (KAS Services)',
    where: 'Bengaluru, India',
    when: 'Nov 2023 - May 2024',
    points: [
      'Kept product availability at 95% for a new division carrying about AUD 1.8M in weekly revenue, through demand forecasting, inventory planning and real-time stock monitoring.',
      'Sized a 15% inventory increase with cross-functional teams so peak periods (Mother\x27s Day, Anzac Day, Christmas) did not stock out.',
      'Ran shrinkage analysis across the portfolio; the corrective actions that followed cut shrinkage by 7%.',
    ],
  },
  {
    role: 'Technical Writer Intern',
    company: 'Nokia',
    where: 'Bengaluru, India',
    when: 'Feb 2023 - Aug 2023',
    points: [
      'Redesigned 70+ product documents during a rebrand and wrote three user manuals with R&D, with diagrams and infographics for complex technical material.',
    ],
  },
];

const EDUCATION = [
  { title: 'MSc Computer Science (Negotiated Learning)', school: 'University College Dublin, Ireland', when: '2025 - 2026', detail: 'Data analytics, machine learning, Python, SQL, Power BI' },
  { title: 'B.Tech Computer Science & Engineering', school: 'Dayananda Sagar University, Bengaluru', when: '2019 - 2023', detail: 'CGPA 8.15' },
];

const SKILLS = [
  ['Analysis', 'SQL, Python, pandas, NumPy, Excel, EDA'],
  ['BI and visualisation', 'Power BI, Tableau, Chart.js, dashboards'],
  ['Data tools', 'Cloudflare Workers and D1, GitHub Actions, APIs'],
  ['Other', 'Snowflake, statistics, technical documentation'],
];

const CERTIFICATES =
  'Microsoft Power BI Data Analyst - Google Data Analytics - Meta Data Analyst - IBM Data Analyst - British Airways Data Science Job Simulation';

/* -------------------------------------------------------------- pdf writing */

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 46;
const INK = [0.13, 0.13, 0.12];
const ACCENT = [0.72, 0.28, 0.01];
const MUTED = [0.38, 0.38, 0.35];
const LINK = [0.03, 0.32, 0.62];

/** Helvetica and Helvetica-Bold advance widths, per 1000 units, for ASCII. */
const WIDTHS = {
  regular: [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
    667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722,
    667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333,
    556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333,
    500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584],
  bold: [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975,
    722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722,
    667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333,
    556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389,
    556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584],
};

/** Characters outside ASCII that WinAnsi has a byte for. */
const WINANSI = { '\u2014': 0x97, '\u2013': 0x96, '\u2019': 0x92, '\u2018': 0x91, '\u201c': 0x93, '\u201d': 0x94, '\u00b7': 0xb7, '\u2022': 0x95, '\u2026': 0x85, '\u00d7': 0xd7, '\u20ac': 0x80, '\u00a0': 0x20 };

/** The five entities a panel title or tag carries, decoded for print. */
const entities = (text) =>
  String(text)
    .replace(/&amp;/g, '&')
    .replace(/&mdash;/g, '\u2014')
    .replace(/&ndash;/g, '\u2013')
    .replace(/&rsquo;/g, '\u2019')
    .replace(/&hellip;/g, '\u2026')
    .replace(/&bull;/g, '\u2022')
    .replace(/&times;/g, '\u00d7')
    .replace(/<[^>]+>/g, '');

/** A string as PDF text: WinAnsi bytes, with ( ) \ escaped. */
function pdfText(text) {
  let out = '';
  for (const ch of String(text)) {
    const code = ch.codePointAt(0);
    if (code < 32) continue;
    if (code < 127) out += ch === '(' || ch === ')' || ch === '\\' ? '\\' + ch : ch;
    else out += String.fromCharCode(WINANSI[ch] ?? 63);
  }
  return out;
}

/** Width of a string in points, at a size, in a face. */
function widthOf(text, size, bold = false) {
  const table = bold ? WIDTHS.bold : WIDTHS.regular;
  let units = 0;
  for (const ch of String(text)) {
    const code = ch.codePointAt(0);
    units += code >= 32 && code <= 126 ? table[code - 32] : 556;
  }
  return (units / 1000) * size;
}

/** Break a string into lines that fit `maxWidth`. */
function wrap(text, maxWidth, size, bold = false) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (widthOf(next, size, bold) > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * A PDF document under construction: pages, their text commands and their link
 * annotations. Nothing here knows about the CV - it knows about a page, a
 * cursor, and how to say a string at a size.
 */
function document() {
  const pages = [{ ops: [], links: [] }];
  let page = pages[0];
  let y = PAGE_H - MARGIN;

  const api = {
    get y() {
      return y;
    },
    set y(value) {
      y = value;
    },
    page() {
      return page;
    },
    newPage() {
      page = { ops: [], links: [] };
      pages.push(page);
      y = PAGE_H - MARGIN;
    },
    /** Start a new page when `height` would run into the bottom margin. */
    ensure(height) {
      if (y - height < MARGIN) api.newPage();
    },
    text(value, { size = 9.5, bold = false, x = MARGIN, color = INK, url = null } = {}) {
      const font = bold ? '/F2' : '/F1';
      page.ops.push(
        `BT ${color.map((c) => c.toFixed(3)).join(' ')} rg ${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${pdfText(value)}) Tj ET`,
      );
      if (url) {
        page.links.push({ x1: x, y1: y - 2.5, x2: x + widthOf(value, size, bold), y2: y + size - 2, url });
      }
      return widthOf(value, size, bold);
    },
    /** A word-wrapped paragraph; returns the height it used. */
    paragraph(value, { size = 9.5, bold = false, leading = 1.32, color = INK, x = MARGIN, width = PAGE_W - MARGIN * 2, url = null } = {}) {
      const step = size * leading;
      const lines = wrap(value, width, size, bold);
      for (const line of lines) {
        api.ensure(step);
        api.text(line, { size, bold, x, color, url });
        y -= step;
      }
      return lines.length * step;
    },
    rule(color = [0.85, 0.84, 0.8], gap = 6) {
      api.ensure(gap + 2);
      y -= gap;
      page.ops.push(`0.6 w ${color.map((c) => c.toFixed(3)).join(' ')} RG ${MARGIN} ${y.toFixed(2)} m ${(PAGE_W - MARGIN).toFixed(2)} ${y.toFixed(2)} l S`);
      y -= gap;
    },
    /** A small orange heading with a hairline under it. */
    heading(value) {
      api.ensure(26);
      y -= 4;
      const size = 8.5;
      page.ops.push(`0 0 0 rg /F2 ${size} Tf 1 0 0 1 ${MARGIN} ${y.toFixed(2)} Tm (${pdfText(value.toUpperCase())}) Tj ET`);
      // The colour has to be set before the text operator, not as a separate
      // state, so the heading is drawn a second time with the accent colour
      // underneath and this pass only measures it.
      page.ops.pop();
      page.ops.push(`BT ${ACCENT.map((c) => c.toFixed(3)).join(' ')} rg /F2 ${size} Tf 1 0 0 1 ${MARGIN} ${y.toFixed(2)} Tm (${pdfText(value.toUpperCase())}) Tj ET`);
      y -= 5;
      page.ops.push(`0.7 w ${ACCENT.map((c) => c.toFixed(3)).join(' ')} RG ${MARGIN} ${y.toFixed(2)} m ${(PAGE_W - MARGIN).toFixed(2)} ${y.toFixed(2)} l S`);
      y -= 8;
    },
    toBuffer() {
      return pdfBytes(pages);
    },
    pageCount() {
      return pages.length;
    },
  };
  return api;
}

/** Serialise the pages to a PDF file, with a cross-reference table. */
function pdfBytes(pages) {
  const objects = [];
  const add = (body) => {
    objects.push(body);
    return objects.length; // 1-based object number
  };

  // 1 catalog, 2 pages tree, then per page: page object, content stream.
  const catalogId = add('');
  const pagesId = add('');
  const fontRegular = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fontBold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  const kids = [];
  for (const page of pages) {
    const content = page.ops.join('\n');
    const streamId = add(`<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`);
    const annots = page.links.length
      ? ` /Annots [${page.links
          .map(
            (link) =>
              `${add(
                `<< /Type /Annot /Subtype /Link /Rect [${link.x1.toFixed(2)} ${link.y1.toFixed(2)} ${link.x2.toFixed(2)} ${link.y2.toFixed(2)}] /Border [0 0 0] /A << /S /URI /URI (${pdfText(link.url)}) >> >>`,
              )} 0 R`,
          )
          .join(' ')}]`
      : '';
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> /Contents ${streamId} 0 R${annots} >>`));
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((id) => `${id} 0 R`).join(' ')}] /Count ${kids.length} >>`;

  let file = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(file, 'latin1'));
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(file, 'latin1');
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) file += `${String(offset).padStart(10, '0')} 00000 n \n`;
  file += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(file, 'latin1');
}

/* -------------------------------------------------------------------- build */

/** The live link for a project: its own site when it has one, else its repo. */
function liveLink(project) {
  const outward = project.links.filter((link) => /^https:\/\//.test(link.href));
  const site = outward.find((link) => !link.href.startsWith('https://github.com/'));
  return (site || outward[0])?.href ?? null;
}

export const buildCv = async () => {
  const { projects } = await buildAll();
  const doc = document();

  /* ---- page 1: who, what he has done, where he studied */
  doc.text(NAME, { size: 21, bold: true });
  doc.y -= 15;
  doc.text(ROLE, { size: 11.5, bold: true, color: ACCENT });
  doc.y -= 14;

  const lineSize = 8.2;
  for (const row of CONTACT) {
    let x = MARGIN;
    for (const [label, url] of row) {
      if (x > MARGIN) {
        doc.text('\u00b7', { size: lineSize, x, color: MUTED });
        x += 9;
      }
      doc.text(label, { size: lineSize, x, color: url ? LINK : MUTED, url });
      x += widthOf(label, lineSize) + 6;
    }
    doc.y -= 10.5;
  }
  doc.y -= 4;
  doc.rule(ACCENT, 2);

  doc.paragraph(PROFILE, { size: 9.5 });

  doc.heading('Experience');
  for (const job of EXPERIENCE) {
    doc.ensure(40);
    doc.text(`${job.role} - ${job.company}`, { size: 10, bold: true });
    doc.text(`${job.when}  ${job.where}`, { size: 8.2, color: MUTED, x: PAGE_W - MARGIN - widthOf(`${job.when}  ${job.where}`, 8.2) });
    doc.y -= 12.5;
    for (const point of job.points) {
      doc.text('\u2022', { size: 9.2, x: MARGIN + 6, color: ACCENT });
      doc.paragraph(point, { size: 9.2, x: MARGIN + 16, width: PAGE_W - MARGIN * 2 - 16 });
    }
    doc.y -= 4;
  }

  doc.heading('Education');
  for (const school of EDUCATION) {
    doc.ensure(26);
    doc.text(school.title, { size: 10, bold: true });
    doc.text(school.when, { size: 8.2, color: MUTED, x: PAGE_W - MARGIN - widthOf(school.when, 8.2) });
    doc.y -= 12;
    doc.text(`${school.school} - ${school.detail}`, { size: 8.8, color: MUTED });
    doc.y -= 13;
  }

  doc.heading('Technical skills');
  for (const [group, list] of SKILLS) {
    doc.text(`${group}: `, { size: 9.2, bold: true });
    doc.text(list, { size: 9.2, x: MARGIN + widthOf(`${group}: `, 9.2, true) });
    doc.y -= 12;
  }

  doc.heading('Certifications');
  doc.paragraph(CERTIFICATES, { size: 9 });

  /* ---- the projects, each with the figure that proves it. The list flows on
     from page 1 rather than jumping to a fresh page, so neither page is left
     half empty - a two-page CV that ends on a quarter page reads as padding. */
  doc.heading('Selected projects');
  /* The newest figure read date, taken from the data files below. It is the
     date the footer carries instead of the clock: a build is what turns
     data/projects/ into this PDF, so a clock-stamped file would make `--check`
     fail every day without a single fact having changed. */
  let newestRead = '';
  for (const project of projects) {
    const chart = JSON.parse(await readFile(new URL(`data/projects/${project.slug}.json`, ROOT), 'utf8'));
    if (chart.readOn > newestRead) newestRead = chart.readOn;
    const link = liveLink(project);
    // One project is one block: its title, its figure, its stack and its link
    // stay together, so a page break never leaves a link on the next page.
    const labelLines = wrap(chart.headline.label, PAGE_W - MARGIN * 2, 8.6).length;
    doc.ensure(16 + labelLines * 11.35 + 27);
    doc.text(entities(project.title), { size: 9.8, bold: true });
    doc.text(chart.headline.value, { size: 9.8, bold: true, x: PAGE_W - MARGIN - widthOf(chart.headline.value, 9.8), color: ACCENT });
    doc.y -= 11.5;
    doc.paragraph(chart.headline.label, { size: 8.6, color: MUTED });
    const stack = project.tags.map((tag) => entities(tag)).join(', ');
    doc.text(stack, { size: 8.2, color: MUTED });
    doc.y -= 10.5;
    const url = link || `${SITE}/projects/${project.slug}/`;
    doc.ensure(14);
    doc.text(url.replace(/^https:\/\//, '').replace(/\/$/, ''), { size: 8.2, color: LINK, url });
    doc.y -= 12;
  }

  doc.y -= 6;
  doc.rule();
  doc.text(`Portfolio and live links: ${SITE.replace('https://', '')}`, { size: 8.2, color: MUTED });
  doc.y -= 10;
  const built = newestRead.split('-').map(Number);
  doc.text(`Figures read on ${built[2]} ${MONTHS[built[1] - 1]} ${built[0]}.`, { size: 7.8, color: MUTED });

  return doc.toBuffer();
};

const main = async () => {
  const check = process.argv.includes('--check');
  const bytes = await buildCv();
  const path = new URL('cv.pdf', ROOT);
  if (bytes === null) return;
  if (check) {
    let onDisk = null;
    try {
      onDisk = await readFile(path);
    } catch {
      /* missing is a drift too */
    }
    if (!onDisk || !onDisk.equals(bytes)) {
      console.error('cv.pdf is out of date - run node tools/build-cv.mjs');
      process.exit(1);
    }
    console.log(`cv.pdf OK (${bytes.length} bytes)`);
    return;
  }
  await writeFile(path, bytes);
  console.log(`wrote cv.pdf (${bytes.length} bytes)`);
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await main();
}
