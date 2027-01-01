var ASSET_V = (function () {
  try {
    var el = document.currentScript;
    if (!el) { var list = document.getElementsByTagName('script'); el = list[list.length - 1]; }
    var match = el && el.src && el.src.match(/[?&]v=([^&#]+)/);
    return match ? match[1] : '';
  } catch (e) { return ''; }
})();
function assetQuery() { return ASSET_V ? '?v=' + ASSET_V : ''; }

/* Keep tab, project and period choices in the query string without losing the
   other keys or the hash; replaceState keeps one history entry. */
function setUrlParam(k, v, s) {
  var u = new URL(location.href);
  u.searchParams.set(k, v);
  try { history.replaceState(Object.assign({}, history.state, s), '', u.pathname + u.search + u.hash); } catch (e) { /* private mode */ }
}

(function () {
  'use strict';

  /* ── OPENING SPLASH ───────────────────────────────── */
  /* The curtain is decorative and hides itself from CSS alone; this only skips
     it on a repeat visit, holds the page still while it plays, and removes the
     node once it has dissolved. A backstop timer means even a stalled
     animation can't leave the visitor behind it. */
  (function () {
    const splash = document.getElementById('splash');
    if (!splash) return;

    let seen = false;
    try { seen = sessionStorage.getItem('ps-splash-seen') === '1'; } catch (e) {}
    // motion-init.js has already answered this for the page - a stored choice
    // or the OS setting, on <html> before first paint.
    const reduce = document.documentElement.dataset.motion === 'reduce';
    if (seen || reduce) { splash.remove(); return; }
    try { sessionStorage.setItem('ps-splash-seen', '1'); } catch (e) {}

    // Hold the page still while the curtain plays, and pay the scrollbar back:
    // locking the viewport takes the scrollbar away, which would widen the
    // layout by its width and pop every centred element sideways the moment
    // the curtain lifted. Measured before the lock, released with it.
    // Clamped: a scrollbar is ~15-40 CSS px, so anything larger means the
    // measurement is meaningless (an unrendered document) and must be ignored
    // rather than turned into a page-wrecking padding.
    const bar = window.innerWidth - document.documentElement.clientWidth;
    if (bar > 0 && bar <= 64) document.documentElement.style.paddingRight = bar + 'px';
    document.body.classList.add('is-splashing');

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      splash.remove();
      document.body.classList.remove('is-splashing');
      document.documentElement.style.paddingRight = '';
    };

    // Only the curtain's own animation ends the sequence - the child
    // animations bubble their animationend up to #splash too.
    splash.addEventListener('animationend', (e) => {
      if (e.animationName === 'splash-out') finish();
    });
    setTimeout(finish, 700);
  })();


  /* ── MOBILE MENU ─────────────────────────────────── */
  const menuToggle = document.getElementById('menuToggle');
  const mobileNav  = document.getElementById('mobileNav');

  if (menuToggle && mobileNav) {
    /* Same 24-unit grid, 2px round stroke and 18px box as the theme icons. */
    const MENU_ICON = '<svg class="menu-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24"><path d="M4 6h16v2H4zM4 11h16v2H4zM4 16h16v2H4z"/></svg>';
    const CLOSE_ICON = '<svg class="menu-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24"><path d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z"/></svg>';
    menuToggle.addEventListener('click', () => {
      const isOpen = mobileNav.classList.toggle('open');
      menuToggle.setAttribute('aria-expanded', String(isOpen));
      menuToggle.innerHTML = isOpen ? CLOSE_ICON : MENU_ICON;
    });

    mobileNav.querySelectorAll('.mobile-link').forEach(link => {
      link.addEventListener('click', () => {
        mobileNav.classList.remove('open');
        menuToggle.innerHTML = MENU_ICON;
        menuToggle.setAttribute('aria-expanded', 'false');
      });
    });

    document.addEventListener('click', (e) => {
      /* composedPath keeps the button in the path even after its SVG child is
         replaced, so clicking the toggle does not count as an outside click. */
      if (!mobileNav.contains(e.target) && !menuToggle.contains(e.target) &&
          !e.composedPath().includes(menuToggle)) {
        mobileNav.classList.remove('open');
        menuToggle.innerHTML = MENU_ICON;
        menuToggle.setAttribute('aria-expanded', 'false');
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && mobileNav.classList.contains('open')) {
        mobileNav.classList.remove('open');
        menuToggle.innerHTML = MENU_ICON;
        menuToggle.setAttribute('aria-expanded', 'false');
        menuToggle.focus();
      }
    });
  }


  /* ── SCROLL FADE-IN (Relay-style blur + rise) ────── */
  const fadeTargets = document.querySelectorAll(
    '.connect-card, ' +
    '.dash-filters, .dash-card, ' +
    '.exp-block, .spot-wrap, .cert-grid, .edu-entry, ' +
    '.about-body, .medium-callout, ' +
    '.skills-two-col, .footer-grey'
  );

  fadeTargets.forEach(el => el.classList.add('fade-up'));

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15, rootMargin: '0px 0px -30px 0px' }
  );

  fadeTargets.forEach(el => observer.observe(el));



  /* ── STAGGERED DASHBOARD CARD REVEAL ─────────────── */
  /* The inline transition-delay staggers the reveal - but it would also lag
     every later transition (the hover lift) behind the pointer, so drop it
     as soon as the reveal's own transform transition ends. One delegated
     listener covers all cards; transitionend bubbles up to the document. */
  document.querySelectorAll('.dash-card').forEach((card, i) => {
    card.style.transitionDelay = `${i * 70}ms`;
  });
  document.addEventListener('transitionend', (e) => {
    if (e.propertyName === 'transform' && e.target.classList?.contains('dash-card')) {
      e.target.style.transitionDelay = '';
    }
  });


  /* ── ACTIVE NAV (IntersectionObserver, not a scroll listener) ── */
  const navLinks = document.querySelectorAll('nav a');
  const navByHref = new Map(Array.from(navLinks).map(l => [l.getAttribute('href'), l]));

  /* The class is the same active state the colour below has always expressed -
     gooey-nav.js reads it to know which link the pill belongs under, so the
     highlight can slide between sections instead of jumping. */
  const navObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      /* Nested divs are observed too, so a child without a nav link would
         clear the highlight and never restore it - the last entry to report
         decided the colour, and most of them had no link to give it to. Only
         a target that names a nav link may move it. */
      const href = '#' + entry.target.id;
      if (!navByHref.has(href)) return;
      navLinks.forEach(l => { l.style.color = ''; l.classList.remove('active'); });
      const link = navByHref.get(href);
      // --accent-active, not --accent: the active link sits on the nav's soft
      // blob, where the brighter orange measured 2.79:1.
      link.style.color = 'var(--accent-active)';
      link.classList.add('active');
    });
  }, { rootMargin: '-40% 0px -55% 0px' });

  document.querySelectorAll('section[id], div[id], footer[id]').forEach(sec => navObserver.observe(sec));


  /* ── HEADER SHADOW + EDGE BLUR ON SCROLL ─────────── */
  const header   = document.getElementById('site-header');
  const edgeBlur = document.querySelector('.edge-blur');

  /* Both states are edge-triggered: the shadow and the fade only belong on one
     side of their threshold, so nothing is written on a scroll event that does
     not cross it. The old version reassigned two inline styles on every event -
     at trackpad rates that re-parsed a 1005px box-shadow a few hundred times a
     second on the element that carries the blur stack, and repainted the stack
     with it. The shadow is now a class (style.css), and the opacity write is
     guarded by the last value. */
  let shadowOn = null;
  let edgeOn   = null;
  let queued   = false;

  /* Runs for scroll, resize and focus changes - the three things that can
     change whether the edge blur belongs on screen. Every read happens before
     the first write, so the scrollHeight lookup never forces a style or layout
     pass over a document we just dirtied. */
  function syncScrollState() {
    const y = window.scrollY;

    let wantShadow = false;
    let wantEdge   = false;

    if (header) wantShadow = y > 60;

    if (edgeBlur) {
      // Only while there is report left below the fold - the blur is a
      // "more to come" cue, not a permanent frame over the footer. It also
      // steps aside for a focused field, so typing at a form's bottom edge is
      // never hazy.
      const active = document.activeElement;
      const typing = active && active.matches && active.matches('input, textarea, select');
      const remaining = document.documentElement.scrollHeight - (y + window.innerHeight);
      wantEdge = !typing && y > 40 && remaining > 48;
    }

    if (header && wantShadow !== shadowOn) {
      shadowOn = wantShadow;
      header.classList.toggle('is-scrolled', wantShadow);
    }
    if (edgeBlur && wantEdge !== edgeOn) {
      edgeOn = wantEdge;
      edgeBlur.style.opacity = wantEdge ? '1' : '0';
    }
  }

  /* One pass per frame, however many scroll events arrive in it. */
  function queueScrollState() {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(() => {
      queued = false;
      syncScrollState();
    });
  }

  window.addEventListener('scroll', queueScrollState, { passive: true });
  window.addEventListener('resize', queueScrollState, { passive: true });
  document.addEventListener('focusin', syncScrollState);
  document.addEventListener('focusout', syncScrollState);
  syncScrollState();

  /* Images below the fold load on approach. A print made before scrolling
     turns them eager so the snapshot never carries an empty frame. */
  const loadLazyForPrint = () => {
    document.querySelectorAll('img[loading="lazy"]').forEach((img) => {
      img.loading = 'eager';
      if (img.decode) img.decode().catch(() => {});
    });
  };
  window.addEventListener('beforeprint', loadLazyForPrint);

})();


