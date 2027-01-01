/* ---------------------------------------------------------------------------
 * The home page's below-the-fold behaviour, loaded after the page is usable.
 *
 * script.js keeps only what the first screen and every page need (splash, menu,
 * header, theme, chart loaders). The rest lives here and is fetched by
 * script.js's loader together with the component kits it reads, after the load
 * event and an idle moment - so none of it delays the first paint on a phone.
 * ------------------------------------------------------------------------ */
/* ── POLISH MOTION: SECTION REVEAL + ONE-TIME COUNTERS ───── */
/* Two quiet additions on top of the site's motion system, both off under the
   OS reduce-motion setting and the footer switch:

   - each below-fold section wrapper fades and slides 16px once when it first
     scrolls into view (the hero is never a target);
   - the numbers that used to appear at their final value (.exp-count,
     .proj-count-label, .footer-grey-num, project-chart headlines and the two
     GitHub counts) count up once when they first come into view.

   Counted text is the original string at rest, including its exact prefix,
   suffix, grouping and leading zeros, so the page reads the same before and
   after; the element is width-pinned while it counts so nothing beside it
   shifts. */
(function () {
  'use strict';

  const root = document.documentElement;
  const calm = () => root.dataset.motion === 'reduce' ||
    (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ── Section reveal ── */
  const sections = Array.from(document.querySelectorAll(
    '#about, #connect > .connect-inner, #experience > .experience-inner, ' +
    '#projects > .projects-inner, #built > .built-inner, #dashboard > .dash-inner, ' +
    '#skills > .skills-full-inner, #certificates > .certs-inner, #contact'
  ));
  if (sections.length && !calm() && 'IntersectionObserver' in window) {
    const revealer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        revealer.unobserve(entry.target);
        entry.target.classList.add('is-revealed');
      });
    }, { threshold: 0.06, rootMargin: '0px 0px -40px 0px' });
    sections.forEach((el) => {
      el.classList.add('section-reveal');
      revealer.observe(el);
    });
    document.addEventListener('motionchange', (e) => {
      if (!e.detail || !e.detail.reduce) return;
      revealer.disconnect();
      sections.forEach((el) => el.classList.add('is-revealed'));
    });
  }

  /* ── One-time count-up ── */
  const jobs = new Map();

  function parseNumber(text) {
    const m = String(text).match(/^(\D*?)(\d[\d,]*(?:\.\d+)?)([\s\S]*)$/);
    if (!m) return null;
    const raw = m[2];
    const dot = raw.indexOf('.');
    const decimals = dot > -1 ? raw.length - dot - 1 : 0;
    const grouped = raw.indexOf(',') > -1;
    const pad = decimals === 0 && !grouped ? raw.length : 0;
    return { prefix: m[1], suffix: m[3], to: parseFloat(raw.replace(/,/g, '')), decimals, grouped, pad };
  }

  function formatNumber(value, info) {
    if (info.grouped) {
      const whole = Math.floor(value);
      const frac = info.decimals > 0 ? (value - whole).toFixed(info.decimals).slice(2) : '';
      const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return frac ? grouped + '.' + frac : grouped;
    }
    let out = Number(value).toFixed(info.decimals);
    if (info.pad > 1) out = out.padStart(info.pad, '0');
    return out;
  }

  function countUp(el, original, info) {
    if (calm()) return;
    const width = el.getBoundingClientRect().width;
    const inline = window.getComputedStyle(el).display === 'inline';
    if (inline) {
      el.style.display = 'inline-block';
      el.style.width = Math.ceil(width) + 'px';
    } else {
      el.style.minWidth = Math.ceil(width) + 'px';
    }
    const dur = 900;
    const ease = (t) => 1 - Math.pow(1 - t, 3);
    const started = performance.now();
    let raf = 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      el.textContent = original;
      el.style.display = '';
      el.style.width = '';
      el.style.minWidth = '';
      jobs.delete(el);
    };
    const tick = (now) => {
      if (calm()) { finish(); return; }
      const p = Math.min(1, (now - started) / dur);
      if (p >= 1) { finish(); return; }
      el.textContent = info.prefix + formatNumber(info.to * ease(p), info) + info.suffix;
      raf = requestAnimationFrame(tick);
    };
    jobs.set(el, { cancel: finish });
    raf = requestAnimationFrame(tick);
  }

  function arm(el) {
    if (!el || el.dataset.countArmed) return;
    const original = el.textContent;
    const info = parseNumber(original);
    if (!info || !isFinite(info.to)) return;
    el.dataset.countArmed = '1';
    if (calm() || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      if (!entries[0].isIntersecting) return;
      io.disconnect();
      countUp(el, original, info);
    }, { threshold: 0.4 });
    io.observe(el);
  }

  window.PortfolioCountUp = arm;

  document.querySelectorAll('.exp-count, .proj-count-label, .footer-grey-num, .pc-headline b')
    .forEach(arm);

  document.addEventListener('motionchange', (e) => {
    if (!e.detail || !e.detail.reduce) return;
    Array.from(jobs.values()).forEach((job) => job.cancel());
  });
})();


/* ── CONNECT CARD (Svelte-style profile switcher) ─────── */
/* Contacts card: a 300ms directional fly + fade swaps panes, the indicator
   slides, and tabs never auto-advance. The open tab is kept in ?connect=. */
