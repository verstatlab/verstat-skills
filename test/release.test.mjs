import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { changelogSection, closingLines } from '../scripts/changelog-section.mjs';
import { syncPluginVersion } from '../scripts/sync-plugin-version.mjs';
import { ROOT, tempDir, writeFiles } from './helpers.mjs';

const json = (data) => `${JSON.stringify(data, null, 2)}\n`;
const read = (dir, file) => JSON.parse(readFileSync(join(dir, file), 'utf8'));

function pluginRepo({ market, lock = true } = {}) {
  const dir = tempDir('verstat-release-');
  writeFiles(dir, {
    'package.json': json({ name: 'verstat-skills', private: true, version: '1.2.0' }),
    '.claude-plugin/plugin.json': json({ name: 'verstat-skills', version: '1.0.0', description: 'd', keywords: ['a'] }),
    '.claude-plugin/marketplace.json': json(market ?? {
      name: 'verstat',
      plugins: [
        { name: 'other', source: './other', version: '9.9.9' },
        { name: 'verstat-skills', source: './', description: 'p' },
      ],
    }),
    ...(lock ? { 'package-lock.json': json({ name: 'verstat-skills', version: '1.0.0', lockfileVersion: 3, packages: { '': { name: 'verstat-skills', version: '1.0.0' } } }) } : {}),
  });
  return dir;
}

describe('scripts/sync-plugin-version.mjs', () => {
  test('copies the package version into the plugin, its marketplace entry and the lockfile', () => {
    const dir = pluginRepo();
    assert.equal(syncPluginVersion(dir), '1.2.0');
    assert.deepEqual(read(dir, '.claude-plugin/plugin.json'), { name: 'verstat-skills', version: '1.2.0', description: 'd', keywords: ['a'] });
    const market = read(dir, '.claude-plugin/marketplace.json');
    assert.deepEqual(market.plugins[0], { name: 'other', source: './other', version: '9.9.9' });
    assert.deepEqual(Object.keys(market.plugins[1]), ['name', 'version', 'source', 'description']);
    assert.equal(market.plugins[1].version, '1.2.0');
    const lock = read(dir, 'package-lock.json');
    assert.equal(lock.version, '1.2.0');
    assert.equal(lock.packages[''].version, '1.2.0');
  });

  test('is idempotent', () => {
    const dir = pluginRepo();
    syncPluginVersion(dir);
    const files = ['.claude-plugin/plugin.json', '.claude-plugin/marketplace.json', 'package-lock.json'];
    const before = files.map((file) => readFileSync(join(dir, file), 'utf8'));
    syncPluginVersion(dir);
    assert.deepEqual(files.map((file) => readFileSync(join(dir, file), 'utf8')), before);
  });

  test('works without a lockfile', () => {
    const dir = pluginRepo({ lock: false });
    assert.equal(syncPluginVersion(dir), '1.2.0');
  });

  test('fails when the marketplace does not list the plugin', () => {
    const dir = pluginRepo({ market: { name: 'verstat', plugins: [{ name: 'other', source: './other' }] } });
    assert.throws(() => syncPluginVersion(dir), /lists no plugin named verstat-skills/);
  });

  test('the repository is in sync', () => {
    const { version } = read(ROOT, 'package.json');
    assert.match(version, /^\d+\.\d+\.\d+$/);
    assert.equal(read(ROOT, '.claude-plugin/plugin.json').version, version);
    assert.equal(read(ROOT, '.claude-plugin/marketplace.json').plugins.find((p) => p.name === 'verstat-skills').version, version);
    const lock = read(ROOT, 'package-lock.json');
    assert.equal(lock.version, version);
    assert.equal(lock.packages[''].version, version);
  });
});

describe('scripts/changelog-section.mjs', () => {
  const changelog = '# verstat-skills\n\n## 1.2.0\n\n### Minor Changes\n\n- abc: New.\n\n## 1.1.0\n\n### Patch Changes\n\n- def: Old.\n';

  test('returns the body of the version section', () => {
    assert.equal(changelogSection(changelog, '1.2.0'), '### Minor Changes\n\n- abc: New.\n');
  });

  test('returns the last section up to the end of the file', () => {
    assert.equal(changelogSection(changelog, '1.1.0'), '### Patch Changes\n\n- def: Old.\n');
  });

  test('fails for a version with no section', () => {
    assert.throws(() => changelogSection(changelog, '1.3.0'), /no section for 1\.3\.0/);
  });

  test('closes every issue the section names, once, in order', () => {
    assert.equal(closingLines('- abc: Fix (#12).\n- def: New (#5), see #12 and a#3 or x/#4.\n'), 'Closes #5\nCloses #12');
    assert.equal(closingLines('- abc: No issue.\n'), '');
  });

  test('does not close the pull request an entry links to', () => {
    const repo = 'https://github.com/verstatlab/verstat-skills';
    const section = [
      `- [#17](${repo}/pull/17) [\`abc1234\`](${repo}/commit/abc1234) - Fix ([#16](${repo}/issues/16)).`,
      `- [#18](${repo}/pull/18) [\`def5678\`](${repo}/commit/def5678) - New ([#5](${repo}/issues/5)), see #16.`,
      `- [#19](${repo}/pull/19) [\`0123abc\`](${repo}/commit/0123abc) - No issue.`,
    ].join('\n');
    assert.equal(closingLines(section), 'Closes #5\nCloses #16');
  });
});

describe('.github/workflows', () => {
  const ci = readFileSync(join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
  const release = readFileSync(join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');

  test('CI requires a changeset only on pull requests into dev, and can be dispatched', () => {
    assert.match(ci, /^ {2}workflow_dispatch:/m);
    assert.match(ci, /if: github\.event_name == 'pull_request' && github\.base_ref == 'dev'/);
    assert.match(ci, /npx changeset status --since=origin\/dev/);
    assert.match(ci, /needs: \[test, plugin-validate, changeset\]/);
  });

  test('a release is prepared from dev and published from main', () => {
    assert.match(release, /if: github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/dev'/);
    assert.match(release, /if: github\.event_name == 'workflow_dispatch' && github\.ref != 'refs\/heads\/dev'\n[\s\S]*?exit 1/);
    assert.match(release, /npm run version-packages/);
    assert.match(release, /- name: version\n {8}id: version\n {8}env:\n {10}GITHUB_TOKEN: \$\{\{ github\.token \}\}\n/);
    assert.match(release, /--base main --head dev --title "Release \$VERSION"/);
    assert.match(release, /changelog-section\.mjs --closes "\$VERSION"/);
    assert.match(release, /is still open: merge or close it/);
    assert.match(release, /gh workflow run ci\.yml --ref dev/);
    assert.match(release, /npx changeset git-tag/);
    assert.match(release, /gh release create "v\$VERSION"/);
    assert.ok(!release.includes('pull_request_target'));
    assert.ok(!release.includes('secrets.'));
  });
});

describe('.changeset/config.json', () => {
  test('versions and tags the private package from dev', () => {
    const config = read(ROOT, '.changeset/config.json');
    assert.equal(config.baseBranch, 'dev');
    assert.deepEqual(config.privatePackages, { version: true, tag: true });
  });

  test('links each changelog entry to its pull request and commit, with no thanks line', () => {
    const config = read(ROOT, '.changeset/config.json');
    assert.deepEqual(config.changelog, ['@changesets/changelog-github', { repo: 'verstatlab/verstat-skills', disableThanks: true }]);
  });
});
