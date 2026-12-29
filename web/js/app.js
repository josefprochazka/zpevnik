import { el, hasChords, render } from './sazba.js';
import { store, encodePath } from './ulozeni.js';

const app = document.getElementById('app');
let songs = [];
let homeScroll = 0;
let leave = () => {};

const collator = new Intl.Collator('cs', { sensitivity: 'base', numeric: true });
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function describe(song) {
  const parts = song.path.split('/');
  const name = parts.pop();
  const i = name.indexOf(' - ');
  return {
    ...song,
    dir: parts.join('/'),
    section: parts[0] ?? 'Ostatní',
    group: parts.slice(1).join(' / '),
    artist: i < 0 ? '' : name.slice(0, i),
    title: i < 0 ? name : name.slice(i + 3),
  };
}

async function load() {
  const res = await fetch('songs.json');
  if (!res.ok) throw new Error('songs.json');
  songs = (await res.json()).songs.map(describe).sort((a, b) => collator.compare(a.title, b.title));
}
const link = (view, path) => `#/${view}${path ? '/' + encodePath(path) : ''}`;
const btn = (label, title, onclick, props = {}) => el('button', { type: 'button', title, 'aria-label': title, onclick, ...props }, label);

/* ---------- Obsah ---------- */
function home() {
  const sections = [...new Set(songs.map((s) => s.section))].sort(collator.compare);
  let section = store.get('section');
  if (!sections.includes(section)) section = sections[0];

  const search = el('input', { type: 'search', placeholder: 'Hledat ve zpěvníku', 'aria-label': 'Hledat', autocomplete: 'off', value: sessionStorage.getItem('q') ?? '' });
  const tabs = el('nav', { className: 'sections', 'aria-label': 'Oddíly' });
  const list = el('div');

  const entry = (s, note) =>
    el('li', {}, el('a', { href: link('p', s.path) }, el('span', { className: 't' }, s.title), el('i', { className: 'dots' }), el('span', { className: 'a' }, note ?? s.artist)));

  const draw = () => {
    const q = plain(search.value.trim());
    sessionStorage.setItem('q', search.value);
    tabs.hidden = !!q;
    tabs.replaceChildren(
      ...sections.map((n) =>
        btn(n, n, () => {
          section = n;
          store.set('section', n);
          draw();
        }, { 'aria-pressed': String(n === section) })
      )
    );
    if (q) {
      const byName = songs.filter((s) => plain(`${s.artist} ${s.title} ${s.artist}`).includes(q));
      const byText = songs.filter((s) => !byName.includes(s) && plain(s.text).includes(q));
      list.replaceChildren(
        byName.length + byText.length
          ? el('ul', { className: 'toc' }, ...[...byName, ...byText].map((s) => entry(s, [s.artist, s.group || s.section].filter(Boolean).join(', '))))
          : el('p', { className: 'info' }, 'Nic takového ve zpěvníku není.')
      );
      return;
    }
    const inSection = songs.filter((s) => s.section === section);
    // „Moje písně“ první, ostatní podle abecedy.
    const groups = [...new Set(inSection.map((s) => s.group))].sort((a, b) => (b === 'Moje písně') - (a === 'Moje písně') || collator.compare(a, b));
    list.replaceChildren(
      ...groups.flatMap((g) => [g && el('h2', {}, g), el('ul', { className: 'toc' }, ...inSection.filter((s) => s.group === g).map((s) => entry(s)))]).filter(Boolean)
    );
  };
  search.oninput = draw;
  draw();

  app.replaceChildren(
    el('header', { className: 'cover' }, el('h1', {}, 'Zpěvník'), el('p', {}, 'akordy a taby pro kytaru')),
    search,
    tabs,
    list,
    el('footer', {}, el('a', { href: '#/nastaveni' }, 'Nastavení'), installer, el('p', {}, `Vydáno vlastním nákladem. ${count(songs.length)}. Cena Kčs 0,—`))
  );
  document.title = 'Zpěvník';
  scrollTo(0, homeScroll);
  leave = () => {};
}

// Tlačítko se ukáže, jen když prohlížeč instalaci nabízí (Chrome, Edge) a appka ještě není nainstalovaná.
let installEvent;
const installer = btn('Nainstalovat jako appku', 'Nainstalovat jako appku', async () => {
  installer.hidden = true;
  await installEvent?.prompt();
}, { className: 'quiet', hidden: true });
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  installer.hidden = false;
});
addEventListener('appinstalled', () => (installer.hidden = true));

