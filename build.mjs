// Složí appku do dist/: zkopíruje web/, ze složky pisne/ udělá songs.json a přidá obrázky.
import fs from 'node:fs';
import path from 'node:path';
import { clean } from './web/js/sazba.js';

const OUT = 'dist';
const IMG = /\.(png|jpe?g|webp|gif)$/i;
const built = Date.now();

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync('web', OUT, { recursive: true });

const files = fs
  .readdirSync('pisne', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => path.join(f.parentPath ?? f.path, f.name));
const rel = (f) => path.relative('pisne', f).split(path.sep).join('/').normalize('NFC');

const songs = files
  .filter((f) => /\.txt$/i.test(f))
  .map((f) => ({
    path: rel(f).replace(/\.txt$/i, ''),
    text: clean(fs.readFileSync(f, 'utf8')).normalize('NFC'),
  }));

const used = new Set();
for (const s of songs) {
  const dir = path.posix.dirname(s.path);
  for (const m of s.text.matchAll(/^!\[[^\]]*\]\((.+)\)\s*$/gm)) used.add(`${dir}/${m[1]}`);
}

const images = [];
for (const f of files.filter((f) => IMG.test(f))) {
  const r = rel(f);
  images.push(r);
  fs.mkdirSync(path.join(OUT, 'pisne', path.dirname(r)), { recursive: true });
  fs.copyFileSync(f, path.join(OUT, 'pisne', r));
  // Samotný obrázek bez textu je taky píseň.
  const base = r.replace(IMG, '');
  if (!used.has(r) && !songs.some((s) => s.path === base)) {
    songs.push({ path: base, text: `![](${path.posix.basename(r)})\n` });
  }
}
for (const u of used) if (!images.includes(u)) console.warn(`Chybí obrázek: ${u}`);

fs.writeFileSync(path.join(OUT, 'songs.json'), JSON.stringify({ built, songs, images }));
const sw = path.join(OUT, 'sw.js');
fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace('__BUILT__', String(built)));
console.log(`Hotovo: ${songs.length} písní, ${images.length} obrázků`);
