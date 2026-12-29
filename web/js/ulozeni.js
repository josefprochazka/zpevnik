// Nastavení uložené v prohlížeči daného zařízení.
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
