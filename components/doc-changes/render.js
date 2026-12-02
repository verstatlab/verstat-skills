function adrName(name) {
  const adr = name.match(/^(\d{4})-/);
  return adr ? `ADR ${adr[1]}` : name;
}

function span(numbers) {
  if (!numbers.length) return '';
  const lo = Math.min(...numbers);
  const hi = Math.max(...numbers);
  return lo === hi ? String(lo) : `${lo}–${hi}`;
}

function sameCommit(a, b) {
  return !!a && !!b && (a.startsWith(b) || b.startsWith(a));
}

export default function (block, ctx) {
  const { el } = ctx;
  const files = block.files.filter((f) => f.diff);
  if (!files.length) return null;
  const names = ctx.pathLabels(files.map((f) => f.path), adrName);
  const md = window.verstat.markdown;
  let filter = null;
  const tabs = new Map();
  const cards = [];
  const opens = new Map();
  const views = new Map();

  function raw(hunk) {
    return el('div', { class: 'vs-md-raw', 'data-no-terms': true }, hunk.lines.map((l) => {
      const sign = l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' ';
      return el('div', { class: `vs-md-rawline${md.signClass(sign)}` }, [
        el('span', { class: 'vs-md-ln' }, l.old === undefined ? '' : String(l.old)),
        el('span', { class: 'vs-md-ln' }, l.new === undefined ? '' : String(l.new)),
        el('span', { class: 'vs-md-sign' }, sign === ' ' ? '' : md.mark(sign)),
        el('span', { class: 'vs-md-rawtext' }, l.text),
      ]);
    }));
  }

  function hunkTitle(file, items) {
    if (!items) return names.get(file.path);
    const heading = items.find((i) => /^h[1-4]$/.test(i.type));
    return heading ? heading.text.replace(/[`*_]/g, '') : names.get(file.path);
  }

  function card(file, hunk, k) {
    const fragment = (file.fragments || []).find((fr) => fr.hunk === k) || null;
    const kind = fragment ? fragment.kind : 'skim';
    const added = hunk.lines.filter((l) => l.kind === 'add');
    const removed = hunk.lines.filter((l) => l.kind === 'del');
    const range = added.length ? span(added.map((l) => l.new)) : ctx.t('doc-changes.was', { lines: span(removed.map((l) => l.old)) });
    const canFormat = !file.diff.large && !!(file.diff.old || file.diff.new);
    const items = canFormat ? md.fragment(file.diff.old, file.diff.new, hunk.lines) : null;
    const shows = !!items && items.some((i) => i.sign !== ' ');
    const content = el('div', { class: 'vs-dc-content' });
    const switcher = shows ? md.switcher({ label: ctx.t('doc-changes.view'), formatted: ctx.t('doc-changes.formatted'), raw: ctx.t('doc-changes.raw') }) : null;
    const body = el('div', { class: 'vs-dc-body' }, [
      switcher ? switcher.node : el('p', { class: 'vs-dc-notice' }, ctx.t(canFormat ? 'doc-changes.notMarked' : 'doc-changes.tooLarge')),
      content,
    ]);
    function paint() {
      if (switcher) switcher.paint();
      content.replaceChildren(!shows || md.isRaw() ? raw(hunk) : md.render(items));
      if (window.verstat.glossary) window.verstat.glossary.highlight(content);
    }
    paint();
    const sign = el('span', { class: 'vs-dc-chev', 'aria-hidden': 'true' });
    const head = el('button', { type: 'button', class: 'vs-dc-head', 'aria-expanded': 'false', onclick: () => toggle(body.hidden) }, [
      el('span', { class: 'vs-dc-range' }, range),
      el('span', { class: `vs-dc-kind vs-dc-kind-${kind}` }, ctx.t(`doc-changes.kind.${kind}`, null, kind)),
      el('span', { class: 'vs-dc-title' }, [
        el('span', { class: 'vs-dc-name' }, fragment ? fragment.title : hunkTitle(file, items)),
        el('span', { class: 'vs-dc-desc' }, [
          fragment && fragment.summary ? `${fragment.summary} · ` : '',
          el('span', { class: 'vs-dc-file' }, file.path.split('/').pop()),
        ]),
      ]),
      el('span', { class: 'vs-dc-meta' }, [
        fragment && fragment.commit ? el('span', { class: 'vs-dc-commit' }, fragment.commit.slice(0, 7)) : null,
        el('span', { class: 'vs-add' }, `+${added.length}`),
        el('span', { class: 'vs-del' }, `−${removed.length}`),
        sign,
      ]),
    ]);
    function toggle(open) {
      body.hidden = !open;
      head.setAttribute('aria-expanded', open ? 'true' : 'false');
      sign.textContent = open ? '−' : '+';
    }
    toggle(kind === 'read');
    const node = el('div', { class: 'vs-dc-card' }, [head, body]);
    cards.push({ node, file, fragment, paint: shows ? paint : null });
    if (fragment) {
      opens.set(fragment.id, () => {
        pick(file);
        toggle(true);
        node.classList.add('vs-focus');
        node.scrollIntoView({ block: 'nearest' });
      });
      return ctx.part(node, fragment.id);
    }
    return node;
  }

  const list = el('div', { class: 'vs-dc-list' });
  const summary = el('p', { class: 'vs-dc-summary' });
  function pick(file) {
    summary.textContent = file.summary || '';
    summary.hidden = !file.summary;
    tabs.forEach((tab, f) => tab.setAttribute('aria-pressed', f === file ? 'true' : 'false'));
    if (!views.has(file)) views.set(file, file.diff.hunks.map((h, k) => card(file, h, k)));
    list.replaceChildren(...views.get(file));
    apply();
  }

  function apply() {
    const matches = (file, fragment) => {
      if (!filter || !filter.commit) return true;
      if (filter.repo && filter.repo !== block.repo) return false;
      if (fragment && fragment.commit) return sameCommit(fragment.commit, filter.commit);
      return filter.files.includes(file.path);
    };
    cards.forEach((c) => c.node.classList.toggle('vs-dc-dim', !matches(c.file, c.fragment)));
    tabs.forEach((tab, f) => tab.classList.toggle('vs-dc-dim', !!(filter && filter.commit) && !matches(f, null)
      && !(f.fragments || []).some((fr) => fr.commit && matches(f, fr))));
  }

  const read = ctx.read;
  const tabBar = el('div', { class: 'vs-dc-tabs', role: 'group', 'aria-label': ctx.t('doc-changes.docs') }, files.map((file) => {
    const tab = el('button', { type: 'button', class: 'vs-dc-tab', title: file.path, onclick: () => pick(file) }, [
      el('span', { class: 'vs-dc-tabname' }, names.get(file.path)),
      el('span', { class: 'vs-dc-tabstat' }, `+${file.diff.additions} −${file.diff.deletions}`),
    ]);
    tabs.set(file, tab);
    const wrap = el('div', { class: 'vs-dc-tabwrap' }, tab);
    if (read) wrap.appendChild(read.box(read.key(block.repo, file.path), (on) => wrap.classList.toggle('vs-dc-done', on)));
    return ctx.part(wrap, file.id);
  }));

  ctx.on('markdown:view', () => cards.forEach((c) => c.paint && c.paint()));
  ctx.on('commits:select', (detail) => {
    filter = detail && detail.commit ? detail : null;
    apply();
  });
  ctx.onFocus((part) => {
    if (opens.has(part)) return opens.get(part)();
    const file = files.find((f) => f.id === part);
    if (file) pick(file);
    else {
      const owner = files.find((f) => (f.fragments || []).some((fr) => fr.id === part));
      if (owner) {
        pick(owner);
        if (opens.has(part)) opens.get(part)();
      }
    }
  });

  const root = el('div', { class: 'vs-dc' }, [tabBar, summary, list]);
  pick(files[0]);
  return root;
}
