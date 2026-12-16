// The link with Couch Party Island (vonrotter.github.io/couch). Opened from the island as
// ?profile=<id>&name=<name>&return=<url>&lang=en|no (launchGuest there), saves are kept per profile, your people
// wear the profile's colour, and a button leads back to the island. Opened any other way, nothing changes.
// Both games live on the same site, so the island's profile list (localStorage) can be read here.

export interface CouchSession {
  profile: string;
  name: string;
  back: string;
  lang: string;
}
export interface CouchProfile {
  id: string;
  name?: string;
  colorIndex?: number;
}

const SESSION_KEY = 'couch.session';
const PROFILES_KEY = 'couch-party.profiles';
const SHARED_KEY = 'couch.profile';

/** The island's player colours (core/palette.js there), by profile colour index. */
export const PLAYER_COLORS = [0xff5d73, 0xffc93c, 0x3ddc97, 0x4cc9f0, 0x9b5de5, 0xff8c42];

/** Only send players back to the island's own site (or a local dev server). */
function safeBack(url: string | null): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    const ok = (u.protocol === 'https:' || u.protocol === 'http:') &&
      (u.hostname === location.hostname || u.hostname === 'vonrotter.github.io' || u.hostname === 'localhost' || u.hostname === '127.0.0.1');
    return ok ? u.href : '';
  } catch {
    return '';
  }
}

function readJSON<T>(store: Storage, key: string): T | null {
  try {
    return JSON.parse(store.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

function readSession(): CouchSession | null {
  const q = new URLSearchParams(location.search);
  const profile = q.get('profile');
  if (profile) {
    const s = { profile, name: q.get('name') ?? '', back: safeBack(q.get('return')), lang: q.get('lang') === 'no' ? 'no' : 'en' };
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
    // tidy the address bar; the tab remembers the profile for reloads
    for (const k of ['profile', 'name', 'return', 'lang']) q.delete(k);
    const rest = q.toString();
    history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
    return s;
  }
  try {
    const s = readJSON<CouchSession>(sessionStorage, SESSION_KEY);
    if (s) return s;
    // opened on its own on the same site: the island's active profile, without a way back
    const shared = readJSON<{ id?: string; name?: string }>(localStorage, SHARED_KEY);
    return shared?.id ? { profile: shared.id, name: shared.name || '', back: '', lang: '' } : null;
  } catch {
    return null;
  }
}

export const couch = readSession();

/** The island profile playing, or null. */
export function couchProfile(): CouchProfile | null {
  if (!couch) return null;
  try {
    const list = readJSON<CouchProfile[]>(localStorage, PROFILES_KEY);
    return (Array.isArray(list) && list.find((p) => p.id === couch.profile)) || null;
  } catch {
    return null;
  }
}

/** A save key for the current profile ("p.<id>.<key>"), or the key itself when not opened from the island. */
export function profileKey(key: string): string {
  return couch ? `p.${couch.profile}.${key}` : key;
}

export function storeGet(key: string): string | null {
  try { return localStorage.getItem(profileKey(key)); } catch { return null; }
}
export function storeSet(key: string, value: string): void {
  try { localStorage.setItem(profileKey(key), value); } catch { /* full or blocked: the game still runs */ }
}
export function storeDel(key: string): void {
  try { localStorage.removeItem(profileKey(key)); } catch { /* ignore */ }
}
