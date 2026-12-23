import assert from 'node:assert/strict';
import { cpSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { wrapRender } from '../src/build.mjs';
import { ROOT, commit, git, i18n, run, tempDir, writePage } from './helpers.mjs';

const COMPONENTS = join(ROOT, 'components');

function shopRepo() {
  const dir = tempDir('verstat-shop-');
  cpSync(join(ROOT, 'test', 'fixtures', 'repos', 'shop'), dir, { recursive: true });
  git(dir, 'init', '-q');
  return { dir, sha: commit(dir, 'shop') };
}

const shop = shopRepo();

function page(names) {
  return {
    schema: 'verstat.page/1',
    skill: 'explain-pr',
    question: 'What names does this PR bring in?',
    repos: { shop: { sha: shop.sha, path: shop.dir } },
    blocks: [{ id: 'names', type: 'naming', names }],
  };
}

const createOrder = {
  id: 'n1',
  name: 'createOrder',
  kind: 'function',
  does: 'Builds a pending order with its items and their total.',
  anchor: { repo: 'shop', path: 'src/orders/order.js', find: 'function createOrder(items) {' },
};

function build(p) {
  const out = join(tempDir('verstat-build-'), 'page.html');
  const r = run(['build', writePage(p), '-o', out], { components: null });
  return { ...r, html: existsSync(out) ? readFileSync(out, 'utf8') : null };
}

function embedded(html) {
  return JSON.parse(html.match(/<script type="application\/json" id="verstat-page">(.*?)<\/script>/s)[1]);
}

function loadRender() {
  const meta = JSON.parse(readFileSync(join(COMPONENTS, 'naming', 'meta.json'), 'utf8'));
  let registered = null;
  runInNewContext(wrapRender('naming', readFileSync(join(COMPONENTS, 'naming', 'render.js'), 'utf8'), meta), {
    verstat: { register: (name, fn, m) => { registered = { name, fn, meta: m }; } },
  });
  return registered;
}

function node(tag, attrs = {}, children = []) {
  const n = { tag, attrs, children: [].concat(children).filter((c) => c != null && c !== '') };
  n.replaceChildren = (...c) => { n.children = c; };
  return n;
}

function find(n, pred, out = []) {
  if (n && typeof n === 'object') {
    if (pred(n)) out.push(n);
    for (const c of n.children) find(c, pred, out);
  }
  return out;
}

function text(n) {
  return typeof n === 'string' ? n : n.children.map(text).join('');
}

function draw(names, lang = 'en') {
  const p = page(names);
  const ctx = {
    ...i18n(lang),
    page: p,
    el: node,
    on: () => {},
    part: (n) => n,
    isInferred: (o) => !!(o && o.source === 'inferred'),
    anchorChip: () => node('anchor-chip'),
    sourceChip: () => node('source-chip'),
  };
  const tree = loadRender().fn(p.blocks[0], ctx);
  return { tree, rows: (t) => find(t, (n) => /vs-nm-row/.test(n.attrs.class || '')) };
}

describe('naming block', () => {
  test('an entry whose line holds its name is confirmed', () => {
    const r = run(['validate', writePage(page([createOrder]))], { components: null });
    assert.equal(r.code, 0, r.stderr);
    assert.doesNotMatch(r.stdout, /inferred:/);
  });

  test('an entry whose line lacks its name is inferred, not rejected, and embedded so', () => {
    const wrong = { ...createOrder, name: 'makeOrder' };
    const r = build(page([wrong]));
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /inferred: \$\.blocks\[0\]\.names\[0\] — src\/orders\/order\.js:8 does not contain name "makeOrder"/);
    assert.equal(embedded(r.html).blocks[0].names[0].source, 'inferred');
  });

  test('the schema rejects an unknown kind, an unknown flag kind and a flag without why', () => {
    for (const bad of [
      { ...createOrder, kind: 'method' },
      { ...createOrder, flag: { kind: 'ugly', why: 'x' } },
      { ...createOrder, flag: { kind: 'vague' } },
    ]) {
      const r = run(['validate', writePage(page([bad]))], { components: null });
      assert.equal(r.code, 1, JSON.stringify(bad));
      assert.match(r.stderr, /\$\.blocks\[0\]\.names\[0\]/);
    }
  });

  test('a file or folder anchored by its path shows no inferred mark; any other inferred entry keeps it', () => {
    const { tree, rows } = draw([
      { id: 'f', name: 'x.ts', kind: 'file', does: 'x', anchor: { repo: 'shop', path: 'src/x.ts' }, source: 'inferred' },
      { id: 'd', name: 'module-runner/', kind: 'file', does: 'z', anchor: { repo: 'shop', path: 'src/module-runner/x.ts' }, source: 'inferred' },
      { id: 'p', name: 'src/x.ts', kind: 'file', does: 'w', anchor: { repo: 'shop', path: 'src/x.ts' }, source: 'inferred' },
      { id: 'q', name: 'y.ts', kind: 'file', does: 'v', anchor: { repo: 'shop', path: 'src/x.ts' }, source: 'inferred' },
      { id: 'g', name: 'run', kind: 'function', does: 'y', anchor: { repo: 'shop', path: 'src/x.ts' }, source: 'inferred' },
    ]);
    const [file, folder, path, other, fn] = rows(tree);
    assert.match(other.attrs.class, /vs-inferred/);
    for (const r of [file, folder, path]) {
      assert.doesNotMatch(r.attrs.class, /vs-inferred/);
      assert.equal(find(r, (n) => n.tag === 'source-chip').length, 0);
    }
    assert.match(fn.attrs.class, /vs-inferred/);
    assert.equal(find(fn, (n) => n.tag === 'source-chip').length, 1);
  });

  test('an empty view cannot be picked; a word marks only whole pieces, and dotted names keep their last word', () => {
    const { tree, rows } = draw([
      { id: 'a', name: 'invalidateId', kind: 'function', does: 'x', anchor: { repo: 'shop', path: 'a.js' } },
      { id: 'b', name: 'server.id', kind: 'external', does: 'y', anchor: { repo: 'shop', path: 'b.js' } },
    ]);
    const words = find(tree, (n) => n.tag === 'button' && /vs-nm-word/.test(n.attrs.class || ''));
    assert.deepEqual(words.map((w) => text(w)), ['id×2']);
    words[0].attrs.onclick();
    const marks = rows(tree).map((r) => find(r, (n) => n.tag === 'mark').map(text));
    assert.deepEqual(marks, [['id'], ['Id']]);
    const view = (label) => find(tree, (n) => n.tag === 'button' && text(n).startsWith(label))[0];
    assert.equal(view('second look').attrs.disabled, '');
    assert.equal(view('all').attrs.disabled, null);
  });

  test('a file row dimmed for a word marks nothing in its extension', () => {
    const { tree, rows } = draw([
      { id: 'a', name: 'tsConfig', kind: 'variable', does: 'x', anchor: { repo: 'shop', path: 'a.js' } },
      { id: 'b', name: 'loadTs', kind: 'function', does: 'y', anchor: { repo: 'shop', path: 'a.js' } },
      { id: 'c', name: 'foo.ts', kind: 'file', does: 'z', anchor: { repo: 'shop', path: 'foo.ts' } },
    ]);
    find(tree, (n) => n.tag === 'button' && text(n).startsWith('ts×'))[0].attrs.onclick();
    const file = rows(tree).find((r) => text(r).includes('foo.ts'));
    assert.match(file.attrs.class, /vs-nm-dim/);
    assert.equal(find(file, (n) => n.tag === 'mark').length, 0);
  });

  test('the public count agrees with its number in Ukrainian', () => {
    const one = { id: 'a', name: 'a', kind: 'variable', does: 'x', public: true, anchor: { repo: 'shop', path: 'a.js' } };
    const { tree } = draw([one, { ...one, id: 'b', name: 'b' }, { ...one, id: 'c', name: 'c' }], 'uk');
    assert.match(text(tree), /3 публічні/);
  });

  test('renders nothing when names is empty', () => {
    const registered = loadRender();
    assert.equal(registered.name, 'naming');
    const p = page([]);
    const ctx = { ...i18n(), page: p, el: () => ({}), on: () => {}, part: (n) => n, isInferred: () => false };
    assert.equal(registered.fn(p.blocks[0], ctx), null);
  });
});
