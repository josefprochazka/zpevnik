// Rozpoznání a transpozice akordů. České značení: H = 11. půltón, B = 10. Anglické: B = 11, Bb = 10.
const RE = /^(\(?)(Cis|Dis|Fis|Gis|Ais|Des|Ges|Es|As|[A-H][#♯b♭]?)((?:maj|min|mi|m|M|dim|aug|sus|add|[0-9+#b°ø]|-(?=\d)|\([#b\d]+\))*)(?:\/([A-H][#♯b♭]?))?(\)?[*]*)$/;
const PIT = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, H: 11 };
const CZ = { Cis: 1, Dis: 3, Fis: 6, Gis: 8, Ais: 10, Des: 1, Ges: 6, Es: 3, As: 8 };
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const FILL = /^(%|[-–:/.*]+|x\s?\d+|\d+\s?x|\d+|N\.?C\.?)$/i;

export const parse = (t) => {
  const m = RE.exec(t);
  return m && { pre: m[1], root: m[2], type: m[3], bass: m[4], post: m[5] };
};

const LABEL = /^\s*(\[[^\]]*\]|[\p{L}][\p{L}\d .]*:|\*:)/u;

export function isChordLine(line) {
  const words = line
    .replace(LABEL, (m, l) => (l.startsWith('[') && parse(l.slice(1, -1)) ? m : ' '))
    .replace(/\([^)]*\)/g, (m) => (parse(m) ? m : ' '))
    .split(/[\s,|]+/)
    .filter(Boolean);
  return words.some(parse) && words.every((w) => parse(w) || FILL.test(w));
}

/** Jsou akordy v písni psané česky (H, Ami)? */
export function isCzech(chords) {
  return chords.some((c) => /^H|is$|^[EA]s$/.test(c.root) || c.bass?.[0] === 'H' || /^mi(?!n)/.test(c.type));
}

function pitch(n, cz) {
  if (n in CZ) return CZ[n];
  const acc = n[1];
  if (n[0] === 'B') return acc === '#' || acc === '♯' ? (cz ? 11 : 0) : acc || cz ? 10 : 11;
  return (PIT[n[0]] + (acc ? (/[#♯]/.test(acc) ? 1 : -1) : 0) + 12) % 12;
}

/** Vrátí funkci, která přepíše jeden akord. opts: steps, cz (zdroj), outCz (výstup), first (první akord písně) */
export function transposer({ steps, cz, outCz, first }) {
  let flat = false;
  if (first) {
    const key = (((pitch(first.root, cz) + steps) % 12) + 12) % 12;
    const minor = /^m(?!aj)/.test(first.type);
    flat = (minor ? [0, 2, 5, 7, 10] : [1, 3, 5, 8, 10]).includes(key);
  }
  const note = (n) => {
    const from = pitch(n, cz);
    if (!steps && !(from === 11 && /^[HB]$/.test(n)) && !(from === 10 && n[0] === 'B')) return n;
    const p = (((from + steps) % 12) + 12) % 12;
    if (p === 11) return outCz ? 'H' : 'B';
    if (p === 10 && (outCz || !steps)) return outCz ? 'B' : 'Bb';
    return (flat ? FLAT : SHARP)[p];
  };
  return (t) => {
    if (!steps && cz === outCz) return t;
    const c = parse(t);
    return c ? c.pre + note(c.root) + c.type + (c.bass ? '/' + note(c.bass) : '') + c.post : t;
  };
}
