import assert from 'node:assert/strict';
import { cpSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { describe, test } from 'node:test';
import { bundle, SKILL_COPY_ENTRIES, skillCopy, skillNames } from '../scripts/bundle.mjs';
import { BIN, commit, git, ROOT, run, tempDir, writePage } from './helpers.mjs';

describe('bin/verstat.mjs', () => {
  test('is the bundle of src/ (run `npm run build` after changing src/)', () => {
    assert.equal(readFileSync(BIN, 'utf8'), bundle(join(ROOT, 'src', 'cli.mjs')));
  });

  test('imports nothing but node: builtins', () => {
    const specs = [...readFileSync(BIN, 'utf8').matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
    assert.ok(specs.length > 0);
    for (const spec of specs) assert.match(spec, /^node:/);
  });

  test('runs from a copy of the plugin with no node_modules', () => {
    const copy = tempDir('verstat-plugin-');
    for (const dir of ['bin', 'client', 'vendor', '.claude-plugin']) cpSync(join(ROOT, dir), join(copy, dir), { recursive: true });
    assert.equal(existsSync(join(copy, 'node_modules')), false);
    const r = run(['schema', 'fixture-note'], { bin: join(copy, 'bin', 'verstat.mjs'), cwd: copy });
    assert.equal(r.code, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).properties.type.const, 'fixture-note');
  });

  test('refuses a top-level name that clashes with a node: import', () => {
    const dir = tempDir('verstat-bundle-');
    writeFileSync(join(dir, 'a.mjs'), "import { resolve } from 'node:path';\nimport { other } from './b.mjs';\nexport const x = resolve(other);\n");
    writeFileSync(join(dir, 'b.mjs'), "export function resolve() {}\nexport const other = '.';\n");
    assert.throws(() => bundle(join(dir, 'a.mjs')), /"resolve" is declared at top level in both the import from node:path and/);
    writeFileSync(join(dir, 'b.mjs'), "import { join as resolve } from 'node:path';\nexport const other = '.';\n");
    assert.throws(() => bundle(join(dir, 'a.mjs')), /"resolve" is imported from both/);
  });

  test('refuses an aliased or namespace relative import', () => {
    const dir = tempDir('verstat-bundle-');
    writeFileSync(join(dir, 'b.mjs'), 'export const other = 1;\n');
    writeFileSync(join(dir, 'a.mjs'), "import { other as o } from './b.mjs';\nexport const x = o;\n");
    assert.throws(() => bundle(join(dir, 'a.mjs')), /relative imports must be a plain \{ a, b \} list/);
    writeFileSync(join(dir, 'a.mjs'), "import * as b from './b.mjs';\nexport const x = b.other;\n");
    assert.throws(() => bundle(join(dir, 'a.mjs')), /relative imports must be a plain/);
  });
});

describe('skill copies (skills/<name>/)', () => {
  const expected = skillCopy();
  const committed = (dir) => {
    const found = [];
    const walk = (rel) => {
      const full = join(dir, rel);
      if (!existsSync(full)) return;
      if (!statSync(full).isDirectory()) return found.push(rel);
      for (const name of readdirSync(full)) if (!name.startsWith('.')) walk(`${rel}/${name}`);
    };
    for (const entry of SKILL_COPY_ENTRIES) walk(entry);
    return found.sort();
  };

  test('the skill copies cover explain and explain-pr', () => {
    assert.deepEqual(skillNames(), ['explain', 'explain-pr']);
  });

  for (const name of skillNames()) {
    test(`skills/${name}/ holds the engine and its files as built (run \`npm run build\` after changing them)`, () => {
      const dir = join(ROOT, 'skills', name);
      assert.deepEqual(committed(dir), [...expected.keys()].sort());
      for (const [path, bytes] of expected) assert.ok(readFileSync(join(dir, path)).equals(bytes), `skills/${name}/${path} is stale`);
      if (process.platform !== 'win32') {
        assert.ok(statSync(join(dir, 'bin', 'verstat.mjs')).mode & 0o100, `skills/${name}/bin/verstat.mjs is not executable`);
      }
    });

    test(`skills/${name}/SKILL.md reaches the engine through \${CLAUDE_SKILL_DIR}`, () => {
      const text = readFileSync(join(ROOT, 'skills', name, 'SKILL.md'), 'utf8');
      assert.doesNotMatch(text, /CLAUDE_PLUGIN_ROOT/);
      assert.match(text, /- Bash\(node \$\{CLAUDE_SKILL_DIR\}\/bin\/verstat\.mjs \*\)/);
    });
  }

  test('a skill folder alone, outside the repository, builds a page from its own components with the plugin version', () => {
    const copy = join(tempDir('verstat-skill-'), 'explain');
    cpSync(join(ROOT, 'skills', 'explain'), copy, { recursive: true });
    const bin = join(copy, 'bin', 'verstat.mjs');
    const schema = run(['schema', 'page'], { bin, cwd: copy, components: null });
    assert.equal(schema.code, 0, schema.stderr);

    const repo = tempDir('verstat-checkout-');
    cpSync(join(ROOT, 'test', 'fixtures', 'repos', 'checkout'), repo, { recursive: true });
    git(repo, 'init', '-q');
    const page = JSON.parse(readFileSync(join(ROOT, 'test', 'fixtures', 'pages', 'behaviour.json'), 'utf8'));
    page.repos.checkout = { ...page.repos.checkout, sha: commit(repo), path: repo };
    const out = join(tempDir('verstat-out-'), 'page.html');
    const r = run(['build', writePage(page), '-o', out], { bin, cwd: copy, components: null });
    assert.equal(r.code, 0, r.stderr);
    const { version } = JSON.parse(readFileSync(join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8'));
    assert.ok(readFileSync(out, 'utf8').includes(`"engine":{"version":"${version}"}`), 'the page does not carry the plugin version');
  });
});