(function () {
  'use strict';

  const card = document.getElementById('connectCard');
  if (!card) return;

  const tabs      = Array.from(card.querySelectorAll('.connect-tab'));
  const body      = document.getElementById('connectBody');
  const indicator = card.querySelector('.connect-indicator');

  /* Only the open pane is in the DOM; the rest clone in from templates. */
  const paneTemplates = new Map();
  card.querySelectorAll('template[data-connect-template]').forEach((tpl) => {
    const id = tpl.getAttribute('data-connect-template');
    if (id) paneTemplates.set(id, tpl);
  });
  const paneStore = new Map();
  const firstPane = card.querySelector('.connect-pane.active');
  if (firstPane) paneStore.set(0, firstPane);

  function paneFor(i) {
    if (paneStore.has(i)) {
      const old = paneStore.get(i);
      if (!old.isConnected) body.appendChild(old);
      return old;
    }
    const id = tabs[i] && tabs[i].getAttribute('aria-controls');
    const tpl = id ? paneTemplates.get(id) : null;
    if (!tpl) return null;
    const pane = tpl.content.firstElementChild.cloneNode(true);
    pane.classList.remove('active');
    pane.setAttribute('aria-hidden', 'true');
    body.appendChild(pane);
    wireCopy();
    return pane;
  }

  // Read live, not once: the footer's switch can be flipped while this page is
  // open, and the next tab change should already honour it.
  const systemReduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const reduceMotion = () => document.documentElement.dataset.motion === 'reduce' || systemReduce();
  const FLY_PX       = 200;   // matches Svelte fly x:200
  const DURATION_MS  = 300;   // matches Svelte fly duration:300

  let activeIndex = 0;
  let switching   = false;
  let switchTimer = null;

  /* Slide the indicator pill to the active tab (300ms tween).
     Transform-only: translateX positions it, scaleX sizes it
     (compositor-friendly - never animates left/width). */
  function positionIndicator(immediate) {
    const tab = tabs[activeIndex];
    if (!tab) return;
    const tf = 'translateX(' + tab.offsetLeft + 'px) scaleX(' +
               (tab.offsetWidth / indicator.parentElement.clientWidth) + ')';
    if (immediate) {
      indicator.style.transition = 'none';
      indicator.style.transform = tf;
      void indicator.offsetWidth; // flush
      indicator.style.transition = '';
    } else {
      indicator.style.transform = tf;
    }
  }

  /* Finish an in-flight swap and clear its inline animation state. Called at
     the start of every swap so rapid key presses are never dropped: the old
     timer would otherwise leave focus on a tab that was not selected. */
  function settleSwitch() {
    if (switchTimer) { window.clearTimeout(switchTimer); switchTimer = null; }
    card.querySelectorAll('.connect-pane').forEach((pane) => {
      pane.style.transform = '';
      pane.style.opacity   = '';
    });
    body.classList.remove('switching');
    body.style.height = '';
    switching = false;
  }

  /* Swap the visible pane with a directional fly + fade */
  function switchTo(next) {
    const n = tabs.length;
    if (next < 0) next = n - 1;
    if (next >= n) next = 0;
    if (next === activeIndex) return;

    const forward  = next > activeIndex || (activeIndex === n - 1 && next === 0);
    const dir      = forward ? 1 : -1;
    const oldPane  = card.querySelector('.connect-pane.active');
    const oldIndex = activeIndex;
    const newPane  = paneFor(next);
    if (!oldPane || !newPane) return;
    card.querySelectorAll('.connect-pane').forEach((pane) => {
      if (pane !== oldPane && pane !== newPane && !pane.classList.contains('active')) pane.remove();
    });

    /* Tabs + a11y state (roving tabindex: only the active tab is focusable) */
    tabs[activeIndex].classList.remove('active');
    tabs[activeIndex].setAttribute('aria-selected', 'false');
    tabs[activeIndex].setAttribute('tabindex', '-1');
    oldPane.classList.remove('active');
    oldPane.setAttribute('aria-hidden', 'true');
    tabs[next].classList.add('active');
    tabs[next].setAttribute('aria-selected', 'true');
    tabs[next].setAttribute('tabindex', '0');
    newPane.classList.add('active');
    newPane.setAttribute('aria-hidden', 'false');

    activeIndex = next;
    setUrlParam('connect', tabs[next].dataset.view, { connect: tabs[next].dataset.view });

    if (reduceMotion()) {
      settleSwitch();
      paneStore.set(oldIndex, oldPane);
      oldPane.remove();
      positionIndicator(false);
      return;
    }

    settleSwitch();
    switching = true;

    /* Lock body height to the taller pane so nothing clips mid-flight;
       the panes themselves animate transform/opacity only, never height */
    const oldH = body.offsetHeight;
    body.style.height = Math.max(oldH, newPane.offsetHeight) + 'px';
    body.classList.add('switching');

    /* Start states: old stays put, new sits off-screen in travel direction */
    oldPane.style.transform = 'translateX(0)';
    oldPane.style.opacity   = '1';
    newPane.style.transform = `translateX(${FLY_PX * dir}px)`;
    newPane.style.opacity   = '0';
    void body.offsetHeight; // flush initial state

    /* Animate: old flies out opposite, new flies in, body height eases */
    oldPane.style.transform = `translateX(${-FLY_PX * dir}px)`;
    oldPane.style.opacity   = '0';
    newPane.style.transform = 'translateX(0)';
    newPane.style.opacity   = '1';

    positionIndicator(false);

    switchTimer = window.setTimeout(() => {
      switchTimer = null;
      settleSwitch();
      paneStore.set(oldIndex, oldPane);
      oldPane.remove();
    }, DURATION_MS + 60);
  }

  /* Tab clicks. A click is the only thing that changes the pane. */
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => {
      if (i === activeIndex) setUrlParam('connect', tab.dataset.view, { connect: tab.dataset.view });
      else switchTo(i);
    });
  });
  const startView = new URLSearchParams(location.search).get('connect');
  const startIndex = tabs.findIndex(t => t.dataset.view === startView);
  if (startIndex > 0) switchTo(startIndex);

  /* Arrow-key navigation (ARIA tabs pattern) */
  const tablist = card.querySelector('.connect-tabs');
  if (tablist) {
    tablist.addEventListener('keydown', (e) => {
      let next = null;
      if (e.key === 'ArrowRight') next = (activeIndex + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') next = (activeIndex - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      if (next !== null) {
        e.preventDefault();
        switchTo(next);
        tabs[next].focus();
      }
    });
  }

  /* Copy email button; re-run when a cloned pane brings a fresh button. */
  function wireCopy() {
  const copyBtn = document.getElementById('copyEmail');
  if (copyBtn && !copyBtn.dataset.wired) {
    copyBtn.dataset.wired = '1';
    copyBtn.addEventListener('click', async () => {
      const email = (document.querySelector('.connect-email-addr')?.textContent ?? '').trim();
      let copied = false;
      try {
        await navigator.clipboard.writeText(email);
        copied = true;
      } catch (err) {
        const ta = document.createElement('textarea');
        ta.value = email;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        try {
          document.body.appendChild(ta);
          ta.select();
          copied = document.execCommand('copy') === true;
        } catch (fallbackError) {
          copied = false;
        } finally {
          ta.remove();
        }
      }
      const status = document.getElementById('copyStatus');
      if (!copied) {
        if (status) {
          status.textContent = 'Could not copy the email address. Select it and copy it by hand.';
          window.setTimeout(() => { status.textContent = ''; }, 4000);
        }
        return;
      }
      const original = copyBtn.innerHTML;
      copyBtn.classList.add('is-copied');
      copyBtn.textContent = 'Copied';
      const check = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      check.setAttribute('class', 'icon copy-check');
      check.setAttribute('aria-hidden', 'true');
      check.setAttribute('focusable', 'false');
      check.setAttribute('viewBox', '0 0 24 24');
      const tick = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      tick.setAttribute('d', 'M9 19 3 13l2-2 4 4 10-10 2 2z');
      check.appendChild(tick);
      copyBtn.appendChild(check);
      window.setTimeout(() => { copyBtn.classList.remove('is-copied'); copyBtn.innerHTML = original; }, 2000);
      if (status) {
        status.textContent = 'Email address copied to clipboard';
        window.setTimeout(() => { status.textContent = ''; }, 2000);
      }
    });
  }
  }
  wireCopy();

  /* Live GitHub stats (graceful fallback keeps the dash placeholders) */
  fetch('https://api.github.com/users/parth-soni-10')
    .then(r => (r.ok ? r.json() : Promise.reject(new Error('gh'))))
    .then(d => {
      const repos = document.getElementById('ghRepos');
      const followers = document.getElementById('ghFollowers');
      if (repos)     { repos.classList.remove('skeleton'); repos.textContent = String(d.public_repos ?? '-'); }
      if (followers) { followers.classList.remove('skeleton'); followers.textContent = String(d.followers ?? '-'); }
      if (window.PortfolioCountUp) {
        window.PortfolioCountUp(repos);
        window.PortfolioCountUp(followers);
      }
    })
    .catch(() => {});

  /* Live GitHub heatmap from this site's own /api/contributions (a Pages Function
     that caches github-contributions-api for 12 hours; see functions/api/contributions.js).

     The drawing is the design system's ActivityHeatmap, not markup written here:
     the grid, the shading and the ranked footer are one implementation shared
     with the other sites, and a second hand-rolled "year of squares" is how the
     two drift. The kit measures whatever card it is given and follows it on
     resize, so this file no longer fits 53 columns by hand either. What stays is
     what is the portfolio's: the read and the failure line. */
  const ghGraph = document.getElementById('ghGraph');

  /* Draw 371 squares only when the card is in view, not while the hero is on
     screen; the fetch still starts at load so the data is already in hand. */
  let ghDays = null;
  let ghWaiting = false;
  let ghEntered = false;

  function paintContributionGraph() {
    if (!ghDays || !ghGraph) return;
    const days = ghDays;
    ghDays = null;
    ghGraph.classList.remove('skeleton');
    /* The ranked bars grow once on the first paint (github-activity.css).
       A later repaint - tab switch, resize - drops the tag so it stays still. */
    ghGraph.classList.toggle('ga-enter', !ghEntered);
    ghEntered = true;
    ActivityHeatmap.render(ghGraph, days, { label: 'contributions' });
  }

  function paintWhenNear() {
    if (!ghGraph) return;
    if (!('IntersectionObserver' in window)) return paintContributionGraph();
    if (ghWaiting) return;
    ghWaiting = true;
    const io = new IntersectionObserver((entries) => {
      if (!entries[0].isIntersecting) return;
      io.disconnect();
      ghWaiting = false;
      paintContributionGraph();
    }, { rootMargin: '0px' });
    io.observe(ghGraph);
  }

  function renderContributionGraph() {
    if (!ghGraph) return;

    fetch('/api/contributions')
      .then(r => (r.ok ? r.json() : Promise.reject(new Error('ghc'))))
      .then(data => {
        /* The endpoint answers the calendar as {date, count, level}; the kit
           takes dates with weights and shades them by its own quartiles, so the
           upstream level is dropped rather than mixed with a second scale. */
        ghDays = (data.contributions || []).map(d => ({ date: d.date, value: d.count || 0 }));
        const box = ghGraph.getBoundingClientRect();
        const near = box.top < window.innerHeight && box.bottom > 0;
        if (near) paintContributionGraph();
        else paintWhenNear();
      })
      .catch(() => {
        ghGraph.textContent = '';
        ghGraph.classList.remove('ga', 'skeleton');
        const fail = document.createElement('div');
        fail.className = 'gh-loading';
        fail.textContent = 'Contribution graph unavailable right now. Check your connection and reload.';
        ghGraph.appendChild(fail);
      });
  }

  /* The read starts once the page has painted. It competes for the same
     connection the hero's stylesheet and fonts need, and this card sits below
     the first screen at every width the site is read at - so the first paint
     comes first, and the graph follows on the next idle moment. A reader who
     arrives on #connect directly gets the same picture a moment later. */
  const whenIdle = (fn) =>
    ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1200 }) : setTimeout(fn, 240));
  if (document.readyState === 'complete') whenIdle(renderContributionGraph);
  else window.addEventListener('load', () => whenIdle(renderContributionGraph), { once: true });

  /* A print made before the card scrolls into view still gets the graph: the
     days are already in hand, so paint them synchronously before the snapshot. */
  window.addEventListener('beforeprint', paintContributionGraph);

  /* Init */
  positionIndicator(true);
  window.addEventListener('resize', () => positionIndicator(false));
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => positionIndicator(false));
  }
})();


