const CSS = `
.vs-nm-top { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; margin-bottom: 14px; }
.vs-nm-sum { font-size: 15px; margin: 0 auto 0 0; }
.vs-nm-sum b { font-weight: 600; }
.vs-nm-sum .vs-nm-flagged { color: var(--vs-accent-ink); }
.vs-nm-words { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 14px; }
.vs-nm-words .vs-label { margin-right: 4px; }
.vs-nm-word { font: inherit; font-family: var(--vs-mono); font-size: 12px; line-height: 1.5; padding: 2px 8px; background: transparent; color: var(--vs-ink); border: 1px solid var(--vs-rule); border-radius: var(--vs-r); cursor: pointer; }
.vs-nm-word i { font-style: normal; color: var(--vs-muted); margin-left: 5px; }
.vs-nm-word:hover { border-color: var(--vs-accent); }
.vs-nm-word[aria-pressed="true"] { background: var(--vs-surface); border-color: var(--vs-rule-strong); }
.vs-nm-word.vs-nm-generic { color: var(--vs-accent-ink); border-style: dashed; border-color: var(--vs-accent-ink); }
.vs-nm-group { padding: 18px 12px 8px; border-bottom: 1px solid var(--vs-rule); display: flex; gap: 10px; align-items: baseline; }
.vs-nm-group:first-child { padding-top: 12px; }
.vs-nm-group b { font-size: 13px; font-weight: 600; }
.vs-nm-group span { font-family: var(--vs-mono); font-size: 12px; color: var(--vs-muted); }
.vs-nm-row { transition: opacity .12s; }
.vs-nm-row.vs-nm-has-flag { background: var(--vs-accent-soft); }
.vs-nm-row.vs-nm-dim { opacity: .35; }
.vs-nm-cell { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.vs-nm-name { font-family: var(--vs-mono); font-size: 15px; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
.vs-nm-name .vs-nm-scope { font-weight: 400; color: var(--vs-muted); }
.vs-nm-name .vs-nm-was { font-weight: 400; color: var(--vs-del); text-decoration: line-through; }
.vs-nm-name .vs-nm-arrow { font-weight: 400; color: var(--vs-muted); padding: 0 6px; }
.vs-nm-name mark { background: transparent; color: inherit; box-shadow: inset 0 -2px 0 var(--vs-accent); }
.vs-nm-tags { display: flex; flex-wrap: wrap; gap: 4px 10px; font-family: var(--vs-mono); font-size: 11px; color: var(--vs-muted); }
.vs-nm-tags .vs-nm-public { color: var(--vs-ink); }
.vs-nm-beside { font-family: var(--vs-mono); font-size: 12px; line-height: 1.5; color: var(--vs-muted); overflow-wrap: anywhere; }
.vs-nm-beside em { font-style: normal; font-family: var(--vs-font); margin-right: 6px; }
.vs-nm-flag { grid-column: 2 / -1; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin-top: 8px; padding-top: 10px; border-top: 1px solid color-mix(in srgb, var(--vs-accent) 22%, transparent); }
.vs-nm-flag .vs-state { padding-top: 0; }
.vs-nm-why { font-size: 13.5px; line-height: 1.45; flex: 1 1 320px; text-wrap: pretty; }
.vs-nm-suggest { font-family: var(--vs-mono); font-size: 13px; font-weight: 600; white-space: nowrap; }
.vs-nm-suggest em { font-style: normal; font-weight: 400; font-family: var(--vs-font); color: var(--vs-muted); margin-right: 6px; }
.vs-nm-row .vs-table-code .vs-chip { white-space: nowrap; overflow-wrap: normal; }
.vs-nm-empty { font-size: 13.5px; color: var(--vs-muted); padding: 14px 12px; }
`;

if (typeof document !== 'undefined' && !document.getElementById('vs-css-naming')) {
  const style = document.createElement('style');
  style.id = 'vs-css-naming';
  style.textContent = CSS;
  document.head.appendChild(style);
}

