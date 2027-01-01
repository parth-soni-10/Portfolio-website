/* The sortable-table kit (data-table.js). The pure helpers are pinned on real
 * values from the site (commas, currency, dates, the "vs yesterday" delta that
 * shares a cell with the number) and the kit is run against a small fake DOM to
 * pin the whole contract: heading buttons, aria-sort, three clicks, one sorted
 * column at a time, the original order restored, and no double enhance.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import DataTable from '../data-table.js';

class FakeNode {
  constructor(tag, text) {
    this.tagName = tag ? tag.toUpperCase() : null;
    this.nodeType = tag ? 1 : 3;
    this.childNodes = [];
    this.parentNode = null;
    this.attrs = Object.create(null);
    this.listeners = Object.create(null);
    this.className = '';
    this.dataset = {};
    this.style = {};
    this._text = tag ? '' : (text == null ? '' : String(text));
    if (tag && text != null) this.appendChild(new FakeNode(null, text));
    this.offsetHeight = 30;
    this.offsetTop = 0;
    const self = this;
    this.classList = {
      add(name) { const list = self.className.split(/\s+/).filter(Boolean); if (!list.includes(name)) list.push(name); self.className = list.join(' '); },
      remove(name) { self.className = self.className.split(/\s+/).filter((n) => n && n !== name).join(' '); },
      contains(name) { return self.className.split(/\s+/).includes(name); }
    };
  }
  get textContent() { return this.nodeType === 3 ? this._text : this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(value) { this.childNodes = []; if (value !== '' && value != null) this.appendChild(new FakeNode(null, value)); }
  get firstChild() { return this.childNodes[0] || null; }
  appendChild(child) {
    if (child.parentNode) {
      const at = child.parentNode.childNodes.indexOf(child);
      if (at >= 0) child.parentNode.childNodes.splice(at, 1);
    }
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }
  get cells() { return this.childNodes.filter((c) => c.nodeType === 1); }
  get rows() { return this.cells; }
  get tHead() { return this.cells.find((c) => c.tagName === 'THEAD') || null; }
  get tBodies() { return this.cells.filter((c) => c.tagName === 'TBODY'); }
  setAttribute(name, value) { this.attrs[name] = String(value); if (name === 'class') this.className = String(value); }
  getAttribute(name) { return name in this.attrs ? this.attrs[name] : null; }
  hasAttribute(name) { return name in this.attrs; }
  addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); }
  click() { (this.listeners.click || []).forEach((fn) => fn({ target: this, preventDefault() {} })); }
  getBoundingClientRect() { return { top: this.offsetTop, height: this.offsetHeight }; }
}

function buildTable() {
  const ownerDocument = { createElement: (tag) => new FakeNode(tag), documentElement: { dataset: {} } };
  const table = new FakeNode('table');
  table.ownerDocument = ownerDocument;
  table.className = 'tr-table';
  const thead = new FakeNode('thead');
  const headRow = new FakeNode('tr');
  ['Day', 'Page views', 'Visits'].forEach((label) => {
    const th = new FakeNode('th');
    th.appendChild(new FakeNode(null, label));
    headRow.appendChild(th);
  });
  thead.appendChild(headRow);
  const tbody = new FakeNode('tbody');
  [['16 December 2026', '1,507', '672'], ['15 December 2026', '672', '300'], ['4 December 2026', '99', '1,040']].forEach(([day, views, visits]) => {
    const tr = new FakeNode('tr');
    [day, views, visits].forEach((text, col) => {
      const td = new FakeNode('td');
      td.appendChild(new FakeNode(null, text));
      if (col === 1) {
        const delta = new FakeNode('span', '+1,000 vs yesterday');
        delta.className = 'tr-delta';
        td.appendChild(delta);
      }
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(thead);
  table.appendChild(tbody);
  return table;
}

const days = (table) => table.tBodies[0].rows.map((r) => r.cells[0].textContent.split(' ')[0]);
const sortHeads = (table) => table.tHead.rows[0].cells.map((th) => th.getAttribute('aria-sort'));

test('directionFor cycles none -> ascending -> descending -> none and restarts on a new column', () => {
  const a = DataTable.directionFor({ key: null, direction: null }, null, 1);
  assert.equal(a, 'ascending');
  const b = DataTable.directionFor({ key: 1, direction: 'ascending' }, 1, 1);
  assert.equal(b, 'descending');
  const c = DataTable.directionFor({ key: 1, direction: 'descending' }, 1, 1);
  assert.equal(c, null);
  const d = DataTable.directionFor({ key: 1, direction: 'ascending' }, 1, 0);
  assert.equal(d, 'ascending');
});

test('cells sort on their value, not on the change line beside it', () => {
  const cell = new FakeNode('td');
  cell.appendChild(new FakeNode(null, '1,507'));
  const delta = new FakeNode('span', '+835 vs yesterday');
  cell.appendChild(delta);
  assert.equal(cell.textContent, '1,507+835 vs yesterday');
  assert.equal(DataTable.cellText(cell), '1,507');
  assert.equal(DataTable.numberFrom('1,507'), 1507);
  assert.equal(DataTable.numberFrom('\u20ac203.60'), 203.6);
  assert.equal(DataTable.numberFrom('12%'), 12);
  assert.equal(DataTable.numberFrom('no change'), null);
});

test('column kinds: numbers, dates and text are told apart', () => {
  assert.equal(DataTable.valueFrom('16 December 2026').kind, 'date');
  assert.equal(DataTable.valueFrom('2024').kind, 'number');
  assert.equal(DataTable.valueFrom('Game Hours').kind, 'text');
  assert.equal(DataTable.columnKind(['1,507', '672', '99']), 'number');
  assert.equal(DataTable.columnKind(['16 December 2026', '4 December 2026']), 'date');
  assert.equal(DataTable.columnKind(['Dublin, Ireland', 'Singapore']), 'text');
});

test('sortEntries is stable in both directions and reads dates in calendar order', () => {
  assert.deepEqual(DataTable.sortEntries([{ text: '1,507', index: 0 }, { text: '99', index: 1 }, { text: '672', index: 2 }], 'ascending'), [1, 2, 0]);
  assert.deepEqual(DataTable.sortEntries([{ text: '1,507', index: 0 }, { text: '99', index: 1 }, { text: '672', index: 2 }], 'descending'), [0, 2, 1]);
  assert.deepEqual(DataTable.sortEntries([{ text: '5', index: 0 }, { text: '5', index: 1 }, { text: '1', index: 2 }], 'descending'), [0, 1, 2]);
  assert.deepEqual(DataTable.sortEntries([{ text: '16 December 2026', index: 0 }, { text: '4 December 2026', index: 1 }, { text: '23 November 2026', index: 2 }], 'ascending'), [2, 1, 0]);
});

test('enhance adds a real button per heading and leaves the heading text alone', () => {
  const table = buildTable();
  const kit = DataTable.enhance(table);
  assert.ok(kit);
  const heads = table.tHead.rows[0].cells;
  assert.deepEqual(heads.map((th) => th.textContent), ['Day', 'Page views', 'Visits']);
  assert.deepEqual(sortHeads(table), ['none', 'none', 'none']);
  heads.forEach((th, i) => {
    assert.ok(th.classList.contains('dt-th'), `heading ${i} is marked`);
    const button = th.cells[0];
    assert.equal(button.tagName, 'BUTTON');
    assert.equal(button.getAttribute('type'), 'button');
    assert.ok(button.classList.contains('dt-sort'));
    assert.equal(button.getAttribute('data-sort'), String(i));
    assert.equal(button.textContent, ['Day', 'Page views', 'Visits'][i]);
  });
  assert.equal(DataTable.enhance(table), null, 'a second call does not wrap the buttons again');
});

test('three clicks sort the column, reverse it and restore the original rows', () => {
  const table = buildTable();
  DataTable.enhance(table);
  const original = days(table);
  assert.deepEqual(original, ['16', '15', '4']);
  const views = table.tHead.rows[0].cells[1].cells[0];

  views.click();
  assert.equal(table.tHead.rows[0].cells[1].getAttribute('aria-sort'), 'ascending');
  assert.deepEqual(days(table), ['4', '15', '16']);
  assert.deepEqual(sortHeads(table), ['none', 'ascending', 'none']);

  views.click();
  assert.equal(table.tHead.rows[0].cells[1].getAttribute('aria-sort'), 'descending');
  assert.deepEqual(days(table), ['16', '15', '4']);

  views.click();
  assert.deepEqual(sortHeads(table), ['none', 'none', 'none']);
  assert.deepEqual(days(table), original);
});

test('only one column sorts at a time and a date column sorts by date', () => {
  const table = buildTable();
  DataTable.enhance(table);
  const heads = table.tHead.rows[0].cells;
  heads[1].cells[0].click();
  heads[0].cells[0].click();
  assert.deepEqual(sortHeads(table), ['ascending', 'none', 'none']);
  assert.deepEqual(days(table), ['4', '15', '16']);
  heads[2].cells[0].click();
  assert.deepEqual(sortHeads(table), ['none', 'none', 'ascending']);
  const visits = table.tBodies[0].rows.map((r) => r.cells[2].textContent);
  assert.deepEqual(visits, ['300', '672', '1,040']);
});

test('the kit and the page agree on the wiring and the reduced-motion rules', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
  const kit = read('data-table.js');
  const script = read('script.js');
  const css = read('style.css');
  const runtime = read('tools/check-css.mjs');
  const workflow = read('.github/workflows/check.yml');

  assert.ok(kit.includes('MIT'), 'the uispace idea keeps its MIT note');
  const code = kit.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(code, /\b(?:fetch|importScripts)\s*\(/, 'the kit makes no network request');
  assert.doesNotMatch(code, /\brequire\s*\(|\bfrom\s+['"]/, 'the kit loads no package');

  assert.match(script, /'\/data-table\.js'/);
  const kits = script.match(/const KITS = \[([\s\S]*?)\];/)[1].match(/'[^']+'/g);
  const dataAt = kits.indexOf("'/data-table.js'");
  assert.ok(dataAt > kits.indexOf("'/app-machines.js'"), 'data-table loads after the shared shims');
  assert.equal(dataAt, kits.length - 2, 'data-table loads just before home.js');
  assert.match(script, /document\.querySelector\('table\.pc-table'\)/, 'project pages load the kit for their value table');
  assert.match(script, /tableKit\.src = '\/data-table\.min\.js'/);

  assert.match(css, /\.dt-sort\s*\{[^}]*min-height:\s*44px/s, 'the heading button keeps a 44px touch target');
  assert.match(css, /\.dt-th\[aria-sort="ascending"\] \.dt-sort::after\s*\{[^}]*\\2191/s);
  assert.match(css, /\.dt-th\[aria-sort="descending"\] \.dt-sort::after\s*\{[^}]*\\2193/s);
  assert.match(runtime, /built\('data-table\.js builds the sortable headings', 'dt-sort dt-th'\)/);
  assert.match(workflow, /node --check data-table\.js/);
  assert.match(kit, /dataset\.motion === 'reduce'/, 'the footer motion switch also retires the glide');
  assert.match(kit, /prefers-reduced-motion: reduce/);
});
