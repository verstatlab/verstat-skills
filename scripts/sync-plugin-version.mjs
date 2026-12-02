import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function writeJson(file, data) {
  const text = `${JSON.stringify(data, null, 2)}\n`;
  if (!existsSync(file) || readFileSync(file, 'utf8') !== text) writeFileSync(file, text);
}

function withVersion(entry, version) {
  if ('version' in entry) return { ...entry, version };
  const out = {};
  for (const [key, value] of Object.entries(entry)) {
    out[key] = value;
    if (key === 'name') out.version = version;
  }
  if (!('version' in out)) out.version = version;
  return out;
}

export function syncPluginVersion(dir = root) {
  const { name, version } = readJson(join(dir, 'package.json'));
  if (typeof version !== 'string' || !version) throw new Error('package.json has no version');

  const pluginFile = join(dir, '.claude-plugin', 'plugin.json');
  writeJson(pluginFile, withVersion(readJson(pluginFile), version));

  const marketFile = join(dir, '.claude-plugin', 'marketplace.json');
  const market = readJson(marketFile);
  const index = (market.plugins || []).findIndex((plugin) => plugin.name === name);
  if (index < 0) throw new Error(`.claude-plugin/marketplace.json lists no plugin named ${name}`);
  market.plugins[index] = withVersion(market.plugins[index], version);
  writeJson(marketFile, market);

  const lockFile = join(dir, 'package-lock.json');
  if (existsSync(lockFile)) {
    const lock = readJson(lockFile);
    lock.version = version;
    if (lock.packages && lock.packages['']) lock.packages[''].version = version;
    writeJson(lockFile, lock);
  }
  return version;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.stdout.write(`plugin version ${syncPluginVersion()}\n`);
  }
  catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