const NM_KINDS = ['service', 'external', 'file', 'type', 'function', 'field', 'variable'];
const NM_KIND_LABEL = {
  service: 'Services and modules',
  external: 'Names outside the code',
  file: 'Files',
  type: 'Types',
  function: 'Functions and methods',
  field: 'Fields and options',
  variable: 'Variables and constants',
};
const NM_FLAG_LABEL = {
  vague: 'vague',
  misleading: 'misleading',
  inconsistent: 'inconsistent',
  synonym: 'second word',
  abbreviation: 'abbreviation',
  long: 'too long',
};
const NM_GENERIC = ['data', 'info', 'manager', 'helper', 'util', 'utils', 'misc', 'common', 'stuff', 'thing', 'tmp', 'temp', 'obj', 'impl', 'foo', 'bar', 'do', 'process', 'handle'];
const NM_LONG = 5;
const NM_WORDS_SHOWN = 14;
const NM_COLS = '28px minmax(0, 1.15fr) minmax(0, 1fr) minmax(0, 230px)';

function nmPieces(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1\u0000$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1\u0000$2')
    .split(/(\u0000|[^A-Za-z0-9]+)/)
    .filter((w) => w && w !== '\u0000');
}

function nmWords(name, kind) {
  const base = kind === 'file' ? name.replace(/\.[a-z0-9]{1,5}$/i, '') : name;
  return base
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter((w) => w && !/^\d+$/.test(w))
    .map((w) => w.toLowerCase());
}

function nmVocabulary(names) {
  const count = new Map();
  for (const n of names) for (const w of new Set(nmWords(n.name, n.kind))) count.set(w, (count.get(w) || 0) + 1);
  return [...count.entries()]
    .filter(([w, n]) => n > 1 || NM_GENERIC.includes(w))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, NM_WORDS_SHOWN);
}

function nmName(el, n, word) {
  const parts = [];
  if (n.scope) parts.push(el('span', { class: 'vs-nm-scope' }, `${n.scope}.`));
  if (n.was) parts.push(el('span', { class: 'vs-nm-was' }, n.was), el('span', { class: 'vs-nm-arrow' }, '→'));
  if (!word) parts.push(n.name);
  else {
    const ext = n.kind === 'file' ? (n.name.match(/\.[a-z0-9]{1,5}$/i) || [''])[0] : '';
    for (const piece of nmPieces(n.name.slice(0, n.name.length - ext.length))) parts.push(piece.toLowerCase() === word ? el('mark', {}, piece) : piece);
    if (ext) parts.push(ext);
  }
  return el('span', { class: 'vs-nm-name', 'data-no-terms': '' }, parts);
}

