/**
 * Read the #projects panels out of index.html.
 *
 * The panel markup is the one list of projects on the site; this module turns
 * each panel into the record the project pages and the proof sheet use (number,
 * title, image, description, stack tags, links). The class names come from
 * site-contracts.js, so a rename on either side fails the build instead of
 * quietly dropping a tag or a media block.
 */
import contracts from '../site-contracts.js';
import { SLUGS } from './project-copy.mjs';

const PANEL = contracts.panelClasses;
const escapePattern = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasClass = (html, name) => new RegExp(`class="[^"]*\\b${escapePattern(name)}\\b`).test(html);

const collapse = (html) => html.replace(/\s+/g, ' ').trim();

/** Attribute value of the first tag matching `pattern`. */
const attr = (html, pattern, name) => {
  const tag = html.match(pattern);
  if (!tag) return null;
  const found = tag[0].match(new RegExp(`${name}="([^"]*)"`));
  return found ? found[1] : null;
};

const panelChunks = (html) => {
  const start = html.indexOf(`<div class="${PANEL.panels}"`);
  const end = html.indexOf(`<p class="${PANEL.hint}">`, start);
  if (start < 0 || end < 0) throw new Error('could not find the #projects panels in index.html');
  const body = html.slice(start, end);
  const missing = [PANEL.num, PANEL.title, PANEL.desc, PANEL.media, PANEL.tags, PANEL.tag, PANEL.links, PANEL.link]
    .filter((name) => !hasClass(body, name));
  if (missing.length) {
    throw new Error(`index.html #projects has no .${missing.join(', .')} from the panel class contract in site-contracts.js`);
  }
  return body
    .split(new RegExp(`(?=<div class="${escapePattern(PANEL.card)})`))
    .filter((chunk) => chunk.startsWith(`<div class="${PANEL.card}`));
};

const parsePanel = (chunk) => {
  const card = escapePattern(PANEL.card);
  const id = attr(chunk, new RegExp(`<div class="${card}[^>]*>`), 'id')?.match(/spotPanel-(\d+)/)?.[1];
  const num = chunk.match(new RegExp(`<span class="${escapePattern(PANEL.num)}">(\\d+)<\\/span>`))?.[1];
  const title = chunk.match(new RegExp(`<h3 class="${escapePattern(PANEL.title)}">([\\s\\S]*?)<\\/h3>`))?.[1];
  if (!id || !num || !title) throw new Error(`unreadable project panel: ${chunk.slice(0, 120)}`);

  const media = chunk.match(new RegExp(`<div class="${escapePattern(PANEL.media)}">([\\s\\S]*?)<\\/div>`))?.[1] ?? '';
  const img = media.match(/<img\b[^>]*>/)?.[0] ?? '';
  const webp = media.match(/<source\b(?![^>]*media=)[^>]*srcset="([^"]+)"[^>]*type="image\/webp"/)?.[1] ?? null;
  const webpSmall = media.match(/<source\b[^>]*media="[^"]*"[^>]*srcset="([^"]+)"[^>]*type="image\/webp"/)?.[1] ?? null;
  const webpSizes = media.match(/<source\b[^>]*srcset="[^"]+"[^>]*sizes="([^"]+)"[^>]*type="image\/webp"/)?.[1] ?? null;
  /* The home page offers both widths in one srcset with width descriptors:
     make every candidate root-absolute for the project page, which lives a
     folder deeper. */
  const srcset = webp && /\d+w/.test(webp)
    ? webp.split(',').map((part) => {
        const [url, ...desc] = part.trim().split(/\s+/);
        return `/${url}${desc.length ? ` ${desc.join(' ')}` : ''}`;
      }).join(', ')
    : null;
  const tags = [...(chunk.match(new RegExp(`<div class="${escapePattern(PANEL.tags)}">([\\s\\S]*?)<\\/div>`))?.[1] ?? '')
    .matchAll(new RegExp(`<span class="${escapePattern(PANEL.tag)}">([\\s\\S]*?)<\\/span>`, 'g'))].map((m) => collapse(m[1]));

  const links = [...(chunk.match(new RegExp(`<div class="${escapePattern(PANEL.links)}">([\\s\\S]*?)<\\/div>`))?.[1] ?? '')
    .matchAll(new RegExp(`<a class="${escapePattern(PANEL.link)}" href="([^"]+)"([^>]*)>([\\s\\S]*?)<\\/a>`, 'g'))]
    .map((m) => ({ href: m[1], attrs: m[2], label: collapse(m[3]) }));

  const desc = chunk.match(new RegExp(`<p class="${escapePattern(PANEL.desc)}">([\\s\\S]*?)<\\/p>`))?.[1];
  if (!desc) throw new Error(`project panel ${id} has no .${PANEL.desc}`);

  return {
    id,
    slug: SLUGS[id],
    num,
    title: collapse(title),
    description: collapse(desc),
    tags,
    links,
    media: img
      ? {
          src: attr(img, /<img\b[^>]*>/, 'src'),
          webp: srcset ? null : webp,
          webpSmall: srcset ? null : webpSmall,
          srcset,
          sizes: srcset ? webpSizes : null,
          alt: attr(img, /<img\b[^>]*>/, 'alt') ?? '',
          width: attr(img, /<img\b[^>]*>/, 'width') ?? '800',
          height: attr(img, /<img\b[^>]*>/, 'height') ?? '450',
        }
      : null,
  };
};

/** Every #projects panel in display order, with its slug checked. */
export const readProjects = (html) => {
  const projects = panelChunks(html).map(parsePanel).sort((a, b) => Number(a.num) - Number(b.num));

  const missing = projects.filter((project) => !project.slug);
  if (missing.length) {
    throw new Error(
      `no slug for panel(s) ${missing.map((project) => project.id).join(', ')} — add them to SLUGS`,
    );
  }
  const seen = new Set();
  for (const project of projects) {
    if (seen.has(project.slug)) throw new Error(`two panels share the slug "${project.slug}"`);
    seen.add(project.slug);
  }
  return projects;
};
