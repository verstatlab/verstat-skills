import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { ROOT, commit, git, i18n, run, tempDir, writeFiles, writePage } from './helpers.mjs';

class El {
  constructor(tag, attrs = {}) {
    this.tag = tag;
    this.attrs = {};
    this.on = {};
    this.children = [];
    this.hidden = false;
    this.offsetTop = 500;
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on')) this.on[k.slice(2)] = v;
      else this.attrs[k] = v === true ? '' : String(v);
    }
  }
  add(children) {
    for (const c of [].concat(children ?? [])) if (c !== null && c !== undefined && c !== false) this.children.push(c);
    return this;
  }
  appendChild(c) { this.children.push(c); }
  replaceChildren(...children) {
    this.children = [];
    this.add(children);
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  addEventListener(k, fn) { this.on[k] = fn; }
  focus() {}
  getBoundingClientRect() { return { top: 0 }; }
  has(cls) { return (this.attrs.class || '').split(' ').includes(cls); }
  all(cls) {
    return this.children.flatMap((c) => (c instanceof El ? [...(c.has(cls) ? [c] : []), ...c.all(cls)] : []));
  }
  querySelector(sel) { return this.all(sel.slice(1))[0] || null; }
  get text() { return this.children.map((c) => (c instanceof El ? c.text : String(c))).join(''); }
}

function client(files, { module = true } = {}) {
  const drawer = new El('div');
  drawer.hidden = true;
  const listeners = {};
  const emitted = [];
  const scrolls = [];
  const window = {
    scrollBy: (...args) => scrolls.push(args),
    verstat: {
      ...i18n(),
      page: { repos: { r: { sha: 'abcdef0123' } }, code: Object.fromEntries(Object.entries(files).map(([path, lines]) => [`r:${path}`, { sha: 'abcdef0', lines }])) },
      el: (tag, attrs, children) => new El(tag, attrs).add(children),
      icon: () => new El('svg'),
      shortSha: (s) => String(s).slice(0, 7),
      copy() {},
      syntax: { highlight: (lines) => lines.map((l) => (l ? [l] : [])) },
      on: (event, fn) => (listeners[event] ||= []).push(fn),
      emit: (event, detail) => {
        emitted.push([event, { ...detail }]);
        (listeners[event] || []).forEach((fn) => fn(detail));
      },
    },
  };
  const document = {
    getElementById: (id) => (id === 'vs-drawer' ? drawer : null),
    addEventListener() {},
    body: { contains: () => false },
  };
  const load = (file) => runInNewContext(readFileSync(join(ROOT, 'client', file), 'utf8'), { window, document });
  load('anchors.js');
  if (module) load('modules/markdown.js');
  const vs = window.verstat;
  vs.anchors.init();
  return {
    vs, drawer, emitted, scrolls,
    open: (path, ...spans) => vs.anchors.open({ repo: 'r', path, ...(spans.length ? { line: spans[0][0], endLine: spans[0][1], spans } : {}) }),
    body: () => drawer.all('vs-drawer-body')[0],
    buttons: () => drawer.all('vs-md-view'),
    formatted: () => drawer.all('vs-md-whole').length === 1 && drawer.all('vs-code').length === 0,
    raw: () => drawer.all('vs-code').length === 1 && drawer.all('vs-md-whole').length === 0,
  };
}

const DOC = [
  '---', 'name: demo', 'title: Demo', '---',
  '# Title', '',
  'A paragraph', 'on two lines.', '',
  '- first', '- second', '',
  '```js', 'const a = 1;', 'const b = 2;', '```', '',
  '| K | V |', '|---|---|', '| a | 1 |', '| b | 2 |', '',
  '> quote', '',
  '```', '```', '',
  'End.',
];

const hitTexts = (c) => c.body().all('vs-hit').map((n) => (n.has('vs-md-row') ? n.children[1].text : n.text));