const count = (n) => `${n} ${n === 1 ? 'píseň' : n > 1 && n < 5 ? 'písně' : 'písní'}`;

/* ---------- Píseň ---------- */
function imageUrl(song) {
  return (name) => 'pisne/' + encodePath(`${song.dir}/${name}`);
}

function columns(box) {
  const probe = el('span', { className: 'probe' }, '0'.repeat(100));
  box.append(probe);
  const w = probe.getBoundingClientRect().width / 100;
  probe.remove();
  return Math.max(20, Math.floor(box.clientWidth / w));
}

/** Kapodastr předepsaný v textu písně („Capo 3“, „Capo IV“), jinak 0. */
function writtenCapo(text) {
  const m = /^\W*capo\W*(\d{1,2}|[IVX]+)\b/im.exec(text);
  if (!m) return 0;
  const n = Number(m[1]) || ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].indexOf(m[1].toUpperCase());
  return n > 0 && n < 12 ? n : 0;
}

function songView(path) {
  const song = songs.find((s) => s.path === path);
  if (!song) return missing();
  const allSteps = store.get('steps', {});
  let steps = allSteps[path] ?? 0;
  // Hmaty = zápis + transpozice − posun kapodastru, takže s kapodastrem zní píseň stejně.
  const baseCapo = writtenCapo(song.text);
  const allCapos = store.get('capo', {});
  let capo = allCapos[path] ?? baseCapo;
  const capoShown = el('button', { type: 'button', className: 'steps', title: 'Zpět na původní kapodastr', onclick: () => setCapo(baseCapo) });
  let size = store.get('size', 16);
  const body = el('article', { className: 'song' });
  const shown = el('button', { type: 'button', className: 'steps', title: 'Zpět na původní tóninu', onclick: () => shift(0) });

  const draw = () => {
    body.style.fontSize = size + 'px';
    shown.textContent = steps > 0 ? `+${steps}` : steps < 0 ? `−${-steps}` : '0';
    shown.setAttribute('aria-label', `Transpozice ${shown.textContent}, klepnutím zpět na původní`);
    capoShown.textContent = capo;
    capoShown.setAttribute('aria-label', `Kapodastr ${capo}, klepnutím zpět na původní`);
    const shapes = steps + baseCapo - capo;
    body.replaceChildren(...render(song.text, { steps: shapes, notation: store.get('notation', 'puvodni'), cols: columns(body), image: imageUrl(song) }));
    if (capo !== baseCapo) body.prepend(el('p', { className: 'info' }, capo ? `Kapodastr dej na ${capo}. pražec.` : 'Hraj bez kapodastru.'));
    if (shapes && body.querySelector('.tab, .img')) body.prepend(el('p', { className: 'info' }, 'Transponují se jen akordy, tabulatury a obrázky zůstávají v původní tónině.'));
  };
  const shift = (n) => {
    steps = n % 12;
    if (steps) allSteps[path] = steps;
    else delete allSteps[path];
    store.set('steps', allSteps);
    draw();
  };
  const setCapo = (n) => {
    capo = Math.min(11, Math.max(0, n));
    if (capo !== baseCapo) allCapos[path] = capo;
    else delete allCapos[path];
    store.set('capo', allCapos);
    draw();
  };
  const zoom = (d) => {
    size = Math.min(32, Math.max(10, size + d));
    store.set('size', size);
    draw();
  };

  // Samočinné posouvání stránky při hraní
  let speed = store.get('speed', 20);
  let raf = 0;
  const speedBox = el('span', { className: 'group speed', hidden: true });
  const play = btn('▶', 'Posouvat text', () => (raf ? stop() : start()));
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    play.textContent = '▶';
    speedBox.hidden = true;
  };
  const start = () => {
    let y = scrollY;
    let last = performance.now();
    const step = (now) => {
      if (Math.abs(scrollY - y) > 3) y = scrollY; // ruční posun má přednost
      y += (speed * Math.min(100, now - last)) / 1000;
      last = now;
      scrollTo(0, y);
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 1) return stop();
      raf = requestAnimationFrame(step);
    };
    play.textContent = '■';
    speedBox.hidden = false;
    raf = requestAnimationFrame(step);
  };
  const tempo = (k) => {
    speed = Math.min(120, Math.max(5, Math.round(speed * k)));
    store.set('speed', speed);
  };
  speedBox.append(btn('«', 'Posouvat pomaleji', () => tempo(0.8)), btn('»', 'Posouvat rychleji', () => tempo(1.25)));

  app.replaceChildren(
    el('div', { className: 'bar' },
      el('a', { href: '#/', title: 'Zpět na obsah' }, '←', el('span', { className: 'wide' }, ' Obsah')),
      hasChords(song.text) && el('div', { className: 'keys' },
        el('span', { className: 'group', role: 'group', 'aria-label': 'Transpozice' }, el('span', { className: 'label' }, 'Tónina'), btn('−', 'O půltón níž', () => shift(steps - 1)), shown, btn('+', 'O půltón výš', () => shift(steps + 1))),
        el('span', { className: 'group', role: 'group', 'aria-label': 'Kapodastr' }, el('span', { className: 'label' }, 'Capo'), btn('−', 'Kapodastr o pražec níž', () => setCapo(capo - 1)), capoShown, btn('+', 'Kapodastr o pražec výš', () => setCapo(capo + 1)))),
      el('span', { className: 'group' }, btn('A−', 'Menší písmo', () => zoom(-1)), btn('A+', 'Větší písmo', () => zoom(1))),
      el('span', { className: 'group' }, play), speedBox),
    el('header', { className: 'title' }, el('h1', {}, song.title), song.artist && el('p', {}, song.artist)),
    body
  );
  draw();
  document.title = song.title;
  scrollTo(0, 0);

  let width = body.clientWidth;
  const onResize = () => {
    if (body.clientWidth !== width) {
      width = body.clientWidth;
      draw();
    }
  };
  addEventListener('resize', onResize);
  document.fonts.ready.then(() => body.isConnected && draw());

  // Displej při hraní nezhasne.
  let lock;
  const wake = async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      const l = await navigator.wakeLock?.request('screen');
      if (body.isConnected) lock = l;
      else l?.release();
    } catch { /* nepodporováno nebo šetření baterie */ }
  };
  wake();
  document.addEventListener('visibilitychange', wake);
  leave = () => {
    stop();
    removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', wake);
    lock?.release().catch(() => {});
  };
}

