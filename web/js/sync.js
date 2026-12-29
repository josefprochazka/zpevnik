// Tóniny a capa: uložené v zařízení a s klíčem i na GitHubu (větev „nastaveni“, historie = záloha).
// U každé písně vyhrává novější změna podle času.
import { store } from './ulozeni.js';

const REPO = 'josefprochazka/zpevnik';
const BRANCH = 'nastaveni';
const URL_ = `https://api.github.com/repos/${REPO}/contents/nastaveni.json`;

export const status = { ok: null, text: '' };
const changed = () => dispatchEvent(new Event('zpevnik-sync'));

// Převod nastavení z první verze appky
const old = { steps: store.get('steps'), capo: store.get('capo') };
if (old.steps || old.capo) {
  const all = store.get('ladeni', {});
  for (const p of Object.keys({ ...old.steps, ...old.capo })) all[p] ??= { steps: old.steps?.[p] ?? 0, capo: old.capo?.[p] ?? null, at: 1 };
  if (store.set('ladeni', all)) {
    store.set('steps', null);
    store.set('capo', null);
  }
}

export const getTuning = (path) => store.get('ladeni', {})[path] ?? { steps: 0, capo: null };

let timer;
export function setTuning(path, steps, capo) {
  const all = store.get('ladeni', {});
  all[path] = { steps, capo, at: Math.max(Date.now(), (all[path]?.at ?? 0) + 1) };
  store.set('ladeni', all);
  clearTimeout(timer);
  timer = setTimeout(sync, 1500);
}

function merge(local, remote) {
  const out = { ...remote };
  for (const [p, v] of Object.entries(local)) if (!out[p] || v.at > out[p].at) out[p] = v;
  return out;
}
const text = (all) => JSON.stringify(Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1) + '\n';
const encode = (s) => btoa(Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join(''));
const decode = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

async function call(method, body) {
  let res;
  try {
    res = await fetch(method === 'GET' ? `${URL_}?ref=${BRANCH}` : URL_, {
      method,
      cache: 'no-store',
      keepalive: method === 'PUT' && JSON.stringify(body).length < 60000,
      headers: { Authorization: `Bearer ${store.get('token')}`, Accept: 'application/vnd.github+json' },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('Offline. Změny se odešlou, až bude připojení.');
  }
  if (res.status === 401) throw new Error('Klíč neplatí nebo vypršel, vlož nový.');
  if (res.status === 409 || res.status === 422) return null; // mezitím zapsalo jiné zařízení
  if (res.status === 403 || res.status === 404) throw new Error(`Klíč nemá právo zapisovat do repa ${REPO} (Contents: Read and write).`);
  if (!res.ok) throw new Error(`GitHub vrátil chybu ${res.status}.`);
  return res.json();
}

let running = null;
let again = false;
/** force = zapsat, i když se nic nezměnilo (ověření klíče) */
export function sync(force = false) {
  if (!store.get('token')) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  clearTimeout(timer);
  running = run(force === true).finally(() => {
    running = null;
    if (again) {
      again = false;
      sync();
    }
  });
  return running;
}

async function run(force) {
  try {
    let done = false;
    for (let i = 0; i < 4 && !done; i++) {
      const file = await call('GET');
      if (!file) continue;
      const remote = JSON.parse(decode(file.content));
      const all = merge(store.get('ladeni', {}), remote);
      if (force || text(all) !== text(remote)) {
        if (!(await call('PUT', { message: 'Tóniny a capa', branch: BRANCH, sha: file.sha, content: encode(text(all)) }))) {
          await new Promise((ok) => setTimeout(ok, 300 * (i + 1)));
          continue;
        }
      }
      store.set('ladeni', merge(store.get('ladeni', {}), all));
      done = true;
    }
    if (!done) throw new Error('Synchronizace se nepovedla, zkusí se znovu.');
    status.ok = true;
    status.text = `Synchronizováno v ${new Date().toLocaleTimeString('cs', { hour: 'numeric', minute: '2-digit' })}.`;
  } catch (e) {
    status.ok = false;
    status.text = e.message;
  }
  changed();
}

addEventListener('online', () => sync());
document.addEventListener('visibilitychange', () => sync()); // při návratu stáhne, při odchodu odešle
