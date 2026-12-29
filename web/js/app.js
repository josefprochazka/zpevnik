import { clean, el, hasChords, render, IMAGE } from './sazba.js';
import { REPO, store, encodePath, exists, putFile, deleteFile, mergePending, addPending } from './ulozeni.js';

const app = document.getElementById('app');
const TOKEN_URL = `https://github.com/settings/personal-access-tokens/new?name=${encodeURIComponent('Zpěvník')}&description=${encodeURIComponent('Přidávání písní z appky')}&expires_in=365&contents=write`;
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
  refresh(await res.json());
}
let live;
function refresh(data = live) {
  live = data;
  songs = mergePending(data).map(describe).sort((a, b) => collator.compare(a.title, b.title));
}

const link = (view, path) => `#/${view}${path ? '/' + encodePath(path) : ''}`;
const btn = (label, title, onclick, props = {}) => el('button', { type: 'button', title, 'aria-label': title, onclick, ...props }, label);

let toastTimer;
function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 5000);
}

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
    el('footer', {}, el('a', { href: '#/nova', className: 'button' }, 'Přidat píseň'), el('a', { href: '#/nastaveni' }, 'Nastavení'), installer, el('p', {}, `Vydáno vlastním nákladem. ${count(songs.length)}. Cena Kčs 0,—`))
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
  return (name) => song.images?.[name] ?? 'pisne/' + encodePath(`${song.dir}/${name}`);
}

function columns(box) {
  const probe = el('span', { className: 'probe' }, '0'.repeat(100));
  box.append(probe);
  const w = probe.getBoundingClientRect().width / 100;
  probe.remove();
  return Math.max(20, Math.floor(box.clientWidth / w));
}