function missing() {
  app.replaceChildren(el('p', { className: 'info' }, 'Tahle píseň ve zpěvníku není. '), el('a', { href: '#/' }, 'Zpět na obsah'));
}

/* ---------- Nastavení ---------- */
function settings() {
  const choice = (label, key, def, options, after = () => {}) => {
    const s = el('select', { onchange: () => { store.set(key, s.value); after(); } }, ...options.map(([v, t]) => el('option', { value: v }, t)));
    s.value = store.get(key, def);
    return el('label', {}, label, s);
  };
  app.replaceChildren(
    el('div', { className: 'bar' }, el('a', { href: '#/' }, '← Obsah')),
    el('header', { className: 'title' }, el('h1', {}, 'Nastavení')),
    el('div', { className: 'form' },
      choice('Značení tónu H', 'notation', 'puvodni', [['puvodni', 'Jak je v písni'], ['h', 'České (H, B)'], ['b', 'Anglické (B, Bb)']]),
      choice('Papír', 'theme', 'auto', [['auto', 'Podle zařízení'], ['den', 'Světlý'], ['noc', 'Tmavý']], theme))
  );
  document.title = 'Nastavení';
  scrollTo(0, 0);
  leave = () => {};
}

function theme() {
  const t = store.get('theme', 'auto');
  const dark = t === 'noc' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'noc' : 'den';
  document.querySelector('meta[name=theme-color]').content = dark ? '#1d1914' : '#eee5cf';
}

/* ---------- Start ---------- */
let current = '';
function route() {
  if (current === '') homeScroll = lastY;
  leave();
  const [, view = '', ...rest] = location.hash.split('/');
  current = view;
  let path;
  try {
    path = rest.map(decodeURIComponent).join('/') || undefined;
  } catch {
    return missing();
  }
  if (view === 'p') songView(path);
  else if (view === 'nastaveni') settings();
  else home();
}
let lastY = 0;
addEventListener('scroll', () => { if (current === '') lastY = scrollY; }, { passive: true });

theme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme);
history.scrollRestoration = 'manual';
try {
  await load();
  addEventListener('hashchange', route);
  route();
} catch (e) {
  console.error(e);
  app.replaceChildren(el('p', { className: 'info' }, 'Zpěvník se nepodařilo načíst. Zkontroluj připojení a otevři ho znovu.'));
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
