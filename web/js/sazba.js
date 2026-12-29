// Vysází text písně do prvků stránky (bez innerHTML).
import { isChordLine, isCzech, parse, transposer } from './akordy.js';

export const IMAGE = /^!\[[^\]]*\]\((.+)\)\s*$/;
const TAB = /^\s*(?:[A-Ha-h][#b]?)?\s*[|:]*-.*--|^\s*(?:[A-Ha-h][#b]?)?\s*[|:]+[-\d].*--/;
const HEAD = /^\s*\[([^\]]+)\]\s*$/;
const isTab = (l) => TAB.test(l);

export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.filter((k) => k != null && k !== false));
  return e;
}

/** Úklid textu zkopírovaného z webu. Umí i akordy uvnitř textu: [Am]text. */
export function clean(text) {
  return (
    text
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n')
      .replace(/\u00a0/g, ' ')
      .replace(/[\u200b-\u200d]/g, '')
      .replace(/\[\/?(ch|tab)\]/g, '')
      .split('\n')
      .flatMap((l) => {
        let out = '';
        for (const ch of l) out += ch === '\t' ? ' '.repeat(8 - (out.length % 8)) : ch;
        return inline(out.trimEnd());
      })
      .join('\n')
      .replace(/^\n+|\n+$/g, '')
      .replace(/\n{4,}/g, '\n\n\n') + '\n'
  );
}

function inline(line) {
  if (![...line.matchAll(/\[([^\]]+)\]/g)].some((m) => parse(m[1]))) return [line];
  let chords = '';
  let words = '';
  for (const part of line.split(/(\[[^\]]+\])/)) {
    const c = /^\[(.+)\]$/.exec(part)?.[1];
    if (c && parse(c)) {
      if (chords.length && chords.length >= words.length) words = words.padEnd(chords.length + 1);
      chords = chords.padEnd(words.length) + c;
    } else words += part;
  }
  return words.trim() ? [chords, words.trimEnd()] : [chords];
}

/** Rozdělí text na bloky: tabulatura, dvojice akordy + text, řádek akordů, nadpis, text… */
export function blocks(text) {
  const lines = text.replace(/\n+$/, '').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; ) {
    const l = lines[i];
    if (!l.trim()) {
      out.push({ t: 'gap' });
      i++;
      continue;
    }
    // Odstavec s aspoň třemi řádky tabulatury se sází vcelku.
    let end = i;
    while (end < lines.length && lines[end].trim()) end++;
    if (lines.slice(i, end).filter(isTab).length >= 3) {
      if (!isTab(l) && !isChordLine(l) && !/^\s{6}/.test(l)) {
        out.push(single(l));
        i++;
        continue;
      }
      let last = end;
      while (!isTab(lines[last - 1]) && !/^\s{6}/.test(lines[last - 1])) last--;
      const tab = lines.slice(i, last);
      i = last;
      // Slova pod tabulaturou (odsazený řádek po mezeře) k ní patří.
      if (last === end && /^\s{6,}\S/.test(lines[end + 1] ?? '') && !(lines[end + 2] ?? '').trim() && !isChordLine(lines[end + 1])) {
        tab.push(lines[end + 1]);
        i = end + 2;
      }
      out.push({ t: 'tab', lines: tab });
      continue;
    }
    if (isChordLine(l)) {
      const n = lines[i + 1];
      if (n?.trim() && !isChordLine(n) && !HEAD.test(n) && !isTab(n) && !IMAGE.test(n)) {
        out.push({ t: 'pair', chords: l, words: n });
        i += 2;
      } else {
        out.push({ t: 'chords', chords: l });
        i++;
      }
      continue;
    }
    out.push(single(l));
    i++;
  }
  return out;
}

function single(l) {
  const img = IMAGE.exec(l);
  if (img) return { t: 'img', src: img[1] };
  const h = HEAD.exec(l);
  return h ? { t: 'head', text: h[1] } : { t: 'text', text: l };
}

const TOKEN = /[^\s,|]+/g;
const chordsOf = (bs) => bs.filter((b) => b.chords).flatMap((b) => b.chords.match(TOKEN).map(parse).filter(Boolean));

export const hasChords = (text) => chordsOf(blocks(text)).length > 0;

