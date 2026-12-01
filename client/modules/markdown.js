(function () {
  'use strict';
  var vs = (window.verstat = window.verstat || {});

  var FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
  var HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
  var HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
  var QUOTE = /^ {0,3}> ?(.*)$/;
  var ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
  var TABLE_SEP = /^ *\|? *:?-+:? *(?:\| *:?-+:? *)*\|? *$/;
  var SETEXT = /^ {0,3}(=+|-+)[ \t]*$/;

  function blank(line) {
    return line.trim() === '';
  }

  function cells(line) {
    var s = line.trim().replace(/^\|/, '').replace(/(^|[^\\])\|$/, '$1');
    var out = [];
    var cur = '';
    for (var i = 0; i < s.length; i++) {
      if (s[i] === '\\' && s[i + 1] === '|') {
        cur += '|';
        i++;
      } else if (s[i] === '|') {
        out.push(cur.trim());
        cur = '';
      } else cur += s[i];
    }
    out.push(cur.trim());
    return out;
  }

  function isTable(lines, i) {
    return i + 1 < lines.length && lines[i].indexOf('|') >= 0 && lines[i + 1].indexOf('-') >= 0 && TABLE_SEP.test(lines[i + 1]);
  }

  function starts(lines, i) {
    var line = lines[i];
    return FENCE.test(line) || HEADING.test(line) || HR.test(line) || QUOTE.test(line) || ITEM.test(line) || isTable(lines, i);
  }

  // Line ranges are 1-based.
  function parse(lines) {
    var blocks = [];
    var i = 0;
    var n = lines.length;
    while (i < n) {
      var line = lines[i];
      var m;
      if (blank(line)) {
        i++;
        continue;
      }
      if ((m = line.match(FENCE))) {
        var mark = m[1];
        var rows = [];
        var j = i + 1;
        while (j < n && !(lines[j].trim().indexOf(mark[0].repeat(mark.length)) === 0 && /^ {0,3}[`~]+\s*$/.test(lines[j]))) {
          rows.push({ line: j + 1, text: lines[j] });
          j++;
        }
        blocks.push({ type: 'code', lang: m[2].trim().split(/\s+/)[0] || '', start: i + 1, end: Math.min(j + 1, n), rows: rows });
        i = j + 1;
        continue;
      }
      if ((m = line.match(HEADING))) {
        blocks.push({ type: 'h' + Math.min(4, m[1].length), text: m[2] || '', start: i + 1, end: i + 1 });
        i++;
        continue;
      }
      if (HR.test(line)) {
        blocks.push({ type: 'hr', start: i + 1, end: i + 1 });
        i++;
        continue;
      }
      if (isTable(lines, i)) {
        var trows = [{ line: i + 1, cells: cells(line), head: true }];
        var k = i + 2;
        while (k < n && !blank(lines[k]) && lines[k].indexOf('|') >= 0) {
          trows.push({ line: k + 1, cells: cells(lines[k]) });
          k++;
        }
        blocks.push({ type: 'table', start: i + 1, end: k, rows: trows });
        i = k;
        continue;
      }
      if (QUOTE.test(line)) {
        var parts = [];
        var q = i;
        while (q < n && (m = lines[q].match(QUOTE))) {
          parts.push(m[1]);
          q++;
        }
        blocks.push({ type: 'quote', text: parts.join(' ').trim(), start: i + 1, end: q });
        i = q;
        continue;
      }
      if ((m = line.match(ITEM))) {
        var indent = m[1].replace(/\t/g, '  ').length;
        var text = [m[3]];
        var e = i + 1;
        while (e < n && !blank(lines[e]) && !ITEM.test(lines[e]) && !starts(lines, e)) {
          text.push(lines[e].trim());
          e++;
        }
        var ordered = /\d/.test(m[2]);
        blocks.push({
          type: ordered ? 'oli' : 'li',
          num: ordered ? m[2].slice(0, -1) : null,
          depth: Math.min(3, Math.floor(indent / 2)),
          text: text.join(' ').trim(),
          start: i + 1,
          end: e,
        });
        i = e;
        continue;
      }
      var para = [line.trim()];
      var p = i + 1;
      var setext = null;
      while (p < n && !blank(lines[p])) {
        if ((m = lines[p].match(SETEXT))) {
          setext = m[1][0] === '=' ? 'h1' : 'h2';
          p++;
          break;
        }
        if (starts(lines, p)) break;
        para.push(lines[p].trim());
        p++;
      }
      blocks.push({ type: setext || 'p', text: para.join(' '), start: i + 1, end: p });
      i = p;
    }
    return blocks;
  }

  function byLine(blocks) {
    var at = {};
    blocks.forEach(function (b) {
      for (var l = b.start; l <= b.end; l++) at[l] = b;
    });
    return at;
  }

  function rowOf(block, line) {
    for (var i = 0; i < block.rows.length; i++) if (block.rows[i].line === line) return block.rows[i];
    return null;
  }

  function fragment(oldLines, newLines, hunkLines) {
    var oldBlocks = oldLines ? parse(oldLines) : [];
    var newBlocks = newLines ? parse(newLines) : [];
    var at = { old: byLine(oldBlocks), now: byLine(newBlocks) };
    var items = [];
    var seen = {};
    var rowItem = null;
    var oldToNew = {};
    var removed = [];
    hunkLines.forEach(function (l) {
      if (l.kind === 'context') oldToNew[l.old] = l.new;
    });
    hunkLines.forEach(function (l) {
      var side = l.kind === 'del' ? 'old' : 'now';
      var line = side === 'old' ? l.old : l.new;
      var block = at[side][line];
      if (!block) {
        if (!blank(l.text)) rowItem = null;
        return;
      }
      var sign = l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' ';
      if (block.rows) {
        var row = rowOf(block, line);
        if (!row) return;
        if (!rowItem || rowItem.type !== block.type || (rowItem.side === side && rowItem.last !== block)) {
          rowItem = { type: block.type, lang: block.lang, start: block.start, sign: ' ', rows: [], blocks: [] };
          items.push(rowItem);
        }
        rowItem.side = side;
        rowItem.last = block;
        if (rowItem.blocks.indexOf(block) < 0) rowItem.blocks.push(block);
        rowItem.rows.push({ sign: sign, line: line, text: row.text, cells: row.cells, head: row.head });
        if (sign !== ' ') rowItem.sign = '~';
        return;
      }
      rowItem = null;
      var key = side + ':' + block.start;
      if (seen[key]) {
        if (sign === '+') seen[key].sign = '+';
        return;
      }
      var item = { type: block.type, text: block.text, num: block.num, depth: block.depth, start: block.start, line: block.start, sign: sign };
      seen[key] = item;
      items.push(item);
      if (sign === '-') removed.push(block);
    });
    removed.forEach(function (block) {
      for (var l = block.start; l <= block.end; l++) {
        var nb = oldToNew[l] && at.now[oldToNew[l]];
        var twin = nb && seen['now:' + nb.start];
        if (twin && twin.sign === ' ') twin.sign = '+';
      }
    });

    items.forEach(function (item) {
      if (item.type !== 'table') return;
      var hasHead = item.rows.some(function (r) { return r.head; });
      if (hasHead) return;
      var source = item.blocks[0];
      var head = source.rows[0];
      item.rows.unshift({ sign: ' ', line: head.line, cells: head.cells, head: true, filled: true });
    });

    var ordered = [];
    var run = [];
    function flush() {
      run.sort(function (a, b) { return (a.sign === '-' ? 0 : 1) - (b.sign === '-' ? 0 : 1); });
      ordered.push.apply(ordered, run);
      run = [];
    }
    items.forEach(function (item) {
      if (item.sign === '-' || item.sign === '+') run.push(item);
      else {
        flush();
        ordered.push(item);
      }
    });
    flush();

    var first = ordered[0];
    if (first && !/^h[1-4]$/.test(first.type)) {
      var fromOld = first.sign === '-' && !hunkLines.some(function (l) { return l.kind !== 'del'; });
      var pool = fromOld ? oldBlocks : newBlocks;
      var startLine = fromOld ? first.start : firstNewLine(hunkLines);
      var heading = null;
      pool.forEach(function (b) {
        if (/^h[1-4]$/.test(b.type) && b.start < startLine) heading = b;
      });
      if (heading) ordered.unshift({ type: heading.type, text: heading.text, start: heading.start, line: heading.start, sign: ' ', section: true });
    }
    return ordered;
  }

  function firstNewLine(hunkLines) {
    for (var i = 0; i < hunkLines.length; i++) if (hunkLines[i].new !== undefined) return hunkLines[i].new;
    return Infinity;
  }

  function inline(text, style) {
    var out = [];
    var base = style || {};
    var re = /(`+)([\s\S]*?[^`])\1(?!`)|(\*\*|__)(?=\S)([\s\S]*?\S)\3|(\*|_)(?=\S)([\s\S]*?\S)\5(?![\w*])|!?\[([^\]]*)\]\(([^)\s]*)(?:\s+"[^"]*")?\)|<(https?:\/\/[^>\s]+)>/g;
    var i = 0;
    var m;
    function push(t, extra) {
      if (t === '') return;
      var run = { t: t };
      for (var k in base) run[k] = base[k];
      for (var e in extra || {}) run[e] = extra[e];
      out.push(run);
    }
    while ((m = re.exec(text))) {
      if (m[5] === '_' && /\w/.test(text[m.index - 1] || '')) {
        re.lastIndex = m.index + 1;
        continue;
      }
      if (m.index > i) push(text.slice(i, m.index).replace(/\\([\\`*_[\]()#+\-.!|])/g, '$1'));
      if (m[1]) push(m[2].trim() || m[2], { code: true });
      else if (m[3]) out.push.apply(out, inline(m[4], merge(base, { b: true })));
      else if (m[5]) out.push.apply(out, inline(m[6], merge(base, { i: true })));
      else if (m[0][0] === '!') push(m[7]);
      else if (m[0][0] === '[') out.push.apply(out, inline(m[7], merge(base, /^https?:\/\//.test(m[8]) ? { href: m[8] } : { link: true })));
      else push(m[9], { href: m[9] });
      i = re.lastIndex;
    }
    if (i < text.length) push(text.slice(i).replace(/\\([\\`*_[\]()#+\-.!|])/g, '$1'));
    return out;
  }

  function merge(a, b) {
    var o = {};
    for (var k in a) o[k] = a[k];
    for (var j in b) o[j] = b[j];
    return o;
  }

  var MARK = { '+': '+', '-': '−', ' ': '' };

  function runs(text) {
    return inline(text || '').map(function (run) {
      var node = run.code ? vs.el('code', { class: 'vs-md-code' }, run.t) : run.t;
      if (run.i) node = vs.el('em', {}, node);
      if (run.b) node = vs.el('strong', {}, node);
      if (run.href) node = vs.el('a', { href: run.href, target: '_blank', rel: 'noopener noreferrer' }, node);
      return node;
    });
  }

  function signMark(sign) {
    return vs.el('span', { class: 'vs-md-mark vs-md-mark-' + (sign === '+' ? 'add' : 'del'), 'aria-hidden': 'true' }, MARK[sign]);
  }

  function signClass(sign) {
    return sign === '+' ? ' vs-md-add' : sign === '-' ? ' vs-md-del' : '';
  }

  function render(items, opts) {
    var o = opts || {};
    function hitClass(start, end) {
      return o.hit && o.hit(start, end) ? ' vs-hit' : '';
    }
    function row(line, sign, body, extra) {
      return vs.el('div', { class: 'vs-md-row' + (extra || '') }, [
        vs.el('span', { class: 'vs-md-ln' }, line === undefined ? '' : String(line)),
        o.numbersOnly ? null : vs.el('span', { class: 'vs-md-sign' }, sign === ' ' ? '' : signMark(sign)),
        body,
      ]);
    }
    function codeRows(item) {
      return item.rows.map(function (r) {
        return row(r.line, r.sign, vs.el('div', { class: 'vs-md-block vs-md-pre' + signClass(r.sign), 'data-no-terms': true }, r.text || ' '), hitClass(r.line, r.line));
      });
    }
    function tableRow(item) {
      var cols = Math.max.apply(null, item.rows.map(function (r) { return r.cells.length; }));
      var nodes = [];
      item.rows.forEach(function (r) {
        var hit = hitClass(r.line, r.line);
        for (var c = 0; c < cols; c++) {
          nodes.push(vs.el('div', {
            class: 'vs-md-cell' + (r.head ? ' vs-md-th' : '') + signClass(r.sign) + (hit && c === 0 ? hit + ' vs-hit-first' : hit),
          }, [c === 0 && r.sign !== ' ' ? signMark(r.sign) : null].concat(runs(r.cells[c]))));
        }
      });
      var table = vs.el('div', { class: 'vs-md-table', style: 'grid-template-columns:repeat(' + cols + ', auto)' }, nodes);
      var changed = item.rows.filter(function (r) { return r.sign !== ' '; });
      return row(changed.length ? changed[0].line : item.start, ' ', vs.el('div', { class: 'vs-md-block vs-md-tablewrap' }, table));
    }
    function blockNode(item) {
      if (item.type === 'code') return codeRows(item);
      if (item.type === 'table') return [tableRow(item)];
      var cls = 'vs-md-block vs-md-' + item.type + signClass(item.sign) + (item.section ? ' vs-md-section' : '');
      var body;
      if (item.type === 'hr') body = vs.el('div', { class: cls }, vs.el('hr'));
      else if (item.type === 'li' || item.type === 'oli') {
        body = vs.el('div', { class: cls, style: item.depth ? 'margin-left:' + item.depth * 18 + 'px' : null }, [
          vs.el('span', { class: 'vs-md-bullet' }, item.type === 'li' ? '•' : item.num + '.'),
          vs.el('span', {}, runs(item.text)),
        ]);
      } else if (item.type === 'quote') {
        body = vs.el('div', { class: cls }, [vs.el('span', { class: 'vs-md-bullet' }, '›'), vs.el('span', {}, runs(item.text))]);
      } else body = vs.el('div', { class: cls }, runs(item.text));
      return [row(item.line, item.sign, body, hitClass(item.start, item.end))];
    }
    var nodes = [];
    items.forEach(function (item) { nodes.push.apply(nodes, blockNode(item)); });
    return vs.el('div', { class: 'vs-md' + (o.numbersOnly ? ' vs-md-whole' : '') }, nodes);
  }

  function frontMatterEnd(lines) {
    var first = 1;
    while (/^#(?!#)/.test(lines[first] || '')) first++;
    if (!/^---[ \t]*$/.test(lines[0] || '') || !/^[\w."'-]+[ \t]*:/.test(lines[first] || '')) return 0;
    for (var i = first + 1; i < lines.length; i++) {
      if (/^(?:---|\.\.\.)[ \t]*$/.test(lines[i])) return i + 1;
      if (first > 1 && blank(lines[i])) return 0;
    }
    return 0;
  }

  function whole(lines) {
    var front = frontMatterEnd(lines);
    var blocks = parse(lines.map(function (line, i) { return i < front ? '' : line; }));
    if (front) {
      blocks.unshift({
        type: 'code', lang: 'yaml', start: 1, end: front,
        rows: lines.slice(1, front - 1).map(function (text, i) { return { line: i + 2, text: text }; }),
      });
    }
    return blocks.map(function (b) {
      return merge(b, b.rows
        ? { sign: ' ', rows: b.rows.map(function (r) { return merge(r, { sign: ' ' }); }) }
        : { sign: ' ', line: b.start });
    });
  }

  function meets(range, span) {
    return range[0] <= span[1] && range[1] >= span[0];
  }

  // Fences, table separators and blank lines are not drawn: a span on them moves to the nearest drawn place.
  function hits(items, spans) {
    var drawn = [];
    items.forEach(function (item) {
      if (item.rows) item.rows.forEach(function (r) { drawn.push([r.line, r.line]); });
      else drawn.push([item.start, item.end]);
    });
    function nearest(span) {
      var owner = items.filter(function (item) { return item.rows && item.rows.length && meets([item.start, item.end], span); })[0];
      var best = null;
      if (owner) {
        owner.rows.forEach(function (r) {
          var away = r.line < span[0] ? span[0] - r.line : r.line - span[1];
          if (!best || away < best.away) best = { away: away, at: [r.line, r.line] };
        });
        return best.at;
      }
      drawn.forEach(function (range) { if (range[1] < span[0]) best = range; });
      return best || drawn[0];
    }
    var placed = spans.map(function (span) {
      return drawn.some(function (range) { return meets(range, span); }) ? span : nearest(span);
    }).filter(Boolean);
    return function (start, end) {
      return placed.some(function (span) { return meets([start, end], span); });
    };
  }

  var raw = false;

  function setRaw(on) {
    if (raw === !!on) return;
    raw = !!on;
    vs.emit('markdown:view', { raw: raw });
  }

  function switcher(labels) {
    function button(text, asRaw) {
      var node = vs.el('button', {
        type: 'button',
        class: 'vs-md-view',
        onclick: function () {
          var top = node.getBoundingClientRect().top;
          setRaw(asRaw);
          window.scrollBy(0, node.getBoundingClientRect().top - top);
        },
      }, text);
      return node;
    }
    var formattedButton = button(labels.formatted, false);
    var rawButton = button(labels.raw, true);
    function paint() {
      formattedButton.setAttribute('aria-pressed', raw ? 'false' : 'true');
      rawButton.setAttribute('aria-pressed', raw ? 'true' : 'false');
    }
    paint();
    return {
      node: vs.el('div', { class: 'vs-md-views', role: 'group', 'aria-label': labels.label }, [formattedButton, rawButton]),
      paint: paint,
    };
  }

  function fileView(path, file, spans) {
    if (!/\.(?:md|markdown)$/i.test(path) || !file || !file.lines) return null;
    var control = switcher({ label: vs.t('markdown.view'), formatted: vs.t('markdown.formatted'), raw: vs.t('markdown.raw') });
    return {
      node: control.node,
      paint: function () {
        control.paint();
        if (raw) return null;
        var items = whole(file.lines);
        return render(items, { numbersOnly: true, hit: hits(items, spans) });
      },
    };
  }

  vs.markdown = {
    parse: parse,
    fragment: fragment,
    inline: inline,
    render: render,
    mark: signMark,
    signClass: signClass,
    whole: whole,
    isRaw: function () { return raw; },
    setRaw: setRaw,
    switcher: switcher,
    fileView: fileView,
  };
})();
