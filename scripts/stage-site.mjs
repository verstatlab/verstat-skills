import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REGULAR_FILE = new Set(['100644', '100755']);
const PAGE_PATH = /^pr\/([1-9][0-9]{0,8})\/index\.html$/;

function git(args, encoding) {
  return execFileSync('git', args, { encoding, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 30 });
}

function resolveCommit(ref) {
  const run = spawnSync('git', ['rev-parse', '--verify', '--quiet', '--end-of-options', ref], { encoding: 'utf8' });
  if (run.error) throw run.error;
  if (run.status === 1 && run.stderr === '') return null;
  if (run.status !== 0) throw new Error(`git rev-parse ${ref} failed: ${run.stderr.trim()}`);
  return git(['rev-parse', '--verify', '--end-of-options', `${run.stdout.trim()}^{commit}`], 'utf8').trim();
}

// The branch is never checked out: symlinks, attributes and hooks in it must have no effect.
function listPages(commit) {
  const pages = [];
  let skipped = 0;
  for (const entry of git(['ls-tree', '-r', '-z', '--full-tree', commit], 'utf8').split('\0')) {
    if (!entry) continue;
    const tab = entry.indexOf('\t');
    const [mode, , blob] = entry.slice(0, tab).split(' ');
    const match = PAGE_PATH.exec(entry.slice(tab + 1));
    if (match && REGULAR_FILE.has(mode)) pages.push({ number: match[1], blob });
    else skipped += 1;
  }
  return { pages, skipped };
}

function stageSite(out, ref) {
  if (existsSync(out)) throw new Error(`${out} already exists`);
  const commit = resolveCommit(ref);
  const { pages, skipped } = commit ? listPages(commit) : { pages: [], skipped: 0 };

  mkdirSync(out, { recursive: true });
  const examples = join(root, 'examples');
  for (const name of readdirSync(examples)) {
    if (name.endsWith('.html')) cpSync(join(examples, name), join(out, name));
  }
  for (const { number, blob } of pages) {
    const dir = join(out, 'pr', number);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), git(['cat-file', 'blob', blob]));
  }
  // The names of skipped files stay out of the log: the runner reads commands from it.
  return commit ? `pull request pages: ${pages.length} staged, ${skipped} other files skipped` : `no ${ref}: no pull request pages`;
}

const [out, ref = 'origin/pr-pages', ...rest] = process.argv.slice(2);
if (!out || rest.length) {
  console.error('usage: node scripts/stage-site.mjs <out> [<ref>]');
  process.exit(2);
}
try {
  console.log(stageSite(resolve(out), ref));
}
catch (err) {
  console.error(String(err.stderr || err.message).trim());
  process.exit(1);
}