export default function (block, ctx) {
  const { el } = ctx;
  const all = block.names || [];
  if (!all.length) return null;
  const flagged = all.filter((n) => n.flag);
  const open = all.filter((n) => n.public);
  const state = { view: 'all', word: null };
  const body = el('div', { class: 'vs-table-grid', style: `--vs-table-cols:${NM_COLS};--vs-table-min:680px` });
  const wordsBox = el('div', { class: 'vs-nm-words' });
  const vocabulary = nmVocabulary(all);

  function row(n, i) {
    const count = nmWords(n.name, n.kind).length;
    const tags = [];
    if (n.public) tags.push(el('span', { class: 'vs-nm-public' }, ctx.t('naming.public', null, 'public')));
    if (count >= NM_LONG && n.kind !== 'external') tags.push(el('span', {}, ctx.t('naming.words', { n: count }, `${count} words`)));
    const dim = state.word && !nmWords(n.name, n.kind).includes(state.word);
    const chips = [ctx.anchorChip(n.anchor)];
    const nmBare = n.name.replace(/\/$/, '');
    const byPath = n.kind === 'file' && !n.anchor.find && (`/${n.anchor.path}`.endsWith(`/${nmBare}`) || `/${n.anchor.path}`.includes(`/${nmBare}/`));
    if (n.source && !byPath) chips.push(ctx.sourceChip(n.source));
    return ctx.part(el('div', { class: `vs-table-row vs-nm-row${n.flag ? ' vs-nm-has-flag' : ''}${dim ? ' vs-nm-dim' : ''}${ctx.isInferred(n) && !byPath ? ' vs-inferred' : ''}` }, [
      el('span', { class: 'vs-table-num' }, String(i + 1).padStart(2, '0')),
      el('div', { class: 'vs-nm-cell' }, [
        nmName(el, n, state.word),
        tags.length ? el('div', { class: 'vs-nm-tags' }, tags) : null,
        n.beside && n.beside.length ? el('div', { class: 'vs-nm-beside', 'data-no-terms': '' }, [el('em', {}, ctx.t('naming.beside', null, 'beside')), n.beside.join(' · ')]) : null,
      ]),
      el('span', { class: 'vs-table-text' }, n.does),
      el('div', { class: 'vs-table-code' }, el('div', { class: 'vs-chips' }, chips)),
      n.flag ? el('div', { class: 'vs-nm-flag' }, [
        el('span', { class: 'vs-state vs-state-problem' }, ctx.t(`naming.flag.${n.flag.kind}`, null, NM_FLAG_LABEL[n.flag.kind] || n.flag.kind)),
        el('span', { class: 'vs-nm-why' }, n.flag.why),
        n.flag.suggest ? el('span', { class: 'vs-nm-suggest', 'data-no-terms': '' }, [el('em', {}, ctx.t('naming.suggest', null, 'better')), n.flag.suggest]) : null,
      ]) : null,
    ]), n.id);
  }

  function draw() {
    const shown = all.filter((n) => (state.view === 'flagged' ? n.flag : state.view === 'public' ? n.public : true));
    const nodes = [];
    let i = 0;
    for (const kind of NM_KINDS) {
      const group = shown.filter((n) => n.kind === kind);
      if (!group.length) continue;
      nodes.push(el('div', { class: 'vs-nm-group' }, [
        el('b', {}, ctx.t(`naming.kind.${kind}`, null, NM_KIND_LABEL[kind])),
        el('span', {}, String(group.length)),
      ]));
      for (const n of group) nodes.push(row(n, i++));
    }
    if (!nodes.length) nodes.push(el('p', { class: 'vs-nm-empty' }, ctx.t('naming.none', null, 'Nothing here.')));
    body.replaceChildren(...nodes);
    wordsBox.replaceChildren(
      el('span', { class: 'vs-label' }, ctx.t('naming.vocabulary', null, 'words')),
      ...vocabulary.map(([w, n]) => el('button', {
        type: 'button',
        class: `vs-nm-word${NM_GENERIC.includes(w) ? ' vs-nm-generic' : ''}`,
        'aria-pressed': String(state.word === w),
        title: NM_GENERIC.includes(w) ? ctx.t('naming.generic', null, 'a word that fits anything') : null,
        onclick: () => { state.word = state.word === w ? null : w; draw(); },
      }, [w, el('i', {}, `×${n}`)])),
    );
  }

  const views = [
    ['all', ctx.t('naming.view.all', null, 'all'), all.length],
    ['flagged', ctx.t('naming.view.flagged', null, 'second look'), flagged.length],
    ['public', ctx.t('naming.view.public', null, 'public'), open.length],
  ];
  const seg = el('div', { class: 'vs-seg' }, views.map(([key, label, n]) => el('button', {
    type: 'button',
    'aria-pressed': String(key === 'all'),
    disabled: n === 0 ? '' : null,
    onclick: (e) => {
      state.view = key;
      for (const b of seg.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
      draw();
    },
  }, `${label} ${n}`)));

  draw();
  return el('div', { class: 'vs-nm' }, [
    el('div', { class: 'vs-nm-top' }, [
      el('p', { class: 'vs-nm-sum' }, [
        el('b', {}, ctx.t('naming.names', { n: all.length }, `${all.length} ${all.length === 1 ? 'name' : 'names'}`)),
        open.length ? ` · ${ctx.t('naming.publicCount', { n: open.length }, `${open.length} public`)}` : '',
        ' · ',
        flagged.length
          ? el('b', { class: 'vs-nm-flagged' }, ctx.t('naming.secondLook', { n: flagged.length }, `${flagged.length} worth a second look`))
          : ctx.t('naming.noFlags', null, 'none flagged'),
      ]),
      seg,
    ]),
    vocabulary.length ? wordsBox : null,
    el('div', { class: 'vs-table' }, body),
  ]);
}