/* ── MICRO-INTERACTIONS (tilt + glare) ──────────────── */
/* Cursor-tracked tilt on certificate cards and a soft glare sweep on the
   dashboard cards - the threeui.com / 21st.dev touch. rAF-throttled,
   pointer-devices only, skipped entirely under prefers-reduced-motion.
   Only CSS custom properties are written here; every visual state lives
   in style.css, so this stays CSP-clean (no inline styles). */
(function () {
  'use strict';

  const finePointer  = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!finePointer) return;

  function trackVars(el, onMove, resetOnLeave) {
    let raf = null;
    el.addEventListener('pointermove', (e) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = null;
        // Checked per frame rather than once at load: the footer switch can turn
        // the tilt off (and back on) while this page is open.
        if (document.documentElement.dataset.motion === 'reduce') return;
        const r  = el.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width;
        const py = (e.clientY - r.top) / r.height;
        onMove(el, px, py);
      });
    });
    if (resetOnLeave) {
      el.addEventListener('pointerleave', () => {
        if (raf) { cancelAnimationFrame(raf); raf = null; }
        el.style.setProperty('--tilt-x', '0deg');
        el.style.setProperty('--tilt-y', '0deg');
      });
    }
  }

  /* Certificates: 3D tilt (max 5deg) + glare position */
  document.querySelectorAll('.cert-card').forEach((card) => {
    trackVars(card, (el, px, py) => {
      el.style.setProperty('--tilt-x', ((0.5 - py) * 5).toFixed(2) + 'deg');
      el.style.setProperty('--tilt-y', ((px - 0.5) * 5).toFixed(2) + 'deg');
      el.style.setProperty('--glare-x', (px * 100).toFixed(1) + '%');
      el.style.setProperty('--glare-y', (py * 100).toFixed(1) + '%');
    }, true);
  });

  /* Dashboard cards: sheen only - the charts stay flat and readable */
  document.querySelectorAll('.dash-card').forEach((card) => {
    trackVars(card, (el, px, py) => {
      el.style.setProperty('--glare-x', (px * 100).toFixed(1) + '%');
      el.style.setProperty('--glare-y', (py * 100).toFixed(1) + '%');
    }, false);
  });
})();


