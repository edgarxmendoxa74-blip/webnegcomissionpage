// Read-only offline support: successful Supabase GETs are saved in IndexedDB and
// served back when the network is unavailable. Writes are blocked while offline.

const DB_NAME = 'webnegosyo-offline';
const STORE = 'responses';

export const OFFLINE_WRITE_MESSAGE = "You're offline. Connect to the internet to save changes.";

interface CachedResponse {
    body: string;
    status: number;
    headers: [string, string][];
    savedAt: number;
}

export const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

let dbPromise: Promise<IDBDatabase> | null = null;

const openDb = () => {
    if (!dbPromise) {
        dbPromise = new Promise((resolve, reject) => {
            const req = indexedDB.open(DB_NAME, 1);
            req.onupgradeneeded = () => req.result.createObjectStore(STORE);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        dbPromise.catch(() => { dbPromise = null; });
    }
    return dbPromise;
};

const withStore = async <T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) => {
    const db = await openDb();
    return new Promise<T>((resolve, reject) => {
        const req = run(db.transaction(STORE, mode).objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
};

export const clearOfflineCache = () => withStore('readwrite', (s) => s.clear()).catch(() => undefined);

const isSupabaseData = (url: URL) =>
    url.pathname.includes('/rest/v1/') || url.pathname.includes('/storage/v1/') || url.pathname.includes('/functions/v1/');

const isCacheable = (url: URL, method: string) =>
    (method === 'GET' || method === 'HEAD') &&
    (url.pathname.includes('/rest/v1/') || url.pathname.endsWith('/auth/v1/user'));

const offlineWriteResponse = () =>
    new Response(JSON.stringify({ message: OFFLINE_WRITE_MESSAGE, code: 'OFFLINE', details: null, hint: null }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
    });

export const offlineFetch: typeof fetch = async (input, init) => {
    const request = input instanceof Request ? input : null;
    const method = (init?.method || request?.method || 'GET').toUpperCase();
    const url = new URL(request ? request.url : input.toString());

    if (!isCacheable(url, method)) {
        if (method !== 'GET' && method !== 'HEAD' && isOffline() && isSupabaseData(url)) {
            return offlineWriteResponse();
        }
        return fetch(input, init);
    }

    const headers = new Headers(init?.headers ?? request?.headers);
    const key = [method, url.href, headers.get('Accept') ?? '', headers.get('Prefer') ?? '', headers.get('Range') ?? ''].join('|');

    try {
        const res = await fetch(input, init);
        if (res.ok) {
            const body = method === 'HEAD' ? '' : await res.clone().text();
            const entry: CachedResponse = { body, status: res.status, headers: [...res.headers.entries()], savedAt: Date.now() };
            withStore('readwrite', (s) => s.put(entry, key)).catch(() => undefined);
        }
        return res;
    } catch (err) {
        const cached = await withStore<CachedResponse | undefined>('readonly', (s) => s.get(key)).catch(() => undefined);
        if (!cached) throw err;
        const emptyBody = method === 'HEAD' || cached.status === 204;
        return new Response(emptyBody ? null : cached.body, { status: cached.status, headers: cached.headers });
    }
};
