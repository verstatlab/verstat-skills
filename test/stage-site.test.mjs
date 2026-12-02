import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { describe, test } from 'node:test';
import { ROOT, commit, git, tempDir, writeFiles } from './helpers.mjs';

const EXAMPLES = readdirSync(join(ROOT, 'examples')).filter((name) => name.endsWith('.html')).sort();

function pagesRepo(files, prepare = () => {}) {
  const dir = tempDir('verstat-pages-');
  git(dir, 'init', '-q', '-b', 'pr-pages', '--template=');
  writeFiles(dir, files);
  prepare(dir);
  commit(dir);
  return dir;
}

function stage(repo, { out = join(tempDir('verstat-site-'), '_site'), ref = 'pr-pages' } = {}) {
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'stage-site.mjs'), out, ref], { cwd: repo, encoding: 'utf8' });
  return { out, code: r.status, stdout: r.stdout, stderr: r.stderr };
}

describe('scripts/stage-site.mjs', () => {
  test('stages only the examples when the branch does not exist', () => {
    const r = stage(pagesRepo({ 'README.md': 'x' }), { ref: 'origin/pr-pages' });
    assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(readdirSync(r.out).sort(), EXAMPLES);
    for (const name of EXAMPLES) assert.deepEqual(readFileSync(join(r.out, name)), readFileSync(join(ROOT, 'examples', name)));
    assert.match(r.stdout, /no origin\/pr-pages/);
  });

  test('stages the pages next to the examples', () => {
    const r = stage(pagesRepo({ 'pr/6/index.html': '<p>six</p>', 'pr/10/index.html': '<p>ten</p>' }));
    assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(readdirSync(r.out).sort(), [...EXAMPLES, 'pr'].sort());
    assert.deepEqual(readdirSync(join(r.out, 'pr')).sort(), ['10', '6']);
    assert.equal(readFileSync(join(r.out, 'pr', '6', 'index.html'), 'utf8'), '<p>six</p>');
    assert.equal(readFileSync(join(r.out, 'pr', '10', 'index.html'), 'utf8'), '<p>ten</p>');
  });

  test('skips everything that is not a regular file at pr/<number>/index.html', () => {
    const repo = pagesRepo({
      'pr/6/index.html': 'six',
      'pr/6/extra.js': 'x',
      'pr/06/index.html': 'x',
      'pr/0/index.html': 'x',
      'pr/abc/index.html': 'x',
      'pr/1234567890/index.html': 'x',
      'pr/8/##[add-mask]x/index.html': 'x',
      'pr/9/a/index.html': 'x',
      'pr/index.html': 'x',
      'index.html': 'x',
      'showcase.html': 'x',
    }, (dir) => {
      writeFiles(dir, { 'pr/7/note.txt': 'x' });
      symlinkSync('/etc/hosts', join(dir, 'pr', '7', 'index.html'));
    });
    const r = stage(repo);
    assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(readdirSync(join(r.out, 'pr')).sort(), ['6']);
    assert.deepEqual(readdirSync(join(r.out, 'pr', '6')), ['index.html']);
    assert.deepEqual(readFileSync(join(r.out, 'showcase.html')), readFileSync(join(ROOT, 'examples', 'showcase.html')));
    assert.equal(r.stdout, 'pull request pages: 1 staged, 12 other files skipped\n');
    assert.equal(r.stderr, '');
  });

  test('refuses an output path that exists and leaves it as it is', () => {
    const out = tempDir('verstat-site-');
    const r = stage(pagesRepo({ 'pr/6/index.html': 'six' }), { out });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /already exists/);
    assert.deepEqual(readdirSync(out), []);
  });

  test('fails for a ref that is not a commit', () => {
    const r = stage(pagesRepo({ 'pr/6/index.html': 'six' }), { ref: 'pr-pages:pr/6/index.html' });
    assert.equal(r.code, 1);
    assert.equal(existsSync(r.out), false);
  });

  test('fails outside a git repository instead of staging without the pages', () => {
    const r = stage(tempDir('verstat-nogit-'));
    assert.equal(r.code, 1);
    assert.equal(existsSync(r.out), false);
  });
});

describe('.github/workflows/pages.yml', () => {
  const yml = readFileSync(join(ROOT, '.github', 'workflows', 'pages.yml'), 'utf8');

  test('can be dispatched and takes the pages from pr-pages', () => {
    assert.match(yml, /^ {2}workflow_dispatch:/m);
    assert.match(yml, /refs\/heads\/pr-pages/);
    assert.match(yml, /node scripts\/stage-site\.mjs _site origin\/pr-pages/);
  });

  test('has only the permissions a Pages deploy needs', () => {
    const block = /^permissions:\n((?: {2}.+\n)+)/m.exec(yml)[1];
    assert.deepEqual(block.trim().split(/\n\s*/), ['contents: read', 'pages: write', 'id-token: write']);
    assert.equal(yml.match(/permissions:/g).length, 1);
    assert.ok(!yml.includes('pull_request_target'));
    assert.ok(!yml.includes('secrets.'));
  });
});
