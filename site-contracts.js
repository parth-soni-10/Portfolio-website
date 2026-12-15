/* site-contracts.js - the names two sides must agree on, in one place each.
 *
 * Three agreements used to live only in convention, so a rename on one side
 * could break the other without a sound:
 *
 *   1. shims - dash-aggregate.js and medium-feed.js each publish a browser
 *      global and a Node module.exports object. script.js, functions/ and
 *      tools/ read those names. Each shim checks its own export list and
 *      global name here before it publishes itself, and script.js reads the
 *      global names from here rather than typing them.
 *   2. fallback - the keys of the embedded dashboard snapshot, written by
 *      tools/snapshot-dashboard-fallback.mjs and read by script.js.
 *   3. panelClasses - the class names tools/build-projects.mjs reads from the
 *      #projects panels in index.html, and writes back into the generated
 *      project pages.
 *
 * Loaded as a plain <script> before the two shims and script.js on the home
 * page (window.SiteContracts), and imported by the Node tools and tests. No
 * DOM, no fetch, no state beyond its own frozen data.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SiteContracts = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  return Object.freeze({
    /* file name -> browser global and the exact names it must export */
    shims: Object.freeze({
      'dash-aggregate.js': Object.freeze({
        global: 'DashAggregate',
        exports: Object.freeze(['buildLive', 'MONTH_NAMES', 'MONTH_IDX', 'pick']),
      }),
      'medium-feed.js': Object.freeze({
        global: 'MediumFeed',
        exports: Object.freeze([
          'HANDLE',
          'FEED_SOURCE',
          'FEED_URL',
          'WANT',
          'MONTHS',
          'monthLabel',
          'parseFeed',
          'latestPosts',
        ]),
      }),
    }),

    /* field -> key of the embedded dashboard FALLBACK object, in file order */
    fallback: Object.freeze({
      taken: 'taken',
      periods: 'periods',
      genres: 'genres',
      genreYears: 'genreYears',
      startYear: 'startYear',
      startC: 'startC',
      yearOrder: 'yearOrder',
    }),

    /* role -> class name in index.html's #projects panels */
    panelClasses: Object.freeze({
      panels: 'spot-panels',
      hint: 'spot-hint',
      card: 'spot-card',
      num: 'sc-num',
      title: 'sc-title',
      badge: 'proj-featured-badge',
      desc: 'sc-desc',
      media: 'sc-media',
      tags: 'sc-tags',
      tag: 'ptag',
      links: 'spot-links',
      link: 'spot-link',
      countLabel: 'proj-count-label',
      countNum: 'footer-grey-num',
    }),
  });
});
