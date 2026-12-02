export const PAGE_SCHEMA_ID = 'verstat:page';
export const SHA_PATTERN = '^(?:[0-9a-f]{7,40}|[0-9a-f]{64})$';

const SSH_SCHEMES = new Set(['ssh:', 'git+ssh:', 'ssh+git:']);
// git reads `?` and `#` as a query or fragment only in a URL it hands to curl; elsewhere they are path characters
const QUERY_SCHEMES = /^(?:https?|ftps?):\/\//i;

// null when `remote` is safe to embed; otherwise the cleaned remote and what was dropped
export function cleanRemote(remote) {
  if (typeof remote !== 'string' || !/^[a-z][a-z0-9+.-]*:\/\//i.test(remote)) return null;
  // a raw ? or # in the user info would otherwise be read as a query and keep the part before it
  const hidden = remote.match(/^([a-z][a-z0-9+.-]*:\/\/)[^/]*[?#][^/]*@(.*)$/is);
  if (hidden) {
    const rest = `${hidden[1]}${hidden[2]}`;
    const inner = cleanRemote(rest);
    return { remote: inner ? inner.remote : rest, credentials: true, query: inner ? inner.query : false };
  }
  const query = QUERY_SCHEMES.test(remote) && /[?#]/.test(remote);
  let url;
  try {
    url = new URL(remote);
  } catch {
    return unparsedClean(remote, query);
  }
  const ssh = SSH_SCHEMES.has(url.protocol);
  const credentials = Boolean(url.password || (url.username && !ssh));
  if (!credentials && !query) return null;
  if (!ssh) url.username = '';
  url.password = '';
  if (query) {
    url.search = '';
    url.hash = '';
  }
  return { remote: url.href, credentials, query };
}

// for a remote `new URL` rejects (e.g. `https://tok@host:org/r.git`): the same rule, read by hand
function unparsedClean(remote, query) {
  const [, scheme, authority, rest] = remote.match(/^([a-z][a-z0-9+.-]*:\/\/)([^/?#]*)(.*)$/is);
  const path = query ? rest.replace(/[?#].*$/s, '') : rest;
  const at = authority.lastIndexOf('@');
  const userinfo = at < 0 ? '' : authority.slice(0, at);
  const colon = userinfo.indexOf(':');
  const ssh = SSH_SCHEMES.has(scheme.slice(0, -2).toLowerCase());
  const credentials = at >= 0 && !(ssh && colon < 0);
  if (!credentials && !query) return null;
  const kept = ssh && at >= 0 ? `${userinfo.slice(0, colon)}@` : '';
  return { remote: `${scheme}${kept}${authority.slice(at + 1)}${path}`, credentials, query };
}

export const pageSchema = {
  $id: PAGE_SCHEMA_ID,
  title: 'verstat page',
  description:
    'One page: the question it answers, the repositories its anchors point into, and the blocks that answer it. Each block is checked further by the schema of its type (`verstat schema <type>`).',
  type: 'object',
  required: ['schema', 'skill', 'question', 'repos', 'blocks'],
  additionalProperties: false,
  properties: {
    schema: { const: 'verstat.page/1' },
    skill: { type: 'string', minLength: 1, description: 'The skill that produced the page.' },
    question: { type: 'string', minLength: 1, description: 'The question the page answers.' },
    lang: {
      type: 'string',
      pattern: '^[a-z]{2,3}(-[A-Za-z0-9]{1,8})*$',
      default: 'en',
      description:
        'The language the page texts are written in, as a BCP 47 tag (`en`, `uk`, `de`, `pt-BR`). Sets `<html lang>` and the language of the page UI; a language verstat has no UI dictionary for gets the English UI. Default `en`.',
    },
    repos: {
      type: 'object',
      description: 'Every repository anchors point into, by the name anchors use in `repo`.',
      additionalProperties: { $ref: '#/$defs/repo' },
    },
    glossary: { type: 'array', items: { $ref: '#/$defs/glossaryEntry' } },
    blocks: {
      type: 'array',
      minItems: 1,
      items: { $ref: '#/$defs/block' },
    },
    route: { type: 'array', items: { $ref: '#/$defs/routeStep' } },
    openQuestions: { type: 'array', items: { type: 'string', minLength: 1 } },
  },
  $defs: {
    repo: {
      type: 'object',
      required: ['sha'],
      additionalProperties: false,
      properties: {
        remote: {
          type: 'string',
          description:
            'The repo\'s clone URL, from `git remote get-url origin`, written without a user name or password and without a query string or fragment: a URL with a password, with a user name under any scheme other than `ssh://`, `git+ssh://` or `ssh+git://`, or an `http(s)://` or `ftp(s)://` URL with a query string or fragment (a clone URL needs neither, and either can carry a token) is rejected.',
        },
        sha: { type: 'string', pattern: SHA_PATTERN, description: 'The commit every anchor into this repo is read at.' },
        path: {
          type: 'string',
          minLength: 1,
          description:
            'Local checkout of the repo, for validation only: absolute, or relative to the page file. Prefer `--repo <name>=<dir>`, which overrides it; defaults to the page file\'s directory. Never embedded in the built page.',
        },
      },
    },
    anchor: {
      type: 'object',
      description:
        'A place in code, read at the sha `repos.<repo>` pins: the whole file `path` (no `find`), the line(s) where `find` occurs, the range from `find` to `findEnd`, or several places when `find` is a list.',
      'x-anchor': true,
      required: ['repo', 'path'],
      additionalProperties: false,
      properties: {
        repo: { type: 'string', minLength: 1, description: 'A key of the page\'s `repos`.' },
        path: { type: 'string', minLength: 1, description: 'File path from the repo root.' },
        find: {
          description: 'Exact text that occurs in the file (may span lines), or a list of such texts for several places in the same file. Leave it out to anchor the whole file.',
          oneOf: [
            { type: 'string', minLength: 1 },
            { type: 'array', minItems: 2, items: { $ref: '#/$defs/anchorPlace' } },
          ],
        },
        nth: { type: 'integer', minimum: 1, description: 'Which occurrence of a single `find`, counting from 1; required when it occurs more than once.' },
        findEnd: {
          type: 'string',
          minLength: 1,
          description: 'With a single `find`: exact text that ends a range. Its first occurrence after the match of `find` is the range\'s last line.',
        },
      },
    },
    anchorPlace: {
      description: 'One place of a list `find`: the text, or `{ find, nth }` when the text occurs more than once.',
      oneOf: [
        { type: 'string', minLength: 1 },
        {
          type: 'object',
          required: ['find'],
          additionalProperties: false,
          properties: {
            find: { type: 'string', minLength: 1 },
            nth: { type: 'integer', minimum: 1 },
          },
        },
      ],
    },
    source: {
      enum: ['code', 'test', 'adr', 'doc', 'inferred'],
      description: 'Where a claim comes from. `inferred` is shown as a deduction, not a fact.',
    },
    change: {
      enum: ['added', 'removed', 'changed'],
      description: 'Diff mode: what happened to this part between the base and the head. A `changed` part may carry `before` with its old values.',
    },
    glossaryEntry: {
      type: 'object',
      required: ['term', 'definition'],
      additionalProperties: false,
      properties: {
        term: { type: 'string', minLength: 1 },
        code: { type: 'string', minLength: 1, description: 'The identifier the term goes by in code, shown next to it.' },
        aliases: {
          type: 'array',
          items: { type: 'string', minLength: 1 },
          description: 'Other forms of the term the page text uses (inflections, plurals); they are highlighted too.',
        },
        definition: { type: 'string', minLength: 1 },
        anchor: { $ref: '#/$defs/anchor' },
        source: { $ref: '#/$defs/source' },
      },
    },
    block: {
      type: 'object',
      required: ['id', 'type'],
      properties: {
        id: { type: 'string', minLength: 1, description: 'Unique on the page; the route addresses blocks by it.' },
        type: { type: 'string', minLength: 1, description: 'A block type; `verstat schema <type>` prints its schema.' },
        title: { type: 'string' },
      },
    },
    routeStep: {
      type: 'object',
      required: ['block', 'minutes', 'why', 'modes'],
      additionalProperties: false,
      properties: {
        block: { type: 'string', minLength: 1, description: 'The `id` of a block on the page.' },
        focus: { type: 'string', minLength: 1, description: 'The `id` of a part inside that block.' },
        minutes: { type: 'number', minimum: 0 },
        why: { type: 'string', minLength: 1 },
        modes: {
          type: 'array',
          minItems: 1,
          uniqueItems: true,
          items: { enum: ['short', 'full'] },
        },
      },
    },
  },
};
