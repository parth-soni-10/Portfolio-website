/**
 * One version token for every static asset the pages load.
 *
 * tools/version-assets.mjs hashes the served CSS, JS, fonts, images and the
 * manifest into assets-version.json. Pages, CSS and the generators append
 * ?v=<token> to every one of those URLs, so _headers can promise immutable
 * caching and a deploy still reaches a returning visitor through a new URL.
 */
import { readFileSync } from 'node:fs';

const VERSION_URL = new URL('../assets-version.json', import.meta.url);
const SITE = 'https://parth-portfolio-wb.pages.dev';
const ASSET_PATH =
  '(?:https:\\/\\/parth-portfolio-wb\\.pages\\.dev)?\\/?(?:[A-Za-z0-9_.-]+\\/)*[A-Za-z0-9_.-]+\\.(?:css|js|woff2|png|webp|jpe?g|svg|ico)';
const ASSET_RE = new RegExp(`(${ASSET_PATH})(?![A-Za-z0-9])(?:\\?v=[A-Za-z0-9._-]+)?`, 'g');
const ASSET_ONLY_RE = new RegExp(`^(${ASSET_PATH})(?![A-Za-z0-9])(?:\\?v=[A-Za-z0-9._-]+)?$`);
const EXTERNAL_RE = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i;

export function readVersion() {
  return JSON.parse(readFileSync(VERSION_URL, 'utf8')).v;
}

function versionUrl(value, v) {
  if (EXTERNAL_RE.test(value) && !value.startsWith(`${SITE}/`)) return value;
  const match = value.match(ASSET_ONLY_RE);
  return match ? `${match[1]}?v=${v}` : value;
}

export function versionHtml(html, v) {
  return html.replace(/\b(href|src|poster|srcset|content)="([^"]*)"/g, (match, attr, value) => {
    if (attr === 'srcset') {
      const next = value
        .split(',')
        .map((part) => {
          const candidate = part.trim().match(/^(\S+)([\s\S]*)$/);
          return candidate ? `${versionUrl(candidate[1], v)}${candidate[2]}` : part.trim();
        })
        .join(', ');
      return next === value ? match : `${attr}="${next}"`;
    }
    if (attr === 'content' && !value.startsWith(`${SITE}/`)) return match;
    const next = versionUrl(value, v);
    return next === value ? match : `${attr}="${next}"`;
  });
}

export function versionText(text, v) {
  return text.replace(ASSET_RE, (match, url) => `${url}?v=${v}`);
}

export function versionCss(css, v) {
  return css.replace(
    /url\(\s*(['"]?)(\/?(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.(?:woff2|png|webp|jpe?g|svg))(?:\?v=[A-Za-z0-9._-]+)?\1\s*\)/g,
    (match, quote, url) => `url(${quote}${url}?v=${v}${quote})`
  );
}
