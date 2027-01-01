/**
 * Render one project page.
 *
 * The page reads in one order - the problem, what was built, the figure, the
 * stack, the live link, what it does not do - and every fact comes from the
 * panel record, the page copy in project-copy.mjs and its chart; nothing here
 * retypes a project. The CSP and referrer are the strings build-projects.mjs
 * copied out of index.html, and the class names the page writes come from
 * site-contracts.js.
 */
import { SITE, YEAR, mailto, AUTHOR, SITE_NAME, OG_IMAGE_ALT } from './site-meta.mjs';
import { PROJECT_META, PAGE_PUBLISHED, CASE_STUDIES, SCREENSHOTS } from './project-copy.mjs';
import { chartSection } from './project-charts.mjs';
import contracts from '../site-contracts.js';
import { readVersion, versionHtml } from './asset-version.mjs';

const PANEL = contracts.panelClasses;

const decode = (text) =>
  text
    .replace(/<[^>]+>/g, ' ')
    .replace(/&mdash;/g, '-')
    .replace(/&ndash;/g, '–')
    .replace(/&rsquo;|&#8217;/g, '’')
    .replace(/&lsquo;|&#8216;/g, '‘')
    .replace(/&ldquo;|&#8220;/g, '“')
    .replace(/&rdquo;|&#8221;/g, '”')
    .replace(/&hellip;/g, '…')
    .replace(/&times;/g, '×')
    .replace(/&bull;/g, '•')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Fallback for a project without hand-written search copy. Prefer the first
 * complete sentence; otherwise stop at a clause boundary. Never return a bare
 * prefix such as "(New" or "healthy or" just because it fits the byte budget.
 */
const summarise = (text, limit = 158) => {
  if (text.length <= limit) return text;
  const sentence = text.slice(0, limit + 1).match(/^(.{80,}?[.!?])(?:\s|$)/);
  if (sentence) return sentence[1];
  const cut = text.slice(0, limit);
  const clause = Math.max(cut.lastIndexOf(','), cut.lastIndexOf(';'), cut.lastIndexOf(' — '));
  const space = cut.lastIndexOf(' ');
  const boundary = clause >= 80 ? clause : space > 80 ? space : limit;
  return `${cut.slice(0, boundary).replace(/[ ,.;:—-]+$/, '')}…`;
};

const escapeAttr = (text) => text.replace(/&(?![a-z#0-9]+;)/gi, '&amp;').replace(/"/g, '&quot;');

const header = () => `  <header id="site-header">
    <div class="header-blur" aria-hidden="true"><span></span><span></span><span></span></div>
    <div class="header-inner">
      <a class="logo-box" href="/">PARTH SONI<sup>Portfolio</sup></a>
      <nav aria-label="Main navigation">
        <a href="/#about">About</a>
        <a href="/#experience">Experience</a>
        <a href="/#projects">Projects</a>
        <a href="/#skills">Skills</a>
        <a href="/#certificates">Certificates</a>
        <a href="/#contact">Get In Touch</a>
      </nav>
      <button class="theme-toggle" id="themeToggle" type="button" aria-label="Dark theme" aria-pressed="false">
        <svg class="icon theme-icon theme-icon-moon" aria-hidden="true" focusable="false" viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>
        <svg class="icon theme-icon theme-icon-sun" aria-hidden="true" focusable="false" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.2"/><path d="M11 1.5h2V5h-2zM11 19h2v3.5h-2zM1.5 11H5v2H1.5zM19 11h3.5v2H19zM4.4 5.8l1.4-1.4 2.5 2.5-1.4 1.4zM15.7 17l1.4-1.4 2.5 2.5-1.4 1.4zM4.4 18.2l2.5-2.5 1.4 1.4-2.5 2.5zM15.7 7l2.5-2.5 1.4 1.4-2.5 2.5z"/></svg>
      </button>
      <button class="menu-toggle" id="menuToggle" aria-label="Toggle menu" aria-controls="mobileNav" aria-expanded="false"><svg class="menu-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24"><path d="M4 6h16v2H4zM4 11h16v2H4zM4 16h16v2H4z"/></svg></button>
    </div>
  </header>

  <nav class="mobile-nav" id="mobileNav" aria-label="Mobile navigation">
    <a href="/#about" class="mobile-link">About</a>
    <a href="/#experience" class="mobile-link">Experience</a>
    <a href="/#projects" class="mobile-link">Projects</a>
    <a href="/#skills" class="mobile-link">Skills</a>
    <a href="/#certificates" class="mobile-link">Certificates</a>
    <a href="/#contact" class="mobile-link">Get In Touch</a>
  </nav>
`;

export const page = ({ project, previous, next, csp, referrer, chart }) => {
  const url = `${SITE}/projects/${project.slug}/`;
  const title = `${project.title} | Parth Soni`;
  const meta = PROJECT_META[project.slug];
  if (!meta) throw new Error(`no PROJECT_META entry for ${project.slug}`);
  if (!CASE_STUDIES[project.slug]) throw new Error(`no CASE_STUDIES entry for ${project.slug}`);
  // Only a SoftwareApplication reads these two, so a CreativeWork that carried
  // them would lose them without a word. Say so instead of dropping them.
  if (meta.type !== 'SoftwareApplication' && (meta.category || meta.operatingSystem)) {
    throw new Error(`${project.slug}: a ${meta.type} does not publish category or operatingSystem — remove them`);
  }
  const summaryText = meta.description || summarise(decode(project.description));
  const summary = escapeAttr(summaryText);
  const ogTitle = escapeAttr(`${decode(project.title)} - Parth Soni`);
  const image = project.media?.src
    ? `${SITE}/og-${project.slug}.jpg`
    : `${SITE}/og-card.png`;
  const imageType = image.endsWith('.png') ? 'png' : 'jpeg';
  const imageAlt = escapeAttr(project.media?.alt || OG_IMAGE_ALT);
  const workId = `${url}#work`;
  const webpageId = `${url}#webpage`;
  const outwardUrls = project.links
    .map((link) => link.href)
    .filter((href) => /^https:\/\//.test(href) && !href.startsWith('https://medium.com/@'));
  const repository = project.links.find((link) => link.href.startsWith('https://github.com/'))?.href;
  const work = {
    '@type': meta.type,
    '@id': workId,
    name: decode(project.title),
    description: summaryText,
    url: outwardUrls[0] ?? url,
    image,
    author: { '@id': `${SITE}/#parth-soni` },
    isPartOf: { '@id': `${SITE}/#website` },
    mainEntityOfPage: { '@id': webpageId },
    datePublished: PAGE_PUBLISHED,
    dateModified: meta.modified,
    inLanguage: 'en-IE',
    keywords: project.tags.map(decode).join(', '),
    ...(outwardUrls.length ? { sameAs: outwardUrls } : {}),
    ...(meta.type === 'SoftwareApplication'
      ? {
          applicationCategory: meta.category,
          operatingSystem: meta.operatingSystem,
          ...(repository ? { codeRepository: repository } : {}),
        }
      : {}),
  };
  const structuredData = JSON.stringify(
    {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          '@id': webpageId,
          url,
          name: decode(project.title),
          description: summaryText,
          inLanguage: 'en-IE',
          isPartOf: { '@id': `${SITE}/#website` },
          about: { '@id': workId },
          breadcrumb: { '@id': `${url}#breadcrumb` },
          primaryImageOfPage: { '@type': 'ImageObject', url: image, width: 1200, height: 630 },
          datePublished: PAGE_PUBLISHED,
          dateModified: meta.modified,
        },
        work,
        {
          '@type': 'BreadcrumbList',
          '@id': `${url}#breadcrumb`,
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
            { '@type': 'ListItem', position: 2, name: 'Projects', item: `${SITE}/#projects` },
            { '@type': 'ListItem', position: 3, name: decode(project.title), item: url },
          ],
        },
      ],
    },
    null,
    2,
  ).replace(/</g, '\\u003c');
  const media = project.media
    ? `      <div class="pp-media">
        <picture>
${project.media.srcset
    ? `          <source srcset="${project.media.srcset}"${project.media.sizes ? ` sizes="${project.media.sizes}"` : ''} type="image/webp" />
`
    : ''}          <img src="/${project.media.src}" alt="${escapeAttr(project.media.alt)}" width="${project.media.width}" height="${project.media.height}" loading="lazy" decoding="async" />
        </picture>
      </div>
`
    : '';

  // The panel links to this very page; a page linking to itself is noise.
  const outward = project.links.filter((link) => link.href !== `/projects/${project.slug}/`);
  const links = outward.length
    ? `      <div class="pp-links">
${outward
  .map(
    (link) =>
      `        <a class="${PANEL.link}" href="${link.href}"${link.attrs ? link.attrs : ''}>${link.label}</a>`,
  )
  .join('\n')}
      </div>
`
    : '';

  const study = CASE_STUDIES[project.slug];
  const gallery = SCREENSHOTS[project.slug];
  const shots = Array.isArray(gallery) ? gallery : gallery?.shots ?? [];
  const wideShots = !Array.isArray(gallery) && gallery?.layout === 'wide';
  const shotsHtml = shots.length
    ? `\n        <div class="pp-shots${wideShots ? ' pp-shots-wide' : ''}" role="group" aria-label="${escapeAttr(`${project.title} app screens`)}">\n${shots
        .map(
          (shot) =>
            `          <figure class="pp-shot">\n            <picture class="pp-shot-pic">\n              <source type="image/webp" srcset="/${shot.base}.webp" />\n              <img src="/${shot.base}.png" alt="${escapeAttr(shot.alt)}" width="${shot.width ?? 360}" height="${shot.height ?? 800}" loading="lazy" decoding="async" />\n            </picture>\n            <figcaption>${escapeAttr(shot.caption)}</figcaption>\n          </figure>`,
        )
        .join('\n')}\n        </div>`
    : '';
  const chartHtml = chartSection(chart);
  /* Every page reads in one order: the problem, what was built, the figure, the
     stack, the live link, and what the project does not do. The six names are
     the same on every project page so a reader who has seen one can skip to the
     part they want on the next. */
  const live = links || '      <p>No public link is published for this project.</p>\n';
  const caseHtml = `      <section class="pp-case" aria-label="The problem">
        <h2>The problem</h2>
        <p>${study.question}</p>
      </section>
      <section class="pp-case" aria-label="What I built">
        <h2>What I built</h2>
        <p>${study.contribution}</p>
        <p>${study.method}</p>${shotsHtml}
      </section>
      <section class="pp-case" aria-label="The figure">
        <h2>The figure</h2>
        <div class="pp-chart-wrap">
${chartHtml}        </div>
        <p>${study.evidence}</p>
      </section>
      <section class="pp-case" aria-label="The stack">
        <h2>The stack</h2>
        <div class="pp-tags">
${project.tags.map((tag) => `          <span class="${PANEL.tag}">${tag}</span>`).join('\n')}
        </div>
      </section>
      <section class="pp-case" aria-label="The live link">
        <h2>The live link</h2>
${live}      </section>
      <section class="pp-case" aria-label="What it does not do">
        <h2>What it does not do</h2>
        <p>${study.limitations}</p>
      </section>
`;

  const navLink = (item, direction) =>
    `        <a class="pp-nav-link${direction === 'next' ? ' pp-nav-next' : ''}" href="/projects/${item.slug}/" rel="${direction}">
          <span class="pp-nav-kicker">${direction === 'next' ? 'Next project &rarr;' : '&larr; Previous project'}</span>
          <span class="pp-nav-title">${item.title}</span>
        </a>`;

  return versionHtml(`<!DOCTYPE html>
<html lang="en-IE">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />

  <!-- GENERATED FILE - do not edit by hand.
       tools/build-projects.mjs writes this page from the #projects panel for
       "${project.title}" in index.html, so the page and the panel cannot disagree.
       Edit the panel (or the slug table in the tool), then run:
         node tools/build-projects.mjs
       The CSP below is copied from index.html; _headers carries the full policy
       for every path, so these pages need no second declaration there. -->

  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="referrer" content="${referrer}" />
  <meta name="description" content="${summary}" />
  <meta name="author" content="${AUTHOR}" />
  <link rel="canonical" href="${url}" />
  <meta name="theme-color" content="#f6f5f1" />
  <meta property="og:type" content="article" />
  <meta property="og:locale" content="en_IE" />
  <meta property="og:site_name" content="${SITE_NAME}" />
  <meta property="og:title" content="${ogTitle}" />
  <meta property="og:description" content="${summary}" />
  <meta property="og:url" content="${url}" />
  <meta property="og:image" content="${image}" />
  <meta property="og:image:type" content="image/${imageType}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${imageAlt}" />
  <meta property="article:published_time" content="${PAGE_PUBLISHED}" />
  <meta property="article:modified_time" content="${meta.modified}" />
  <meta property="article:author" content="${SITE}/#parth-soni" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${ogTitle}" />
  <meta name="twitter:description" content="${summary}" />
  <meta name="twitter:image" content="${image}" />
  <meta name="twitter:image:alt" content="${imageAlt}" />
  <title>${title}</title>
  <script type="application/ld+json">
${structuredData}
  </script>
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="icon" href="/favicon.ico" sizes="any" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <link rel="manifest" href="/site.webmanifest" />
  <link rel="preload" href="/fonts/dmsans.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="preload" href="/fonts/inter.woff2" as="font" type="font/woff2" crossorigin />
  <script src="/motion-init.min.js"></script>
  <link rel="stylesheet" href="/style.min.css?v=2026-12-20" />
  <link rel="stylesheet" href="/project.min.css?v=2026-12-20" />
</head>
<body>

  <a class="skip-link" href="#main">Skip to content</a>

${header()}
  <main id="main" tabindex="-1">
    <article class="project-page" aria-labelledby="project-title">
      <a class="pp-back" href="/#projects"><span aria-hidden="true">&larr;</span> All projects</a>
      <div class="pp-head">
        <span class="${PANEL.num}">${project.num}</span>
        <h1 class="pp-title" id="project-title">${project.title}</h1>
      </div>
${caseHtml}${media}      <nav class="pp-nav" aria-label="More projects">
${navLink(previous, 'prev')}
${navLink(next, 'next')}
      </nav>
    </article>
  </main>

  <footer class="pp-footer">
    <div class="pp-footer-inner">
      <p class="pp-footer-copy">&copy; ${YEAR} Parth Soni &bull; Dublin, Ireland</p>
      <div class="pp-footer-links">
        <a href="/">Portfolio</a>
        <a href="/#projects">All projects</a>
        <a href="${mailto()}">Get in touch</a>
      </div>
    </div>
  </footer>

  <script src="/script.min.js"></script>
</body>
</html>
`, readVersion());
};
