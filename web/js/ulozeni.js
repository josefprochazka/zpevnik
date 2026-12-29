// Ukládání: nastavení v prohlížeči, písně jako commity do repa na GitHubu.
export const REPO = 'josefprochazka/zpevnik';
const API = `https://api.github.com/repos/${REPO}/contents/pisne/`;

export const store = {
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem('zpevnik.' + k)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      if (v == null) localStorage.removeItem('zpevnik.' + k);
      else localStorage.setItem('zpevnik.' + k, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  },
};

export const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/');

async function call(method, file, body) {
  let res;
  try {
    res = await fetch(API + encodePath(file) + (method === 'GET' ? `?t=${Date.now()}` : ''), {
      method,
      headers: { Authorization: `Bearer ${store.get('token')}`, Accept: 'application/vnd.github+json' },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('Nejde se spojit s GitHubem. Jsi online?');
  }
  if (res.status === 404 && method === 'GET') return null;
  if (res.status === 401) throw new Error('Klíč neplatí nebo vypršel. Vlož nový v Nastavení.');
  if (res.status === 403 || res.status === 404) throw new Error(`Klíč nemá právo zapisovat do repa ${REPO} (Contents: Read and write).`);
  if (res.status === 409) throw new Error('GitHub právě ukládá jinou změnu. Zkus to znovu.');
  if (!res.ok) throw new Error(`GitHub vrátil chybu ${res.status}.`);
  return res.json();
}

function base64(text) {
  let s = '';
  for (const b of new TextEncoder().encode(text)) s += String.fromCharCode(b);
  return btoa(s);
}

export const exists = async (file) => (await call('GET', file)) !== null;

export async function putFile(file, content, message, isBase64 = false) {
  const old = await call('GET', file);
  await call('PUT', file, { message, content: isBase64 ? content : base64(content), sha: old?.sha });
}

export async function deleteFile(file, message) {
  const old = await call('GET', file);
  if (old) await call('DELETE', file, { message, sha: old.sha });
}

/** Změny uložené na GitHub, které ještě nejsou nasazené (nasazení trvá asi minutu). */
export function mergePending(data) {
  const pending = store.get('pending', {});
  const songs = new Map(data.songs.map((s) => [s.path, s]));
  for (const [path, p] of Object.entries(pending)) {
    const live = songs.get(path);
    if ((p.deleted ? !live : live?.text === p.text) || data.built > p.at + 10 * 60e3) {
      delete pending[path];
      continue;
    }
    if (p.deleted) songs.delete(path);
    else songs.set(path, { path, text: p.text, images: p.images });
  }
  store.set('pending', pending);
  return [...songs.values()];
}

export function addPending(path, change) {
  const pending = store.get('pending', {});
  pending[path] = { ...change, at: Date.now() };
  if (!store.set('pending', pending)) {
    delete pending[path].images;
    store.set('pending', pending);
  }
}