/* ── PROJECT CHARTS ───────────────────────────────── */
/* A project page draws its chart from a small JSON file. The chart code is
   not in the first paint's path: it is added after the load event, on a page
   that has a chart, so the page paints at full speed and a visitor who leaves
   straight away never downloads it. */
(function () {
  if (!document.querySelector('[data-chart]') && !document.querySelector('table.pc-table')) return;
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    if (document.querySelector('[data-chart]')) {
      const script = document.createElement('script');
      script.src = '/project-chart.min.js';
      script.src += assetQuery();
      script.defer = true;
      document.body.appendChild(script);
    }
    // A project page that has the "Every value in the chart" table gets the
    // same sortable headings as the home page's traffic tables.
    if (document.querySelector('table.pc-table')) {
      const tableKit = document.createElement('script');
      tableKit.src = '/data-table.min.js';
      tableKit.src += assetQuery();
      tableKit.defer = true;
      document.body.appendChild(tableKit);
    }
  };
  const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 1200 }) : setTimeout(start, 240));
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', idle);
})();


/* ── TRAFFIC CHARTS ───────────────────────────────── */
/* The day-on-day traffic chart reads one small JSON file written by a scheduled job.
   The section sits far below the first screen, so neither the drawing code nor
   its data is requested until the chart is about to scroll into view. */