/* ── ANALYTICS DASHBOARD DEMO ───────────────────────── */
/* Live slice of the Content Tracking Dashboard: the dashboard's own store in,
   KPIs, filter pills and two charts out. Orange accent, Inter data type,
   #333/#6f6f6f text. The row→figure shaping lives in dash-aggregate.js, because
   the embedded snapshot is generated with that same function (see the
   SNAPSHOT:START block below). */
(function () {
  'use strict';

  const sec = document.getElementById('dashboard');
  if (!sec) return;

  // Live, so the footer's switch takes effect on the next filter click rather
  // than on the next reload.
  const reduceMotion = () => document.documentElement.dataset.motion === 'reduce';

  const DASH_CONTRACT = window.SiteContracts;
  const AGG = window[DASH_CONTRACT.shims['dash-aggregate.js'].global];
  const FALLBACK_KEYS = DASH_CONTRACT.fallback;
  const MONTH_NAMES = AGG.MONTH_NAMES;

  /* Live source: the Content Tracking Dashboard's own read endpoint - the rows
     its SPA renders, straight off its D1 store (lib/db.js). Deliberately NOT the
     Google Sheet this used to read: the dashboard was migrated off the Sheet and
     no longer touches it, so a copy read from there can drift away from the
     numbers the dashboard shows. Reading the store is what makes the two agree
     by construction. The endpoint carries the one CORS allowance this page needs
     - see netlify/functions/watchlist.js in that project. */
  const STORE_URL = 'https://contenttrackerdashboard.pages.dev/.netlify/functions/watchlist';

  /* Live data (populated from the store once fetched) */
  let PERIODS     = null;
  let GENRES      = [];
  let GENRE_YEARS = {};
  let START_YEAR  = 2024;
  let START_C     = 0; /* continuous month index (from minYear) of the first
                          month with data - the all-time axis labels count
                          from here, not from January */
  let YEAR_ORDER  = []; /* years present in the data, newest first (drives the tabs) */
  let current     = 'all';
  let resetView  = null;
  let inited      = false;
  let controlsWired = false;
  let renderedFromSnapshot = false;

  /* ── Element refs ── */
  const els = {
    lineChart:  document.getElementById('lineChart'),
    barFigure:  document.getElementById('barFigure'),
    lineSub:    document.getElementById('lineSub'),
    barSub:     document.getElementById('barSub'),
    filters:    [], /* populated by buildFilters() once the years are known */
    metrics: {
      titles: document.getElementById('mTitles'),
      hours:  document.getElementById('mHours'),
      shows:  document.getElementById('mShows'),
      movies: document.getElementById('mMovies')
    },
    subs: [
      document.getElementById('sTitles'),
      document.getElementById('sHours'),
      document.getElementById('sShows'),
      document.getElementById('sMovies')
    ]
  };

  /* ── Store fetch ── */
  /* ── Snapshot ───────────────────────────────────────── */
  /* The section is reading its embedded snapshot, not the store - say so where
     the numbers are. A snapshot that reads as live is exactly the disagreement
     this section was changed to remove, so it is never shown silently. */
  function noteSnapshot(on) {
    const el = document.getElementById('dashSnapshotNote');
    if (!el) return;
    el.hidden = !on;
    el.textContent = on && FALLBACK
      ? 'Snapshot - the dashboard store could not be reached from this page, so these are the figures captured on ' + FALLBACK[FALLBACK_KEYS.taken] + '.'
      : '';
  }

  /* Apply one built data set - live rows or the snapshot - to module state. */
  function applyBuilt(built, isSnapshot) {
    if (!built) return;
    PERIODS     = built[FALLBACK_KEYS.periods];
    GENRES      = built[FALLBACK_KEYS.genres];
    GENRE_YEARS = built[FALLBACK_KEYS.genreYears];
    START_YEAR  = built[FALLBACK_KEYS.startYear];
    START_C     = built[FALLBACK_KEYS.startC];
    YEAR_ORDER  = built[FALLBACK_KEYS.yearOrder];
    const count = document.getElementById('dashTotalTitles');
    if (count) { count.classList.remove('skeleton'); count.textContent = PERIODS.all.titles.toLocaleString('en-US') + '+'; }
    noteSnapshot(isSnapshot);
  }

  /* ── EMBEDDED SNAPSHOT ────────────────────────────────
     Generated by tools/snapshot-dashboard-fallback.mjs from the store's own rows,
     through the same buildLive() the live path runs - so the fallback agrees with
     the dashboard by construction rather than by someone remembering to retype
     it. Do not hand-edit: re-run the tool after the store changes; it rewrites
     the SNAPSHOT:START/END block below. */
  /* SNAPSHOT:START */
  const FALLBACK = {
    "taken": "2026-12-27",
    "periods": {
      "2024": {
        "name": "2024",
        "months": [143,45,82,31,106,95,63,139,74,165,59,73],
        "titles": 130,
        "hours": 1073,
        "shows": 106,
        "movies": 24,
        "sub": ["active in period","Jan-Dec 2024","82% of titles","18% of titles"],
        "monthsLabel": "Jan-Dec 2024"
      },
      "2025": {
        "name": "2025",
        "months": [124,111,74,101,189,115,85,248,112,64,78,52],
        "titles": 159,
        "hours": 1352,
        "shows": 123,
        "movies": 36,
        "sub": ["active in period","Jan-Dec 2025","77% of titles","23% of titles"],
        "monthsLabel": "Jan-Dec 2025"
      },
      "2026": {
        "name": "2026",
        "months": [141,162,14,64,46,65,10,39,46,68,10,33],
        "titles": 111,
        "hours": 697,
        "shows": 74,
        "movies": 37,
        "sub": ["active in period","Jan-Dec 2026","67% of titles","33% of titles"],
        "monthsLabel": "Jan-Dec 2026"
      },
      "all": {
        "name": "All Time",
        "months": [
          143,
          45,
          82,
          31,
          106,
          95,
          63,
          139,
          74,
          165,
          59,
          73,
          124,
          111,
          74,
          101,
          189,
          115,
          85,
          248,
          112,
          64,
          78,
          52,
          141,
          162,
          14,
          64,
          46,
          65,
          10,
          39,
          46,
          68,
          10,
          33
        ],
        "titles": 400,
        "hours": 3122,
        "shows": 303,
        "movies": 97,
        "sub": ["series + movies","since Jan 2024","75.8% of titles","24.3% of titles"],
        "monthsLabel": "Jan 2024-Dec 2026"
      }
    },
    "genres": [
      "Drama",
      "Comedy",
      "Crime",
      "Thriller",
      "Action",
      "Sci-Fi",
      "Romance",
      "Documentary",
      "Action & Adventure",
      "Sitcom",
      "Mystery",
      "Superhero",
      "Animation",
      "Sci-Fi & Fantasy",
      "War & Politics",
      "Action/Horror",
      "Tragic",
      "Science Fiction",
      "Horror"
    ],
    "genreYears": {
      "2024": [428,179,144,88,55,90,47,35,0,0,0,0,7,0,0,0,0,0,0],
      "2025": [431,254,204,181,111,49,38,34,12,23,0,6,3,0,0,2,0,0,2],
      "2026": [170,51,112,179,87,3,22,19,12,0,18,6,0,9,4,0,2,2,0],
      "all": [1029,485,460,448,253,141,108,88,24,23,18,12,10,9,4,2,2,2,2]
    },
    "startYear": 2024,
    "startC": 0,
    "yearOrder": ["2026","2025","2024"]
  };
  /* SNAPSHOT:END */

  let dataPromise = null;
  function ensureData() {
    if (PERIODS) return Promise.resolve();
    if (dataPromise) return dataPromise;
    /* Cache-busting timestamp + no-store: every page load reads the store
       fresh, so the KPIs can never lag behind the live dashboard. */
    dataPromise = fetch(STORE_URL + '?_ts=' + Date.now(), { cache: 'no-store' })
      .then(res => { if (!res.ok) throw new Error('Store HTTP ' + res.status); return res.json(); })
      .then(rows => {
        applyBuilt(AGG.buildLive(rows), false);
        /* A print that ran before the store answered used the snapshot; repaint
           from the live rows now that they are here. */
        if (renderedFromSnapshot) { renderedFromSnapshot = false; paintDashboard(false); }
      })
      .catch(err => {
        console.warn('Dashboard: store unavailable, showing the embedded snapshot', err);
        applyBuilt(FALLBACK, true);
      });
    return dataPromise;
  }

  /* Build the period picker from the data's years ('all' first, then each year
     newest-first), so there are never dead options for a year with no rows.
     It is a <select> enhanced by GlideSelect: one chip opening a gliding list,
     which keeps the same filter and the same ?period= URL contract. */
  function buildFilters(active) {
    const host = document.getElementById('dashFilters');
    if (!host) return;
    host.textContent = '';
    const select = document.createElement('select');
    select.id = 'dashPeriod';
    select.setAttribute('aria-label', 'Time period');
    select.setAttribute('data-glide', '');
    select.setAttribute('data-glide-menu-width', '170');
    ['all'].concat(YEAR_ORDER).forEach(p => {
      const o = document.createElement('option');
      o.value = p;
      o.textContent = p === 'all' ? 'All Time' : p;
      select.appendChild(o);
    });
    select.value = active;
    select.addEventListener('change', () => setFilter(select.value));
    host.appendChild(select);
    els.filters = [select];

    /* Reset view is the one destructive control in this section: it throws the
       chosen period away and puts the dashboard back on All Time. The chart and
       every figure re-compute on click; the button itself keeps the six-second
       window in which the old period can be restored. */
    resetView = document.createElement('button');
    resetView.type = 'button';
    resetView.className = 'dash-reset tu-btn';
    resetView.textContent = 'Reset view';
    host.appendChild(resetView);
  }

  /* ── KPI count-up animation ── */
  const values = { titles: 0, hours: 0, shows: 0, movies: 0 };
  const fmtCount = v => Math.round(v).toLocaleString('en-US');

  /* Cancel any in-flight count-up before starting a new one (rapid filter clicks) */
  const animIds = {};
  function setMetric(el, key, target, animate) {
    if (!el) return;
    el.classList.remove('skeleton');
    const from = values[key];
    values[key] = target;
    if (animIds[key]) { cancelAnimationFrame(animIds[key]); animIds[key] = 0; }
    if (!animate || reduceMotion() || from === target) { el.textContent = fmtCount(target); return; }
    const dur = 550;
    const t0  = performance.now();
    const ease = t => 1 - Math.pow(1 - t, 3);
    function frame(now) {
      const p = Math.min(1, (now - t0) / dur);
      el.textContent = fmtCount(from + (target - from) * ease(p));
      animIds[key] = p < 1 ? requestAnimationFrame(frame) : 0;
    }
    animIds[key] = requestAnimationFrame(frame);
  }

  function updateMetrics(period, animate) {
    const d = PERIODS[period];
    setMetric(els.metrics.titles, 'titles', d.titles, animate);
    setMetric(els.metrics.hours,  'hours',  d.hours,  animate);
    setMetric(els.metrics.shows,  'shows',  d.shows,  animate);
    setMetric(els.metrics.movies, 'movies', d.movies, animate);
    els.subs.forEach((el, i) => { if (el) el.textContent = d.sub[i]; });
  }

  /* ── Line chart (orange accent) ── */
  /* The line is the design system's analytics-chart: one series, one tooltip.
     The months come from the store; the kit draws the path, sizes itself to the
     card and moves the cursor, so there is no second plot to drift from the one
     the other sites use. */
  /* How many months the trend shows. 36 is every month this dashboard holds,
     so the default is the whole period it always drew, and the reader can trim
     it to 3 without changing the filter above. */
  function storedLineMonths() {
    try {
      const n = parseInt(localStorage.getItem('portfolio-line-months'), 10);
      return isFinite(n) ? Math.max(3, Math.min(36, n)) : 36;
    } catch (e) { return 36; }
  }

  function mountLineLen() {
    const host = document.getElementById('lineLen');
    if (!host || !window.Stepper || Stepper.get(host) !== null) return;
    Stepper.mount(host, {
      value: storedLineMonths(), min: 3, max: 36, step: 1,
      label: 'Months shown', unit: 'month', size: 'sm',
      onChange(n) {
        try { localStorage.setItem('portfolio-line-months', String(n)); } catch (e) { /* private mode */ }
        renderLine(current, false);
        updateSubs(current);
      }
    });
  }

  function renderLine(period) {
    const host = els.lineChart;
    if (!host || !window.AnalyticsChart) return;
    host.classList.remove('skeleton');
    const all = PERIODS[period].months;
    const offset = Math.max(0, all.length - storedLineMonths());
    const months = all.slice(offset);
    const absIdx = i => (period === 'all' ? START_C : (Number(period) - START_YEAR) * 12) + offset + i;
    const points = months.map((hours, i) => ({
      label: MONTH_NAMES[absIdx(i) % 12] + ' ' + (START_YEAR + Math.floor(absIdx(i) / 12)),
      value: hours,
    }));
    AnalyticsChart.render(host, points, {
      label: 'hours watched',
      format: v => v.toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' hrs',
    });
  }

  /* ── Bar chart (orange accent) ── */
  function renderBars(period, animate) {
    const fig = els.barFigure;
    if (!fig) return;
    fig.classList.remove('skeleton');
    fig.textContent = '';

    const hours = GENRE_YEARS[period] || GENRE_YEARS.all;
    /* Year tabs skip genres with no hours in that period, so the card stays
       dense instead of holding empty columns for absent genres. */
    const entries = GENRES.map((g, i) => ({ name: g, v: hours[i] }))
      .filter(e => e.v > 0)
      .sort((a, b) => b.v - a.v);
    if (!entries.length) {
      fig.setAttribute('aria-label', 'Bar chart: no hours in ' + PERIODS[period].name);
      return;
    }
    const maxV = entries[0].v;

    entries.forEach(entry => {
      const col = document.createElement('div');
      col.className = 'dash-bar-col';
      col.title = entry.name + ': ' + entry.v + ' hrs';

      const area = document.createElement('div');
      area.className = 'dash-bar-area';

      const bar = document.createElement('div');
      bar.className = 'dash-bar';
      bar.dataset.v = String(entry.v);

      const val = document.createElement('span');
      val.className = 'dash-bar-val';
      val.textContent = String(entry.v);

      const genre = document.createElement('p');
      genre.className = 'dash-bar-genre';
      genre.textContent = entry.name;

      area.appendChild(val); // sibling of the bar so scaleY never squashes the label
      area.appendChild(bar);
      col.appendChild(area);
      col.appendChild(genre);
      fig.appendChild(col);
    });

    const grow = () => {
      fig.querySelectorAll('.dash-bar').forEach(b => {
        const s = Number(b.dataset.v) / maxV;
        b.style.transform = 'scaleY(' + s + ')';
        const val = b.parentElement.querySelector('.dash-bar-val');
        if (val) val.style.bottom = 'calc(' + (s * 100).toFixed(2) + '% + 6px)';
      });
    };
    if (animate && !reduceMotion()) requestAnimationFrame(() => requestAnimationFrame(grow));
    else grow();

    fig.setAttribute('aria-label', 'Bar chart: hours watched by genre, ' + PERIODS[period].name + '. ' +
      entries.map(e => e.name + ': ' + e.v + ' hours').join('; ') + '.')
  }

  /* ── Filters ── */
  function setFilter(period) {
    /* Ignore clicks until the store has loaded (and period buttons that
       aren't present in the data, e.g. a future year with no titles yet). */
    if (!PERIODS || !PERIODS[period] || period === current) return;
    current = period;
    els.filters.forEach(f => {
      if (f.tagName === 'SELECT') { if (f.value !== period) f.value = period; return; }
      const on = f.dataset.period === period;
      f.classList.toggle('active', on);
      f.setAttribute('aria-pressed', String(on));
    });
    setUrlParam('period', period, { period: period });
    updateMetrics(period, true);
    renderLine(period, true);
    renderBars(period, true);
    updateSubs(period);
  }

  function updateSubs(period) {
    const trimmed = PERIODS[period].months.length > storedLineMonths();
    if (els.lineSub) {
      els.lineSub.textContent = 'per month · ' + PERIODS[period].monthsLabel +
        (trimmed ? ' · last ' + storedLineMonths() + ' months' : '');
    }
    if (els.barSub)  els.barSub.textContent  = GENRES.length + ' genres · ' + PERIODS[period].name;
  }

  /* Build the filter picker, the month stepper and the undoable reset once. */
  function wireControls() {
    if (controlsWired) return;
    controlsWired = true;
    const urlPeriod = new URLSearchParams(location.search).get('period');
    if (urlPeriod && PERIODS[urlPeriod]) current = urlPeriod;
    buildFilters(current);
    mountLineLen();
    if (resetView && window.TimeUndo) {
      let beforePeriod = null;
      TimeUndo.mount(resetView, {
        seconds: 6,
        onStart: () => {
          if (current === 'all') return false;
          beforePeriod = current;
          setFilter('all');
          return true;
        },
        onCancel: () => {
          if (!beforePeriod) return;
          const restore = beforePeriod;
          beforePeriod = null;
          setFilter(restore);
        },
        onCommit: () => { beforePeriod = null; }
      });
    }
  }

  /* Write every visible figure from the data currently in PERIODS. */
  function paintDashboard(animate) {
    updateMetrics(current, animate);
    renderLine(current, animate);
    renderBars(current, animate);
    updateSubs(current);
  }

  /* ── Init (render once data is ready, on first scroll into view) ── */
  async function init(animate) {
    if (inited) return;
    inited = true;
    await ensureData();
    if (!PERIODS) return;
    wireControls();
    paintDashboard(animate);
  }

  /* ── Print before scrolling ──
     The section below the fold stays a loading skeleton until it is scrolled
     into view. A print made before that would carry empty cards, so before the
     print snapshot is taken: use the live rows if they are here, otherwise the
     embedded snapshot (labelled as one), and paint every card and chart at once
     with no animation. Everything above runs synchronously, which is what a
     beforeprint listener has to do. */
  function paintForPrint() {
    if (inited) return;
    inited = true;
    if (!PERIODS) {
      applyBuilt(FALLBACK, true);
      renderedFromSnapshot = true;
    }
    wireControls();
    paintDashboard(false);
  }
  window.addEventListener('beforeprint', paintForPrint);

  /* The store read waits until the dashboard is about to enter the viewport.
     It is a 90 KB answer for a section five screens down, and it competes for
     the same connection the hero's stylesheet and fonts need. A print before
     scrolling paints the labelled snapshot (paintForPrint); the live rows
     replace it as soon as this read lands. */
  const whenIdle = (fn) =>
    ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1200 }) : setTimeout(fn, 240));
  const whenNear = () => whenIdle(ensureData);
  if ('IntersectionObserver' in window) {
    const storeIo = new IntersectionObserver((entries, obs) => {
      if (entries.some((entry) => entry.isIntersecting)) { obs.disconnect(); whenNear(); }
    }, { rootMargin: '800px 0px' });
    storeIo.observe(sec);
  } else if (document.readyState === 'complete') whenNear();
  else window.addEventListener('load', whenNear, { once: true });

  /* A small visible slice is enough to paint the dashboard. The traffic
     charts above it load when they come near the viewport, so a scroll that
     started before they drew can land a little above this section; the KPIs
     must still fill as soon as any of it is on screen. */
  if (reduceMotion()) {
    init(false);
  } else if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries, obs) => {
      if (entries[0].isIntersecting) { init(true); obs.disconnect(); }
    }, { threshold: 0.05 });
    io.observe(sec);
  } else {
    init(true);
  }
})();