function songView(path) {
  const song = songs.find((s) => s.path === path);
  if (!song) return missing();
  const allSteps = store.get('steps', {});
  let steps = allSteps[path] ?? 0;
  let size = store.get('size', 16);
  const body = el('article', { className: 'song' });
  const shown = el('button', { type: 'button', className: 'steps', title: 'Zpět na původní tóninu', onclick: () => shift(0) });

  const draw = () => {
    body.style.fontSize = size + 'px';
    shown.textContent = steps > 0 ? `+${steps}` : steps < 0 ? `−${-steps}` : '0';
    shown.setAttribute('aria-label', `Transpozice ${shown.textContent}, klepnutím zpět na původní`);
    body.replaceChildren(...render(song.text, { steps, notation: store.get('notation', 'puvodni'), cols: columns(body), image: imageUrl(song) }));
    if (steps && body.querySelector('.tab, .img')) body.prepend(el('p', { className: 'info' }, 'Transponují se jen akordy, tabulatury a obrázky zůstávají v původní tónině.'));
  };
  const shift = (n) => {
    steps = n % 12;
    if (steps) allSteps[path] = steps;
    else delete allSteps[path];
    store.set('steps', allSteps);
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
      hasChords(song.text) && el('span', { className: 'group', role: 'group', 'aria-label': 'Transpozice' }, el('span', { className: 'wide label' }, 'Transpozice'), btn('−', 'O půltón níž', () => shift(steps - 1)), shown, btn('+', 'O půltón výš', () => shift(steps + 1))),
      el('span', { className: 'group' }, btn('A−', 'Menší písmo', () => zoom(-1)), btn('A+', 'Větší písmo', () => zoom(1))),
      el('span', { className: 'group' }, play), speedBox),
    el('header', { className: 'title' }, el('h1', {}, song.title), song.artist && el('p', {}, song.artist)),
    body,
    el('footer', {}, el('a', { href: link('uprav', path) }, 'Upravit píseň'))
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

/* ---------- Přidání a úprava ---------- */
const safeName = (s) => s.normalize('NFC').replace(/"/g, '').replace(/[\\/:*?<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\.+$/, '');

function editor(path) {
  const song = path && songs.find((s) => s.path === path);
  if (path && !song) return missing();
  const images = { ...song?.images };
  const fresh = {}; // obrázky přidané teď
  const NEW = '\u0000';

  const dirs = [...new Set(['Akordy/Moje písně', 'Akordy/Vánoční', 'Taby', ...songs.map((s) => s.dir)])];
  const dir = el('select', { onchange: () => {
    if (dir.value !== NEW) return;
    const name = prompt('Název nové složky, například „Akordy/Trampské“:', 'Akordy/');
    const clean = name?.split('/').map(safeName).filter(Boolean).join('/');
    if (clean) dir.prepend(el('option', { value: clean }, clean.replaceAll('/', ' › ')));
    dir.value = clean || dirs[0];
  } }, ...dirs.map((d) => el('option', { value: d }, d.replaceAll('/', ' › '))), el('option', { value: NEW }, 'Nová složka…'));
  dir.value = song?.dir ?? (store.get('section') === 'Taby' ? 'Taby' : dirs[0]);

  const title = el('input', { value: song?.title ?? '', autocomplete: 'off' });
  const artist = el('input', { value: song?.artist ?? '', autocomplete: 'off' });
  const text = el('textarea', { value: song?.text ?? '', rows: 16, spellcheck: false, wrap: 'off' });
  const file = el('input', { type: 'file', accept: '.txt,image/*', multiple: true, onchange: () => { take([...file.files]); file.value = ''; } });
  const preview = el('article', { className: 'song preview' });
  const save = btn('Uložit do zpěvníku', 'Uložit do zpěvníku', submit, { className: 'button' });

  const draw = () =>
    preview.replaceChildren(...render(clean(text.value), { cols: columns(preview), image: (n) => images[n] ?? imageUrl({ dir: song?.dir ?? '' })(n) }));

  async function take(files) {
    for (const f of files) {
      if (f.type.startsWith('image/')) {
        const url = await new Promise((ok, fail) => {
          const r = new FileReader();
          r.onload = () => ok(r.result);
          r.onerror = () => fail(r.error);
          r.readAsDataURL(f);
        });
        const ext = { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/png': 'png' }[f.type];
        if (!ext) {
          toast('Tenhle formát obrázku nejde. Použij PNG nebo JPG.');
          continue;
        }
        const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 17);
        const name = `obrazek-${stamp}-${Object.keys(fresh).length + 1}.${ext}`;
        images[name] = fresh[name] = url;
        text.setRangeText(`${text.value && !text.value.slice(0, text.selectionStart).endsWith('\n') && text.selectionStart ? '\n' : ''}![](${name})\n`, text.selectionStart, text.selectionEnd, 'end');
      } else {
        const buf = await f.arrayBuffer();
        let t;
        try {
          t = new TextDecoder('utf-8', { fatal: true }).decode(buf);
        } catch {
          t = new TextDecoder('windows-1250').decode(buf);
        }
        text.value = clean(t);
        const d = describe({ path: 'x/' + f.name.replace(/\.txt$/i, '') });
        title.value ||= d.title;
        artist.value ||= d.artist;
      }
    }
    draw();
  }
  text.oninput = draw;
  text.onpaste = (e) => {
    const pics = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'));
    if (pics.length && !e.clipboardData.getData('text/plain')) {
      e.preventDefault();
      take(pics);
    }
  };
  text.ondragover = (e) => e.preventDefault();
  text.ondrop = (e) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    take([...e.dataTransfer.files]);
  };

  async function submit() {
    const t = safeName(title.value);
    const a = safeName(artist.value);
    if (!t || !text.value.trim()) return toast(t ? 'Chybí text písně.' : 'Chybí název písně.');
    if (!store.get('token')) {
      toast('Nejdřív je potřeba jednou vložit klíč v Nastavení. Rozepsaný text zůstane uložený.');
      sessionStorage.setItem('draft', JSON.stringify({ path, title: title.value, artist: artist.value, dir: dir.value, text: text.value, fresh }));
      location.hash = '#/nastaveni';
      return;
    }
    const target = `${dir.value}/${a ? a + ' - ' : ''}${t}`;
    const content = clean(text.value);
    const names = content.split('\n').map((l) => IMAGE.exec(l)?.[1]).filter(Boolean);
    save.disabled = true;
    save.textContent = 'Ukládám…';
    try {
      if (target !== path && (songs.some((s) => s.path === target) || (await exists(target + '.txt')))) throw new Error('Píseň s tímhle názvem už v té složce je.');
      const moved = song && dir.value !== song.dir;
      for (const n of names) {
        let data = fresh[n];
        if (!data && moved) {
          const blob = await (await fetch(imageUrl(song)(n))).blob();
          data = await new Promise((ok, fail) => {
            const r = new FileReader();
            r.onload = () => ok(r.result);
            r.onerror = () => fail(r.error);
            r.readAsDataURL(blob);
          });
        }
        if (data) {
          images[n] = data;
          await putFile(`${dir.value}/${n}`, data.split(',')[1], `Obrázek: ${t}`, true);
        }
      }
      await putFile(target + '.txt', content, `${song ? 'Úprava' : 'Nová píseň'}: ${t}`);
      addPending(target, { text: content, images: Object.fromEntries(names.filter((n) => images[n]).map((n) => [n, images[n]])) });
      if (song && target !== path) {
        await deleteFile(path + '.txt', `Přejmenování: ${t}`);
        addPending(path, { deleted: true });
      }
      refresh();
      toast('Uloženo. Na ostatních zařízeních bude asi za minutu.');
      location.replace(link('p', target));
    } catch (e) {
      toast(e.message);
      save.disabled = false;
      save.textContent = 'Uložit do zpěvníku';
    }
  }

  const remove = song && btn('Smazat píseň', 'Smazat píseň', async () => {
    if (!store.get('token')) return toast('Nejdřív vlož klíč v Nastavení.');
    if (!confirm(`Opravdu smazat „${song.title}“?`)) return;
    remove.disabled = true;
    try {
      await deleteFile(path + '.txt', `Smazáno: ${song.title}`);
      addPending(path, { deleted: true });
      refresh();
      toast('Smazáno.');
      location.replace('#/');
    } catch (e) {
      toast(e.message);
      remove.disabled = false;
    }
  }, { className: 'quiet' });

  const draft = JSON.parse(sessionStorage.getItem('draft') ?? 'null');
  if (draft && draft.path === path) {
    sessionStorage.removeItem('draft');
    title.value = draft.title;
    artist.value = draft.artist;
    if (![...dir.options].some((o) => o.value === draft.dir)) dir.prepend(el('option', { value: draft.dir }, draft.dir.replaceAll('/', ' › ')));
    dir.value = draft.dir;
    text.value = draft.text;
    Object.assign(fresh, draft.fresh);
    Object.assign(images, draft.fresh);
  }

  app.replaceChildren(
    el('div', { className: 'bar' }, el('a', { href: song ? link('p', path) : '#/' }, '← Zpět')),
    el('header', { className: 'title' }, el('h1', {}, song ? 'Upravit píseň' : 'Přidat píseň')),
    el('div', { className: 'form' },
      el('label', {}, 'Název', title), el('label', {}, 'Interpret (nemusí být)', artist), el('label', {}, 'Složka', dir),
      el('label', { className: 'full' }, 'Text s akordy nebo tabulatura (vlož z webu, jde i obrázek)', text),
      el('label', { className: 'full' }, 'Nebo vyber soubor TXT či obrázek', file)),
    el('div', { className: 'actions' }, save, remove),
    el('h2', {}, 'Náhled'), preview
  );
  draw();
  document.title = song ? 'Upravit píseň' : 'Přidat píseň';
  scrollTo(0, 0);
  leave = () => {};
}

/* ---------- Nastavení ---------- */
function settings() {
  const choice = (label, key, def, options, after = () => {}) => {
    const s = el('select', { onchange: () => { store.set(key, s.value); after(); } }, ...options.map(([v, t]) => el('option', { value: v }, t)));
    s.value = store.get(key, def);
    return el('label', {}, label, s);
  };
  const token = el('input', { type: 'password', autocomplete: 'off', placeholder: store.get('token') ? 'Klíč je uložený' : 'github_pat_…' });
  const draft = sessionStorage.getItem('draft');
  app.replaceChildren(
    el('div', { className: 'bar' }, el('a', { href: '#/' }, '← Obsah')),
    el('header', { className: 'title' }, el('h1', {}, 'Nastavení')),
    el('div', { className: 'form' },
      choice('Značení tónu H', 'notation', 'puvodni', [['puvodni', 'Jak je v písni'], ['h', 'České (H, B)'], ['b', 'Anglické (B, Bb)']]),
      choice('Papír', 'theme', 'auto', [['auto', 'Podle zařízení'], ['den', 'Světlý'], ['noc', 'Tmavý']], theme)),
    el('h2', {}, 'Klíč pro přidávání písní'),
    el('p', {}, 'Na čtení klíč potřeba není. Na přidávání ho na každém zařízení vložíš jednou, zůstane jen v něm.'),
    el('ol', {},
      el('li', {}, el('a', { href: TOKEN_URL, target: '_blank', rel: 'noopener noreferrer' }, 'Otevři vytvoření klíče na GitHubu'), '.'),
      el('li', {}, `U „Repository access“ zvol „Only select repositories“ a vyber ${REPO}.`),
      el('li', {}, 'U „Permissions“ má být Contents: Read and write.'),
      el('li', {}, 'Dej „Generate token“, klíč zkopíruj a vlož sem.')),
    el('div', { className: 'form' }, el('label', { className: 'full' }, 'Klíč', token)),
    el('div', { className: 'actions' },
      btn('Uložit klíč', 'Uložit klíč', () => {
        if (!token.value.trim()) return toast('Vlož klíč do políčka.');
        store.set('token', token.value.trim());
        toast('Klíč je uložený.');
        if (draft) {
          const p = JSON.parse(draft).path;
          location.hash = p ? link('uprav', p) : '#/nova';
        } else settings();
      }, { className: 'button' }),
      store.get('token') && btn('Odebrat klíč', 'Odebrat klíč', () => { store.set('token', null); settings(); }, { className: 'quiet' }))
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
  else if (view === 'nova') editor();
  else if (view === 'uprav') editor(path);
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
