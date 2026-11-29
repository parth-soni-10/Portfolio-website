/* Explicit state for the portfolio's own flows.
 *
 * Each machine reads what the page already writes and names it. The page stays
 * authoritative; this is the vocabulary CSS, tests and agents share.
 *
 *   splash     playing -> done        the opening curtain
 *   nav        closed <-> open        the mobile menu
 *   motion     full <-> reduce        the visitor's motion preference
 *   dashboard  loading | live | snapshot
 *   medium     loading | live | snapshot
 */
(function () {
  'use strict';

  var SM = window.StateMachine;
  if (!SM) return;

  var root = document.documentElement;

  /* 1. The curtain is decorative: body.is-splashing holds the page still while
        it plays and #splash is removed when it finishes. A repeat visit or a
        reduced-motion visitor removes it before this file runs. */
  SM.mirror('splash', {
    initial: 'playing',
    states: {
      playing: { on: { FINISH: 'done', SKIP: 'done' } },
      done: { on: { REPLAY: 'playing' } }
    },
    read: function () {
      var splash = document.getElementById('splash');
      if (!splash) return 'done';
      return document.body.classList.contains('is-splashing') ? 'playing' : 'done';
    },
    watch: { el: document.body, options: { attributes: true, attributeFilter: ['class'], childList: true } }
  }, document.body);

  /* 2. Mobile menu. The trigger already carries aria-expanded, so the machine
        reads the accessible state rather than the class. */
  var menuToggle = document.getElementById('menuToggle');
  if (menuToggle) {
    SM.mirror('nav', {
      initial: menuToggle.getAttribute('aria-expanded') === 'true' ? 'open' : 'closed',
      states: {
        closed: { on: { OPEN: 'open' } },
        open: { on: { CLOSE: 'closed' } }
      },
      read: function () {
        return menuToggle.getAttribute('aria-expanded') === 'true' ? 'open' : 'closed';
      },
      watch: { el: menuToggle, options: { attributes: true, attributeFilter: ['aria-expanded'] } }
    }, menuToggle);
  }

  /* 3. Motion is a two-state preference motion-init.js settles before first
        paint; data-motion carries 'auto' for the default, which this names
        'full' so the pair reads as a state, not a CSS value. */
  SM.mirror('motion', {
    initial: root.getAttribute('data-motion') === 'reduce' ? 'reduce' : 'full',
    states: {
      full: { on: { REDUCE: 'reduce' } },
      reduce: { on: { RESTORE: 'full' } }
    },
    read: function () {
      return root.getAttribute('data-motion') === 'reduce' ? 'reduce' : 'full';
    },
    watch: { el: root, options: { attributes: true, attributeFilter: ['data-motion'] } }
  }, root);

  /* 4. The dashboard section has three honest states and no error state: a
        failed store read is shown as the embedded snapshot, with the note that
        says so. The note is the signal. */
  var dashboard = document.getElementById('dashboard');
  if (dashboard) {
    SM.mirror('dashboard', {
      initial: 'loading',
      states: {
        loading: { on: { LIVE: 'live', SNAPSHOT: 'snapshot' } },
        live: { on: { SNAPSHOT: 'snapshot' } },
        snapshot: { on: { LIVE: 'live' } }
      },
      read: function () {
        var note = document.getElementById('dashSnapshotNote');
        if (note && !note.hidden) return 'snapshot';
        var total = document.getElementById('dashTotalTitles');
        return total && /\d/.test(total.textContent) ? 'live' : 'loading';
      },
      watch: [
        { el: document.getElementById('dashSnapshotNote'), options: { attributes: true, attributeFilter: ['hidden'] } },
        { el: document.getElementById('dashTotalTitles'), options: { childList: true, characterData: true, subtree: true } }
      ]
    }, dashboard);
  }

  /* 5. The Medium list has the same shape: a live read, or the committed
        snapshot with a note. An empty list that is still loading is neither. */
  var medium = document.querySelector('.medium-recent');
  if (medium) {
    SM.mirror('medium', {
      initial: 'loading',
      states: {
        loading: { on: { LIVE: 'live', SNAPSHOT: 'snapshot' } },
        live: { on: { SNAPSHOT: 'snapshot' } },
        snapshot: { on: { LIVE: 'live' } }
      },
      read: function () {
        var note = document.getElementById('mediumSnapshotNote');
        if (note && !note.hidden) return 'snapshot';
        return medium.textContent.trim().length > 0 ? 'live' : 'loading';
      },
      watch: [
        { el: document.getElementById('mediumSnapshotNote'), options: { attributes: true, attributeFilter: ['hidden'] } },
        { el: medium, options: { childList: true, characterData: true, subtree: true } }
      ]
    }, medium);
  }
})();