(function () {
  const host = document.querySelector('[data-traffic-chart]');
  if (!host) return;
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    const script = document.createElement('script');
    script.src = '/traffic-chart.min.js';
      script.src += assetQuery();
    script.defer = true;
    document.body.appendChild(script);
  };
  const idle = () => {
    const run = () => ('requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 1200 }) : setTimeout(start, 240));
    if (!('IntersectionObserver' in window)) { run(); return; }
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      io.disconnect();
      run();
    }, { rootMargin: '800px 0px' });
    io.observe(host);
  };
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', idle);
})();


/* ── WEEKLY TRAFFIC CHARTS ────────────────────────── */
/* The week-on-week traffic chart reads the static data/traffic-weekly.json file the
   same twice-a-day job writes beside data/traffic.json. Like the daily chart,
   the drawing code is requested only when the chart is about to scroll into view. */
(function () {
  const host = document.querySelector('[data-weekly-chart]');
  if (!host) return;
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    const script = document.createElement('script');
    script.src = '/weekly-chart.min.js';
      script.src += assetQuery();
    script.defer = true;
    document.body.appendChild(script);
  };
  const idle = () => {
    const run = () => ('requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 1200 }) : setTimeout(start, 240));
    if (!('IntersectionObserver' in window)) { run(); return; }
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      io.disconnect();
      run();
    }, { rootMargin: '800px 0px' });
    io.observe(host);
  };
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', idle);
})();


/* ── SYMBIOTE THEME SWITCH ─────────────────────────── */
/* Light is the default. A stored choice (ps-theme) or the header toggle turns
   the warm paper palette into its dark counterpart. When motion is allowed and
   canvas is available, a black symbiote bursts out of the toggle, carries
   branching tendrils across the viewport, flips the theme while the page is
   covered, and draws back into the button. The overlay never takes a pointer
   event, and reduced motion or a failing canvas switches instantly. */