/* ── WRITING ON MEDIUM: THE 3 LATEST POSTS ────────────────── */
/* The callout in the Education section shows the three newest articles, refreshed
   on every page load. The feed is read from this site's own endpoint,
   /api/medium - a Pages Function (functions/api/medium.js) that asks Medium for
   the feed server-side and caches it. It used to read a third-party JSON proxy
   (api.rss2json.com), which is what broke the section on 15 Oct 2026: the proxy
   answered 500 while the feed itself was fine, and the list went empty for every
   visitor. Nothing third-party is in this path now.

   The rules that pick the three live in medium-feed.js: the same parseFeed() and
   latestPosts() run in the Function, in this file, and under Node in
   tools/snapshot-medium-fallback.mjs - which regenerates the snapshot this list is
   served with - so the three on screen and the three baked into the page are chosen
   one way rather than two.

   That snapshot is what the note below is for. It used to be two hand-typed articles
   from September, and any failure left them on screen looking current: the section
   disagreed with Medium for weeks and said nothing. The list still stays (the card is
   never empty, and the tool keeps the snapshot honest), but a failed read now says it
   is a snapshot instead of passing three old titles off as the latest. */
(function () {
  'use strict';

  const list = document.querySelector('.medium-recent');
  if (!list) return;
  const feed = window[window.SiteContracts.shims['medium-feed.js'].global];
  if (!feed) return;
  const { FEED_URL, latestPosts } = feed;
  const note = document.getElementById('mediumSnapshotNote');

  /* Hidden in the markup, shown only when the live read fails. During a load the
     list briefly shows the committed snapshot, which is current as of the last deploy,
     and calling that a failure would be wrong. */
  function noteSnapshot(on) {
    if (!note) return;
    note.hidden = !on;
    note.textContent = on
      ? 'Snapshot - the Medium feed could not be read from this page, so these are '
        + 'the newest articles as of ' + (note.dataset.taken || 'the last update') + '.'
      : '';
  }

  fetch(FEED_URL, { cache: 'no-store' })
    .then(res => { if (!res.ok) throw new Error('feed HTTP ' + res.status); return res.json(); })
    .then(data => {
      if (!data || !Array.isArray(data.items)) throw new Error('bad feed payload');
      const latest = latestPosts(data.items);
      if (!latest.length) { noteSnapshot(true); return; } /* keep it, and say so */

      list.textContent = '';
      latest.forEach(it => {
        const li   = document.createElement('li');
        const a    = document.createElement('a');
        const span = document.createElement('span');
        a.href = it.url;
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = it.title;
        span.textContent = it.label;
        li.appendChild(a);
        li.appendChild(span);
        list.appendChild(li);
      });
      if (data.stale) {
        /* The Function answered its last good cached list: real articles, but
           not a fresh read, so say so instead of passing them off as live. */
        if (note) {
          note.hidden = false;
          note.textContent = 'The Medium feed could not be refreshed just now, so these are the newest articles from the last good read.';
        }
      } else {
        noteSnapshot(false);
      }
    })
    .catch(() => noteSnapshot(true));    /* the list stays, and the note says why */
})();


