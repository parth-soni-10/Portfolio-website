/* ---------------------------------------------------------------------------
 * The motion and theme preferences, decided before first paint.
 *
 * The site honours the operating system's reduce-motion setting in CSS and in
 * script.js. The footer's switch lets a visitor ask for the same calm page on a
 * device whose OS has no opinion, so the choice has to survive a reload - and a
 * choice that arrives after the hero has already risen is not the calm page.
 * Kept as its own same-origin file (not an inline <script>) so the strict CSP
 * keeps holding, and loaded in the head so no animation starts first.
 *
 * One attribute is the whole state: <html data-motion="reduce">. style.css
 * reads it, script.js reads it live, and squish-switch.js only paints the
 * control. A stored choice wins over the OS; with no stored choice the OS is
 * the default.
 *
 * Second job: flip the below-fold component stylesheets from print media to
 * all once the document is parsed. They download in parallel without blocking
 * first paint (the hero needs only style.css + gooey-nav.css), and an inline
 * onload handler would break the strict CSP - so the flip lives here, in a
 * same-origin file, on DOMContentLoaded. A scriptless visit never runs this
 * file and keeps the noscript copies instead.
 * ------------------------------------------------------------------------ */
(function () {
  var KEY = 'ps-motion';
  var stored = null;
  try {
    stored = localStorage.getItem(KEY);
  } catch (e) {
    /* private mode: fall through to the OS */
  }
  var mq = null;
  var system = false;
  try {
    mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    system = mq.matches;
  } catch (e) {
    /* no matchMedia: the page simply starts with motion on */
  }
  /* The operating system's ask is a hard floor: a stored "motion on" from the
     footer switch cannot overrule it. A stored reduce still applies on a device
     whose OS has no opinion. */
  var settle = function () {
    var reduce = system || stored === 'reduce';
    document.documentElement.dataset.motion = reduce ? 'reduce' : 'auto';
    return reduce;
  };
  settle();
  /* The setting can change while the page is open - a loop that keeps running
     is exactly what "reduce motion" is asking it not to do. Re-settle and tell
     the page, the same event the footer switch sends. */
  var onChange = function () {
    try { system = mq.matches; } catch (e) { system = false; }
    var reduce = settle();
    document.dispatchEvent(new CustomEvent('motionchange', { detail: { reduce: reduce } }));
  };
  if (mq) {
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }

  /* View Transitions: a page change is a soft cross-fade when the browser
     supports the platform API. A calm visit skips it so the navigation is the
     instant jump it was before, even when the OS or the footer switch asked
     for less motion. */
  var skipViewTransition = function (event) {
    if (event && event.viewTransition && document.documentElement.dataset.motion === 'reduce') {
      event.viewTransition.skipTransition();
    }
  };
  window.addEventListener('pageswap', skipViewTransition);
  window.addEventListener('pagereveal', skipViewTransition);

  /* The theme is the visitor's own choice, never the OS setting: the site is
     light by default, and only a stored dark choice turns the lights off.
     Writing data-theme here keeps a dark visit from flashing light first. */
  var THEME_KEY = 'ps-theme';
  var theme = 'light';
  try {
    if (localStorage.getItem(THEME_KEY) === 'dark') theme = 'dark';
  } catch (e) {
    /* private mode: stay on the light default */
  }
  document.documentElement.dataset.theme = theme;
  var themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.setAttribute('content', theme === 'dark' ? '#12100c' : '#f6f5f1');

  var flipAsyncCss = function () {
    var sheets = document.querySelectorAll('link[data-async-css]');
    for (var i = 0; i < sheets.length; i++) sheets[i].media = 'all';
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', flipAsyncCss);
  } else {
    flipAsyncCss();
  }
})();