(function () {
  'use strict';

  const root = document.documentElement;
  const btn = document.getElementById('themeToggle');
  if (!btn) return;
  const KEY = 'ps-theme';
  const reduceQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let run = null;
  let drawBroken = false;

  const isDark = () => root.getAttribute('data-theme') === 'dark';
  const wantsCalm = () => (reduceQuery && reduceQuery.matches) || root.dataset.motion === 'reduce';

  function paintTheme(dark) {
    root.classList.add('theme-instant');
    try {
      root.setAttribute('data-theme', dark ? 'dark' : 'light');
      btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', dark ? '#12100c' : '#f6f5f1');
      void root.offsetWidth;
    } finally {
      root.classList.remove('theme-instant');
    }
  }

  function save(dark) {
    try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch (e) { /* private mode */ }
  }

  function stopRun(applyTarget) {
    if (!run) return;
    const state = run;
    run = null;
    cancelAnimationFrame(state.frame);
    if (state.cleanup) state.cleanup();
    if (state.canvas && state.canvas.parentNode) state.canvas.remove();
    if (applyTarget) paintTheme(state.targetDark);
  }

  function makeArms(mobile, far, w, h) {
    let seed = ((Date.now() & 0xffff) ^ (w << 4) ^ (h << 8)) >>> 0;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const count = mobile ? 20 : 34;
    const arms = [];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.34;
      arms.push({
        angle,
        length: far * (0.16 + rand() * 0.24) + (mobile ? 24 : 36),
        width: (mobile ? 9 : 14) + rand() * (mobile ? 7 : 11),
        phase: rand() * Math.PI * 2,
        sway: 0.7 + rand() * 1.1,
        curl: (rand() - 0.5) * 2.2,
        forks: [
          { at: 0.38 + rand() * 0.16, side: rand() < 0.5 ? -1 : 1, len: 0.34 + rand() * 0.2, bend: 0.24 + rand() * 0.34 },
          { at: 0.58 + rand() * 0.16, side: rand() < 0.5 ? -1 : 1, len: 0.26 + rand() * 0.22, bend: 0.3 + rand() * 0.4 }
        ]
      });
    }
    return arms;
  }

  /* One tendril, drawn as a filled ribbon whose width tapers to the tip. */
  function ribbon(ctx, pts, fill, offset, scale) {
    const n = pts.length;
    if (n < 2) return;
    const left = new Array(n);
    const right = new Array(n);
    for (let i = 0; i < n; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(n - 1, i + 1)];
      let dx = next.x - prev.x;
      let dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      const nx = -dy;
      const ny = dx;
      const half = pts[i].r * scale;
      const shift = pts[i].r * offset;
      const mx = pts[i].x + nx * shift;
      const my = pts[i].y + ny * shift;
      left[i] = { x: mx + nx * half, y: my + ny * half };
      right[i] = { x: mx - nx * half, y: my - ny * half };
    }
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (let i = 1; i < n; i++) ctx.lineTo(left[i].x, left[i].y);
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function drawSymbiote(state, p, elapsed) {
    const { ctx, w, h, origin, mobile, arms } = state;
    const cx = origin.x;
    const cy = origin.y;
    const far = state.far;
    const smooth = (u) => u * u * (3 - 2 * u);
    const spread = p < 0.5 ? smooth(p * 2) : smooth((1 - p) * 2);
    const time = elapsed / 1000;
    const wave = time * 5.2;
    const baseR = spread * (far + 70);
    const wobbleAmp = 50 * spread;
    const boundary = (a) => {
      const wob = Math.sin(a * 5 + wave * 0.7) * 0.45
        + Math.sin(a * 9 - wave * 0.5) * 0.3
        + Math.sin(a * 15 + wave) * 0.15
        + Math.sin(a * 23 - wave * 1.3) * 0.1;
      return Math.max(0, baseR + wob * wobbleAmp);
    };

    ctx.clearRect(0, 0, w, h);
    if (spread <= 0.001) return;

    const steps = mobile ? 96 : 144;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const r = boundary(a);
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#050609';
    ctx.fill();

    const sheen = ctx.createRadialGradient(cx, cy, Math.max(0, baseR * 0.5), cx, cy, Math.max(1, baseR + wobbleAmp));
    sheen.addColorStop(0, 'rgba(70,82,100,0)');
    sheen.addColorStop(0.72, 'rgba(70,82,100,0.06)');
    sheen.addColorStop(0.92, 'rgba(105,120,142,0.22)');
    sheen.addColorStop(1, 'rgba(150,166,188,0.32)');
    ctx.fillStyle = sheen;
    ctx.fill();

    const armGrow = Math.min(1, spread * 2);
    const widthScale = Math.min(1, spread * 2.2);
    const detail = mobile ? 12 : 16;
    const forkDetail = mobile ? 8 : 11;

    for (const arm of arms) {
      const a = arm.angle + Math.sin(time * 0.9 + arm.phase) * 0.035;
      const edge = boundary(a);
      const startR = Math.max(0, edge - (mobile ? 18 : 28));
      const reach = arm.length * armGrow * (0.45 + 0.55 * spread)
        * (0.85 + 0.15 * Math.sin(time * 2.2 + arm.phase));
      const tipR = edge + reach;
      if (tipR <= startR + 3) continue;
      const pts = [];
      for (let i = 0; i <= detail; i++) {
        const u = i / detail;
        const r = startR + (tipR - startR) * u;
        const lateral = (Math.sin(u * Math.PI * 1.7 + arm.phase + time * arm.sway) * 0.72
          + Math.sin(u * Math.PI * 4.1 + arm.phase * 1.7 - time * 1.8) * 0.28)
          * (mobile ? 24 : 42) * u * (0.55 + 0.45 * spread)
          + arm.curl * u * u * (mobile ? 28 : 54);
        const ang = a + lateral / Math.max(50, r);
        const taper = Math.pow(1 - u, 1.25);
        const width = Math.max(0.55, arm.width * widthScale * taper
          * (0.78 + 0.22 * Math.sin(u * 9 + arm.phase + time * 3)));
        pts.push({
          x: cx + Math.cos(ang) * r - Math.sin(ang) * lateral * 0.3,
          y: cy + Math.sin(ang) * r + Math.cos(ang) * lateral * 0.3,
          r: width
        });
      }
      ribbon(ctx, pts, '#050609', 0, 1);
      ribbon(ctx, pts, 'rgba(122,138,160,0.22)', -0.28, 0.24);

      for (const fork of arm.forks) {
        const idx = Math.min(detail - 1, Math.max(1, Math.round(fork.at * detail)));
        const base = pts[idx];
        const baseR = Math.hypot(base.x - cx, base.y - cy);
        const baseAng = Math.atan2(base.y - cy, base.x - cx);
        const fLen = reach * fork.len;
        const fPts = [];
        for (let j = 0; j <= forkDetail; j++) {
          const v = j / forkDetail;
          const r = baseR + fLen * v;
          const ang = baseAng + fork.side * fork.bend * v
            + Math.sin(v * 5 + arm.phase + time * 2.4) * 0.08 * v;
          const width = Math.max(0.45, base.r * 0.62 * Math.pow(1 - v, 1.2));
          fPts.push({ x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r, r: width });
        }
        ribbon(ctx, fPts, '#050609', 0, 1);
        ribbon(ctx, fPts, 'rgba(122,138,160,0.18)', 0.26, 0.22);
      }
    }
  }

  function start(nextDark) {
    if (run) stopRun(true);
    save(nextDark);
    if (wantsCalm() || document.hidden || drawBroken || !window.requestAnimationFrame) {
      paintTheme(nextDark);
      return;
    }
    const rect = btn.getBoundingClientRect();
    const w = root.clientWidth || window.innerWidth;
    const h = root.clientHeight || window.innerHeight;
    if (!w || !h) {
      paintTheme(nextDark);
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.className = 'symbiote-veil';
    canvas.setAttribute('aria-hidden', 'true');
    let ctx = null;
    try { ctx = canvas.getContext('2d'); } catch (e) { ctx = null; }
    if (!ctx) {
      drawBroken = true;
      paintTheme(nextDark);
      return;
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineJoin = 'round';
    document.body.appendChild(canvas);

    const origin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    const far = Math.hypot(Math.max(origin.x, w - origin.x), Math.max(origin.y, h - origin.y));
    const mobile = w < 768;
    const state = {
      targetDark: nextDark,
      canvas,
      ctx,
      w,
      h,
      origin,
      far,
      mobile,
      arms: makeArms(mobile, far, w, h),
      duration: mobile ? 1250 : 1600,
      started: performance.now(),
      flipped: false,
      frame: 0
    };
    run = state;

    const onResize = () => stopRun(true);
    const onVisibility = () => { if (document.hidden) stopRun(true); };
    const onCalm = () => { if (wantsCalm()) stopRun(true); };
    const onLost = () => { drawBroken = true; stopRun(true); };
    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('motionchange', onCalm);
    if (reduceQuery) {
      if (reduceQuery.addEventListener) reduceQuery.addEventListener('change', onCalm);
      else if (reduceQuery.addListener) reduceQuery.addListener(onCalm);
    }
    canvas.addEventListener('contextlost', onLost);
    state.cleanup = () => {
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('motionchange', onCalm);
      if (reduceQuery) {
        if (reduceQuery.removeEventListener) reduceQuery.removeEventListener('change', onCalm);
        else if (reduceQuery.removeListener) reduceQuery.removeListener(onCalm);
      }
      canvas.removeEventListener('contextlost', onLost);
    };

    const tick = (now) => {
      if (run !== state) return;
      const p = Math.min(1, (now - state.started) / state.duration);
      if (!state.flipped && p >= 0.5) {
        state.flipped = true;
        paintTheme(nextDark);
      }
      try {
        drawSymbiote(state, p, now - state.started);
      } catch (e) {
        drawBroken = true;
        stopRun(true);
        return;
      }
      if (p >= 1) {
        if (!state.flipped) paintTheme(nextDark);
        stopRun(false);
        return;
      }
      state.frame = requestAnimationFrame(tick);
    };
    state.frame = requestAnimationFrame(tick);
  }

  // motion-init.js settled the stored choice before first paint; mirror it on
  // the button and the browser's theme-color now that the control exists.
  paintTheme(isDark());

  btn.addEventListener('click', () => {
    const nextDark = !(run ? run.targetDark : isDark());
    start(nextDark);
  });

  window.addEventListener('storage', (e) => {
    if (e.key !== KEY && e.key !== null) return;
    if (run) stopRun(false);
    paintTheme(e.key === null ? false : e.newValue === 'dark');
  });
})();

/* ── BELOW-THE-FOLD KITS + HOME BEHAVIOUR ─────────── */
/* The first screen needs only style.css, the inlined gooey-nav.css and
   motion-init.js, gooey-nav.js and this file. Every other kit serves a section
   below the fold, so the loader inserts them after the page's own markup is
   parsed: the inserted scripts keep their dependency order and the load event
   waits for them, without blocking the first paint. It no longer waits for a
   scroll, because a print made before scrolling needs the dashboard built and
   its figures on the paper. Project pages have none of the home markers, so
   they load nothing extra. */
(function () {
  'use strict';

  const home = document.getElementById('connectCard') || document.getElementById('dashboard');
  if (!home) return;

  /* Order matters: site-contracts.js defines the globals the shims publish,
     and home.js reads the kits' globals when it runs last. async=false keeps
     inserted scripts executing in this exact order. */
  const KITS = [
    '/gooey-nav.js',
    '/site-contracts.js',
    '/dash-aggregate.js',
    '/medium-feed.js',
    '/glide-select.js',
    '/jelly-radio.js',
    '/rubber-segment.js',
    '/squish-switch.js',
    '/accordion-gallery.js',
    '/github-activity.js',
    '/analytics-chart.js',
    '/time-undo.js',
    '/stepper.js',
    '/scroll-island.js',
    '/state-machine.js',
    '/app-machines.js',
    '/home.js'
  ];

  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    /* Every below-fold stylesheet has been downloading as print media without
       blocking paint; make them live now, before the kits build their widgets. */
    document.querySelectorAll('link[data-async-css]').forEach((sheet) => { sheet.media = 'all'; });
    KITS.forEach((src) => {
      const script = document.createElement('script');
      script.src = src.replace(/\.js$/, '.min.js') + assetQuery();
      script.async = false;
      document.body.appendChild(script);
    });
  };

  /* Start now, while the page loads: the inserted scripts do not block the
     first paint, and the load event waits for them, so home.js has always run
     by then - a visitor who prints before scrolling (even straight after the
     page loads) gets the dashboard filled by its beforeprint handler and
     every image loaded. */
  start();
})();
