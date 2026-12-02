import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function changelogSection(text, version) {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line.trim() === `## ${version}`);
  if (start < 0) throw new Error(`CHANGELOG.md has no section for ${version}`);
  let end = lines.findIndex((line, n) => n > start && /^## /.test(line));
  if (end < 0) end = lines.length;
  return `${lines.slice(start + 1, end).join('\n').trim()}\n`;
}

export function closingLines(section) {
  const text = section.replace(/\[#[1-9][0-9]*\]\([^)\s]*\/pull\/[1-9][0-9]*\)/g, '');
  const numbers = [...new Set([...text.matchAll(/(?<![\w&/])#([1-9][0-9]*)\b/g)].map((m) => Number(m[1])))];
  return numbers.sort((a, b) => a - b).map((n) => `Closes #${n}`).join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const closes = args[0] === '--closes';
  const [version, ...rest] = closes ? args.slice(1) : args;
  if (!version || rest.length) {
    console.error('usage: node scripts/changelog-section.mjs [--closes] <version>');
    process.exit(2);
  }
  try {
    const section = changelogSection(readFileSync(join(root, 'CHANGELOG.md'), 'utf8'), version);
    const lines = closes ? closingLines(section) : '';
    process.stdout.write(lines ? `${section}\n${lines}\n` : section);
  }
  catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