/** opts: steps, notation ('puvodni' | 'h' | 'b'), cols (znaků na řádek), image(name) → adresa */
export function render(text, { steps = 0, notation = 'puvodni', cols = 80, image }) {
  const bs = blocks(text);
  const chords = chordsOf(bs);
  const cz = isCzech(chords);
  const tr = transposer({ steps, cz, outCz: notation === 'puvodni' ? cz : notation === 'h', first: chords[0] });
  return bs.map((b) => {
    switch (b.t) {
      case 'gap': return el('div', { className: 'gap' });
      case 'head': return el('h2', {}, b.text);
      case 'img': {
        const src = image(b.src);
        return el('a', { href: src, target: '_blank', className: 'img' }, el('img', { src, alt: b.src.replace(/\.\w+$/, '') }));
      }
      case 'tab': return el('div', { className: 'tab' }, ...wrapTab(b.lines, cols).map((p) => el('pre', {}, p)));
      case 'chords': return el('div', { className: 'line ch' }, chordRow(b.chords, tr));
      case 'pair': return pair(b, tr);
      default: return el('div', { className: 'line' }, ...links(b.text));
    }
  });
}

function links(text) {
  return text.split(/(https?:\/\/\S+)/).map((p, i) => (i % 2 ? el('a', { href: p, target: '_blank', rel: 'noopener noreferrer' }, p) : p));
}

function chordRow(line, tr) {
  return line.replace(/([^\s,|]+)(\s*)/g, (_, t, sp) => {
    const n = tr(t);
    return n + (sp ? ' '.repeat(Math.max(1, sp.length + t.length - n.length)) : '');
  });
}

/** Každý akord drží nad svou slabikou i po zalomení řádku na mobilu. */
function pair({ chords, words }, tr) {
  const at = new Map([...chords.matchAll(/[^\s]+/g)].map((m) => [m.index, m[0].replace(TOKEN, tr)]));
  const text = words.padEnd(Math.max(...at.keys()) + 1);
  const cuts = new Set([0, ...at.keys()]);
  for (const m of text.matchAll(/\S+/g)) cuts.add(m.index);
  const pos = [...cuts].sort((a, b) => a - b);
  const row = el('div', { className: 'pair' });
  let word = null;
  pos.forEach((p, i) => {
    const part = text.slice(p, pos[i + 1]);
    const chord = at.get(p);
    word ??= row.appendChild(el('span', { className: 'w' }));
    word.append(el('span', { className: 'c' }, el('b', {}, chord ? chord + ' ' : ''), el('span', {}, part)));
    if (/\s$/.test(part)) word = null;
  });
  return row;
}

/** Široká tabulatura se na úzkém displeji rozdělí na kusy pod sebe, nejlépe na taktové čáře. */
export function wrapTab(lines, cols) {
  const tabs = lines.filter(isTab);
  const total = Math.max(...lines.map((l) => l.length));
  const prefix = Math.max(...tabs.map((l) => /^\s*(?:[A-Ha-h][#b]?)?\|?/.exec(l)[0].length));
  const width = Math.max(cols, prefix + 12);
  const noSplit = (c) => lines.every((l) => isTab(l) || !(l[c - 1]?.trim() && l[c]?.trim()));
  const bar = (c) => tabs.every((l) => l.length < c || l[c - 1] === '|') && !tabs.some((l) => l[c] === '|');
  const dash = (c) => tabs.every((l) => l.length <= c || (l[c - 1] === '-' && l[c] === '-'));
  const out = [];
  for (let from = 0; from < total; ) {
    const room = from ? width - prefix : width;
    let to = from + room;
    if (to < total) {
      const range = Array.from({ length: Math.floor(room / 2) }, (_, i) => to - i);
      to =
        range.find((c) => bar(c) && noSplit(c)) ?? range.find((c) => dash(c) && noSplit(c)) ??
        range.find(bar) ?? range.find(dash) ?? to;
    }
    const part = lines
      .map((l) => {
        const s = l.slice(from, to);
        return from && s.trim() ? (isTab(l) ? l.slice(0, prefix) : ' '.repeat(prefix)) + s : s;
      })
      .filter((s) => s.trim());
    if (part.length) out.push(part.join('\n'));
    from = to;
  }
  return out;
}
