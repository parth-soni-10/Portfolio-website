/* Data Table - sort any column of a table, in the table's own markup.
 *
 *   <table class="tr-table"> ... </table>    (traffic charts)
 *   <table class="pc-table"> ... </table>    (project pages)
 *
 * Borrowed from uispace's Data table component (MIT, uispace.dev, no pro
 * parts), rebuilt here in plain DOM code so the site keeps its no-framework,
 * no-dependency stack and its own look. Click a column heading once to sort
 * ascending, again for descending, and a third time to put the rows back in
 * their original order. Only one column is sorted at a time.
 *
 * The rows stay real <tr>s and the headings stay real <th>s. A heading that
 * can be sorted holds a real <button>, and the sorted column carries
 * aria-sort, so a keyboard or screen-reader visitor gets the same state a
 * sighted visitor does. Rows glide to their new places with the Web
 * Animations API when motion is allowed, and jump at once when the OS or the
 * footer switch asks for reduced motion.
 *
 * The table needs no data attributes. Each cell is read from its first text
 * run, so a cell that also holds a change line (the traffic tables' "vs
 * yesterday" note) sorts on its value and not on the change. A column is
 * numeric when every row reads as a number, a date when every row reads as a
 * date, and text otherwise; equal values keep the order they arrived in.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DataTable = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TABLE_SELECTOR = 'table.tr-table, table.pc-table, table[data-sortable]';

  /* none -> ascending -> descending -> none (original order). A new column
     always starts at ascending. */
  function directionFor(current, key, newKey) {
    if (!current || current.key !== newKey) return 'ascending';
    if (current.direction === 'ascending') return 'descending';
    return null;
  }

  /* The cell's value is its first non-empty text node: a cell like
     <td>1,507<span class="tr-delta">+835 vs yesterday</span></td> must sort
     on 1,507, not on the run-together textContent. */
  function cellText(cell) {
    if (!cell) return '';
    var nodes = cell.childNodes || [];
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].nodeType === 3) {
        var text = String(nodes[i].textContent || '').trim();
        if (text) return text;
      }
    }
    return String(cell.textContent || '').trim();
  }

  var DATE_RE = /^(?:\d{1,2}\s+)?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}$|^\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}$/i;

  function numberFrom(text) {
    var cleaned = String(text).replace(/[\u20ac$\u00a3,\s]/g, '').replace(/%$/, '');
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
    return Number(cleaned);
  }

  function valueFrom(text) {
    var raw = String(text == null ? '' : text).trim();
    var numeric = numberFrom(raw);
    if (numeric !== null) return { kind: 'number', value: numeric };
    if (DATE_RE.test(raw)) {
      var time = Date.parse(raw);
      if (!isNaN(time)) return { kind: 'date', value: time };
    }
    return { kind: 'text', value: raw.toLowerCase() };
  }

  function columnKind(texts) {
    var kinds = texts.map(function (text) { return valueFrom(text).kind; });
    if (kinds.length && kinds.every(function (kind) { return kind === 'number'; })) return 'number';
    if (kinds.length && kinds.every(function (kind) { return kind === 'date'; })) return 'date';
    return 'text';
  }

  /* entries: [{ text, index }], where index is the row's original position.
     Returns the original indices in their new order. Ties fall back to the
     original index in both directions, so a sort is stable and a third click
     restores exactly the order the table shipped with. */
  function sortEntries(entries, direction) {
    var dir = direction === 'descending' ? -1 : 1;
    var kind = columnKind(entries.map(function (entry) { return entry.text; }));
    var keyed = entries.map(function (entry) {
      var value = valueFrom(entry.text);
      return { index: entry.index, key: kind === 'text' ? String(entry.text).toLowerCase() : value.value };
    });
    keyed.sort(function (a, b) {
      var cmp = kind === 'text'
        ? String(a.key).localeCompare(String(b.key), 'en-IE')
        : a.key - b.key;
      if (cmp === 0) return a.index - b.index;
      return cmp * dir;
    });
    return keyed.map(function (entry) { return entry.index; });
  }

  function motionAllowed() {
    if (typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset
      && document.documentElement.dataset.motion === 'reduce') return false;
    if (typeof window !== 'undefined' && window.matchMedia) {
      try { return !window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return true; }
    }
    return false;
  }

  function enhance(table) {
    if (!table || table.dataset.dtReady === '1') return null;
    var doc = table.ownerDocument || (typeof document !== 'undefined' ? document : null);
    if (!doc) return null;
    var thead = table.tHead;
    var tbody = table.tBodies && table.tBodies[0];
    if (!thead || !tbody || !thead.rows.length) return null;
    var headRow = thead.rows[thead.rows.length - 1];
    var heads = Array.prototype.slice.call(headRow.cells || []);
    if (!heads.length) return null;

    table.dataset.dtReady = '1';
    var original = Array.prototype.slice.call(tbody.rows || []);
    var state = { key: null, direction: null };

    function apply(colIndex, direction) {
      state.key = direction ? colIndex : null;
      state.direction = direction;
      var order;
      if (!direction) {
        order = original.slice();
      } else {
        var entries = original.map(function (row, i) {
          return { text: cellText(row.cells[colIndex]), index: i };
        });
        order = sortEntries(entries, direction).map(function (i) { return original[i]; });
      }
      heads.forEach(function (th, i) {
        if (i === colIndex && direction) th.setAttribute('aria-sort', direction);
        else if (th.hasAttribute('aria-sort')) th.setAttribute('aria-sort', 'none');
      });
      var animate = motionAllowed() && order.length > 1
        && typeof order[0].getBoundingClientRect === 'function'
        && typeof order[0].animate === 'function';
      var first = animate ? order.map(function (row) { return row.getBoundingClientRect().top; }) : null;
      order.forEach(function (row) { tbody.appendChild(row); });
      if (!animate) return;
      order.forEach(function (row, i) {
        var delta = first[i] - row.getBoundingClientRect().top;
        if (Math.abs(delta) < 0.5) return;
        try {
          row.animate(
            [{ transform: 'translateY(' + delta + 'px)' }, { transform: 'translateY(0)' }],
            { duration: 180, easing: 'cubic-bezier(.22,1,.36,1)' }
          );
        } catch (e) { /* motion is decoration; the rows are already in place */ }
      });
    }

    heads.forEach(function (th, col) {
      if (th.hasAttribute('data-dt-skip') || !String(th.textContent || '').trim()) return;
      th.classList.add('dt-th');
      th.setAttribute('aria-sort', 'none');
      var button = doc.createElement('button');
      button.setAttribute('type', 'button');
      button.setAttribute('class', 'dt-sort');
      button.setAttribute('data-sort', String(col));
      while (th.firstChild) button.appendChild(th.firstChild);
      th.appendChild(button);
      button.addEventListener('click', function () {
        apply(col, directionFor(state, state.key, col));
      });
    });

    return { table: table, apply: apply, state: state };
  }

  function scan(rootNode) {
    if (typeof document === 'undefined') return;
    var list = [];
    var scope = rootNode && rootNode.querySelectorAll ? rootNode : null;
    if (scope && scope !== document && scope.matches && scope.matches(TABLE_SELECTOR)) list.push(scope);
    if (scope) list = list.concat(Array.prototype.slice.call(scope.querySelectorAll(TABLE_SELECTOR)));
    if (scope !== document) list = list.concat(Array.prototype.slice.call(document.querySelectorAll(TABLE_SELECTOR)));
    list.forEach(enhance);
  }

  function boot() {
    scan(document);
    if (typeof MutationObserver === 'undefined' || !document.body) return;
    new MutationObserver(function (records) {
      records.forEach(function (record) {
        Array.prototype.forEach.call(record.addedNodes, function (node) {
          if (node.nodeType === 1) scan(node);
        });
      });
    }).observe(document.body, { childList: true, subtree: true });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
  }

  return {
    TABLE_SELECTOR: TABLE_SELECTOR,
    directionFor: directionFor,
    cellText: cellText,
    numberFrom: numberFrom,
    valueFrom: valueFrom,
    columnKind: columnKind,
    sortEntries: sortEntries,
    enhance: enhance,
    scan: scan,
  };
});
