import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { ROOT, i18n } from './helpers.mjs';

class El {
  constructor(tag, attrs = {}) {
    this.tag = tag;
    this.attrs = { ...(attrs || {}) };
    this.children = [];
    this.parent = null;
    this.isConnected = true;
  }
  add(children) {
    for (const c of [].concat(children ?? [])) if (c !== null && c !== undefined && c !== false) this.appendChild(c);
    return this;
  }
  appendChild(c) {
    if (c instanceof El) c.parent = this;
    this.children.push(c);
  }
  insertAdjacentElement(where, node) {
    assert.equal(where, 'afterend');
    const siblings = this.parent.children;
    node.parent = this.parent;
    siblings.splice(siblings.indexOf(this) + 1, 0, node);
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  has(cls) { return (this.attrs.class || '').split(' ').includes(cls) || this.tag === cls; }
  all(sel) {
    return this.children.flatMap((c) => (c instanceof El ? [...(c.has(sel) ? [c] : []), ...c.all(sel)] : []));
  }
  querySelector(sel) { return this.all(sel.replace(/^\./, ''))[0] || null; }
}

function mountInto(root) {
  const listeners = {};
  const window = {
    localStorage: { getItem: () => null, setItem() {} },
    verstat: {
      ...i18n(),
      page: { question: 'q', repos: {} },
      el: (tag, attrs, children) => new El(tag, attrs).add(children),
      on: (event, fn) => (listeners[event] ||= []).push(fn),
    },
  };
  const document = { getElementById: (id) => (id === 'verstat-root' ? root : null) };
  runInNewContext(readFileSync(join(ROOT, 'client', 'modules', 'read.js'), 'utf8'), { window, document, setTimeout: () => {} });
  window.verstat.read.register('r/a.js');
  window.verstat.read.register('r/b.js');
  listeners.ready.forEach((fn) => fn());
}

describe('reading progress in the brief', () => {
  test('a PR brief gets it on its own line after the stats line, not inside it', () => {
    const root = new El('div');
    const brief = new El('div', { class: 'vs-brief' });
    root.appendChild(brief);
    brief.add([new El('h1'), new El('div', { class: 'vs-brief-stats' }), new El('p', { class: 'vs-brief-answer' })]);
    mountInto(root);
    const stats = brief.querySelector('.vs-brief-stats');
    assert.equal(stats.all('vs-read').length, 0);
    const order = brief.children.map((c) => c.attrs.class || c.tag);
    assert.deepEqual(order, ['h1', 'vs-brief-stats', 'vs-read-line', 'vs-brief-answer']);
    assert.equal(brief.children[2].all('vs-read').length, 1);
  });

  test('a brief without a stats line gets it after the h1', () => {
    const root = new El('div');
    const brief = new El('div', { class: 'vs-brief' });
    root.appendChild(brief);
    brief.add([new El('h1'), new El('p', { class: 'vs-brief-answer' })]);
    mountInto(root);
    assert.deepEqual(brief.children.map((c) => c.attrs.class || c.tag), ['h1', 'vs-read-line', 'vs-brief-answer']);
  });

  test('the brief line is hidden where the rail shows the same counter', () => {
    const source = (...path) => readFileSync(join(ROOT, 'client', ...path), 'utf8');
    const line = source('modules', 'read.css').match(/@media \(min-width:\s*(\d+px)\)\s*\{\s*body\.vs-has-route\s+\.vs-read-line\s*\{\s*display:\s*none/);
    const query = source('route.js').match(/RAIL_QUERY\s*=\s*'\(min-width:\s*(\d+px)\)'/);
    const rail = source('verstat.css').match(/@media \(min-width:\s*(\d+px)\)\s*\{\s*body\.vs-has-route\s+#vs-rail\s*\{/);
    assert.ok(line && query && rail);
    assert.equal(line[1], rail[1]);
    assert.equal(query[1], rail[1]);
  });
});