/* ── PROJECTS SPOTLIGHT INDEX ─────────────────────── */
/* Project index rail + detail panel: click or arrow keys (Home/End too) pick a
   project; panels share one grid cell so no JS height measuring is needed. */
(function () {
  'use strict';

  const wrap = document.getElementById('spotWrap');
  if (!wrap) return;

  const tablist = document.getElementById('spotIndex');
  const tabs    = Array.from(wrap.querySelectorAll('.spot-item'));
  const host    = document.getElementById('spotPanels');
  if (!tablist || !tabs.length || !host) return;

  // Both published totals are generated from the panel count, so the heading
  // and the footer can never disagree again.
  const countLabel = document.querySelector('.proj-count-label');
  if (countLabel) countLabel.textContent = tabs.length + ' works';
  const footerCount = document.querySelector('[data-project-count]');
  if (footerCount) footerCount.textContent = String(tabs.length).padStart(2, '0');

  let active = tabs.findIndex(t => t.classList.contains('active'));
  if (active < 0) active = 0;

  /* Only the open panel is in the DOM; the rest clone in from templates. */
  const panelTemplates = new Map();
  wrap.querySelectorAll('template[data-spot-template]').forEach((tpl) => {
    const id = tpl.getAttribute('data-spot-template');
    if (id) panelTemplates.set(id, tpl);
  });
  const panelStore = new Map();
  let shown = active;
  const firstPanel = host.querySelector('.spot-card');
  if (firstPanel) panelStore.set(active, firstPanel);
  const slugs = tabs.map((t, i) => {
    const p = panelStore.get(i) || panelTemplates.get(t.getAttribute('aria-controls'))?.content.querySelector('.spot-card');
    return (p?.querySelector('a[href^="/projects/"]')?.getAttribute('href') || '').split('/')[2] || t.id;
  });

  function showPanel(i) {
    if (i === shown && host.querySelector('.spot-card')) return;
    const current = host.querySelector('.spot-card');
    if (current) {
      current.classList.remove('active');
      current.setAttribute('aria-hidden', 'true');
      panelStore.set(shown, current);
      current.remove();
    }
    let panel = panelStore.get(i);
    if (!panel) {
      const id = tabs[i].getAttribute('aria-controls');
      const tpl = panelTemplates.get(id);
      if (!tpl) return;
      panel = tpl.content.firstElementChild.cloneNode(true);
      panelStore.set(i, panel);
    }
    panel.classList.add('active');
    panel.setAttribute('aria-hidden', 'false');
    host.appendChild(panel);
    shown = i;
  }
  /* ?project= restores a shared pick; history.state.spot still restores Back. */
  const urlProject = new URLSearchParams(location.search).get('project');
  const urlIndex = slugs.indexOf(urlProject);
  const saved = history.state && Number.isInteger(history.state.spot) ? history.state.spot : -1;
  if (urlIndex >= 0) active = urlIndex;
  else if (saved >= 0 && saved < tabs.length) active = saved;

  function setSpot(i, persist) {
    if (i < 0 || i >= tabs.length) return;
    active = i;
    tabs.forEach((t, j) => {
      t.classList.toggle('active', j === i);
      t.setAttribute('aria-selected', String(j === i));
      t.tabIndex = j === i ? 0 : -1;
    });
    showPanel(i);
    if (persist === false) return;
    setUrlParam('project', slugs[i], { spot: i });
  }
  setSpot(active, false);

  tabs.forEach((t, i) => {
    t.tabIndex = i === active ? 0 : -1;
    t.addEventListener('click', () => setSpot(i));
  });

  tablist.addEventListener('keydown', (e) => {
    const n = tabs.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      setSpot((active + 1) % n);
      tabs[active].focus();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setSpot((active - 1 + n) % n);
      tabs[active].focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      setSpot(0);
      tabs[0].focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      setSpot(n - 1);
      tabs[n - 1].focus();
    }
  });

  /* No auto-rotation. The project card is a tab panel and changes only when
     the reader picks a project, so it never moves the page on its own. */
})();