describe('file popup: formatted / raw', () => {
  test('a Markdown file gets the switch and opens formatted; other files and not embedded ones have no switch', () => {
    const c = client({ 'a.md': DOC, 'b.MARKDOWN': DOC, 'c.js': ['x'], 'd.md': null, 'e.mdx': ['x'] });
    for (const path of ['a.md', 'b.MARKDOWN']) {
      c.open(path);
      assert.ok(c.formatted(), path);
      assert.deepEqual(c.buttons().map((b) => [b.text, b.attrs['aria-pressed']]), [['formatted', 'true'], ['raw', 'false']]);
      const group = c.drawer.all('vs-md-views')[0];
      assert.deepEqual([group.attrs.role, group.attrs['aria-label']], ['group', 'File view']);
    }
    for (const path of ['c.js', 'd.md', 'e.mdx']) {
      c.open(path);
      assert.ok(c.raw(), path);
      assert.equal(c.buttons().length, 0);
    }
    assert.match((c.open('d.md'), c.body().text), /file not embedded/);
  });

  test('without the module a Markdown file is shown as source lines', () => {
    const c = client({ 'a.md': DOC }, { module: false });
    c.open('a.md', [5, 5]);
    assert.ok(c.raw());
    assert.equal(c.buttons().length, 0);
  });

  test('switching repaints the open popup, keeps its buttons and holds for the next file', () => {
    const c = client({ 'a.md': DOC, 'b.md': DOC });
    c.open('a.md', [7, 8]);
    assert.equal(c.body().scrollTop, 380);
    const [formatted, raw] = c.buttons();
    c.body().scrollTop = 0;
    const tops = [100, 140];
    raw.getBoundingClientRect = () => ({ top: tops.shift() ?? 0 });
    raw.on.click();
    assert.deepEqual(c.scrolls, [[0, 40]]);
    assert.ok(c.raw());
    assert.equal(c.body().scrollTop, 380);
    assert.deepEqual(c.buttons(), [formatted, raw]);
    assert.deepEqual([formatted.attrs['aria-pressed'], raw.attrs['aria-pressed']], ['false', 'true']);
    raw.on.click();
    assert.deepEqual(c.emitted, [['markdown:view', { raw: true }]]);
    c.vs.anchors.close();
    c.open('b.md');
    assert.ok(c.raw());
    assert.equal(c.body().scrollTop, 0);
    c.vs.markdown.setRaw(false);
    assert.ok(c.formatted());
  });

  test('a closed popup, or one replaced by another file, is not repainted', () => {
    const c = client({ 'a.md': DOC, 'c.js': ['x'] });
    c.open('a.md');
    c.vs.anchors.close();
    c.vs.markdown.setRaw(true);
    assert.equal(c.drawer.children.length, 0);
    c.open('a.md');
    c.open('c.js');
    const before = c.body().children[0];
    c.vs.markdown.setRaw(false);
    assert.equal(c.body().children[0], before);
  });

  test('anchored lines are marked in the formatted view, or their nearest drawn place', () => {
    const c = client({ 'a.md': DOC, 'blank.md': ['', 'Text.'], 'none.md': [''] });
    const cases = [
      ['heading', [5, 5], ['Title']],
      ['second line of a paragraph', [8, 8], ['A paragraph on two lines.']],
      ['list item', [11, 11], ['•second']],
      ['quote', [23, 23], ['›quote']],
      ['code row', [15, 15], ['const b = 2;']],
      ['opening fence', [13, 13], ['const a = 1;']],
      ['closing fence', [16, 16], ['const b = 2;']],
      ['closing fence and the blank line after it', [16, 17], ['const b = 2;']],
      ['empty code block', [25, 26], ['›quote']],
      ['table head', [18, 18], ['K', 'V']],
      ['table separator', [19, 19], ['K', 'V']],
      ['table row', [21, 21], ['b', '2']],
      ['blank line', [9, 9], ['A paragraph on two lines.']],
      ['front matter row', [3, 3], ['title: Demo']],
      ['front matter opening', [1, 1], ['name: demo']],
      ['front matter closing', [4, 4], ['title: Demo']],
      ['range', [10, 14], ['•first', '•second', 'const a = 1;']],
    ];
    for (const [what, span, texts] of cases) {
      c.open('a.md', span);
      assert.deepEqual(hitTexts(c), texts, what);
    }
    c.open('a.md', [5, 5], [19, 19]);
    assert.deepEqual(hitTexts(c), ['Title', 'K', 'V']);
    c.open('a.md');
    assert.deepEqual(hitTexts(c), []);
    c.open('blank.md', [1, 1]);
    assert.deepEqual(hitTexts(c), ['Text.']);
    c.open('none.md', [1, 1]);
    assert.deepEqual(hitTexts(c), []);
  });

  test('rows carry the source line numbers and no sign column', () => {
    const c = client({ 'a.md': DOC });
    c.open('a.md');
    const rows = c.body().all('vs-md-row');
    assert.ok(rows.every((r) => r.children.length === 2));
    assert.deepEqual(rows.map((r) => Number(r.children[0].text)), [2, 3, 5, 7, 10, 11, 14, 15, 18, 23, 28]);
  });

  test('a rule at the top of a file is not front matter', () => {
    const { vs } = client({});
    const types = (lines) => Array.from(vs.markdown.whole(lines), (b) => b.type);
    assert.deepEqual(types(['---', '', 'Text', '', '---']), ['hr', 'p', 'hr']);
    assert.deepEqual(types(['---', 'name: x', '---', '', 'Text']), ['code', 'p']);
    assert.deepEqual(types(['---', '# note', 'name: x', '---', '', 'Text']), ['code', 'p']);
    assert.deepEqual(types(['---', '## Part', 'Text: x', '---']).slice(0, 2), ['hr', 'h2']);
    assert.deepEqual(types(['---', '# T', 'Note: x', '', 'text', '---', 'more']).slice(0, 2), ['hr', 'h1']);
    assert.deepEqual(types([]), []);
  });
});

describe('the markdown module on a page', () => {
  const dir = tempDir('verstat-mdview-');
  git(dir, 'init', '-q');
  writeFiles(dir, { 'docs/guide.md': '# Guide\n', 'docs/UPPER.MARKDOWN': '# Upper\n', 'src/app.js': 'export const a = 1;\n' });
  const sha = commit(dir);

  function html(path, find) {
    const anchor = { repo: 'r', path, ...(find ? { find } : {}) };
    const page = { schema: 'verstat.page/1', skill: 'explain', question: 'What?', repos: { r: { sha, path: dir } }, blocks: [{ id: 'n', type: 'fixture-note', title: 'N', text: 'T', anchor }] };
    const out = join(tempDir('verstat-out-'), 'page.html');
    const r = run(['build', writePage(page), '-o', out]);
    assert.equal(r.code, 0, r.stderr);
    return readFileSync(out, 'utf8');
  }

  test('is inlined when a Markdown file is embedded, and only then', () => {
    for (const path of ['docs/guide.md', 'docs/UPPER.MARKDOWN']) {
      const page = html(path, '# ');
      assert.equal(page.split('vs.markdown = {').length, 2, path);
      assert.match(page, /\.vs-md-whole \{/);
      assert.match(page, /"markdown\.raw":"raw"/);
    }
    assert.doesNotMatch(html('src/app.js', 'export'), /vs\.markdown = \{|\.vs-md-/);
  });
});