/* ── MOTION SWITCH ─────────────────────────────────── */
/* The footer's control, and the only preference on the page. The OS setting is
   the default (motion-init.js copies it before first paint); this switch lets a
   visitor ask for the calm page on a device whose OS has no opinion, and the
   answer survives a reload.

   The page owns the state, as the component expects: this writes
   <html data-motion> and aria-checked, style.css and every motion block above
   read the attribute, and squish-switch.js only paints the track. The custom
   event is what stops a loop that is already running. */
(function () {
  'use strict';

  const btn = document.getElementById('motionSwitch');
  if (!btn) return;
  const KEY = 'ps-motion';
  const reduce = () => document.documentElement.dataset.motion === 'reduce';

  function apply(on, persist) {
    // The OS ask wins: on a device that already asks for less motion this
    // switch cannot turn the loops back on, so it stays checked and quiet.
    const system = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (system) on = true;
    document.documentElement.dataset.motion = on ? 'reduce' : 'auto';
    btn.setAttribute('aria-checked', on ? 'true' : 'false');
    // The component's thumb is script-driven, so the global CSS above cannot
    // stop its spring; data-ss-motion is its documented opt-out, read on every
    // interaction. Set here so the switch itself is calm under its own answer.
    if (on) btn.setAttribute('data-ss-motion', 'off');
    else btn.removeAttribute('data-ss-motion');
    if (!persist) return;
    try { localStorage.setItem(KEY, on ? 'reduce' : 'auto'); } catch (e) { /* private mode */ }
    document.dispatchEvent(new CustomEvent('motionchange', { detail: { reduce: on } }));
  }

  // The OS can start asking for less motion while this page is open. The
  // switch follows that answer, so it never shows "motion on" over a still page.
  document.addEventListener('motionchange', (e) => {
    const on = e.detail ? !!e.detail.reduce : reduce();
    btn.setAttribute('aria-checked', on ? 'true' : 'false');
    if (on) btn.setAttribute('data-ss-motion', 'off');
    else btn.removeAttribute('data-ss-motion');
  });

  // The markup ships off so a script-less visitor still gets the page; the
  // stored or OS answer is written here, before the component reads it.
  apply(reduce(), false);
  btn.addEventListener('click', () => apply(!reduce(), true));
})();


/* ── SCROLL ISLAND ─────────────────────────────────── */
/* The index of this one long page: seven sections, no URL and no history entry.
   Each section carries data-si-label, because the headings here are set in
   display type with <br> and <em> in them - "Professional<br><em>Experience</em>"
   reads as one word to textContent, and an index of one-word labels is useless.
   The 76px offset is the sticky header, so a chosen section lands below it. */
(function () {
  'use strict';
  if (!window.ScrollIsland) return;
  ScrollIsland.mount(document.body, {
    label: 'Portfolio sections',
    head: 'On this page',
    sections: '#main > section[data-si-label]',
    offset: 76
  });
})();

