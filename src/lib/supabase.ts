import { createClient, type User } from '@supabase/supabase-js';
import { isOffline, offlineFetch } from './offlineCache';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
    console.error('Supabase credentials missing. Please check your .env file.');
}

// Use sessionStorage so each browser tab keeps its own session independently.
// This prevents one tab's login from overwriting another tab's session —
// each account stays logged in until the user themselves clicks Logout.
// The last session is mirrored to localStorage and only read back while offline,
// so a closed app can still be reopened without internet.
const LAST_SESSION_PREFIX = 'wn-last-session:';
const isAuthTokenKey = (key: string) => /^sb-.+-auth-token$/.test(key);

// Offline, report the session as unexpired so supabase-js doesn't stall retrying a token refresh.
// The real expiry is still in storage and is used again once the device is back online.
const keepSessionOffline = (raw: string) => {
    try {
        const session = JSON.parse(raw);
        if (session?.expires_at) {
            return JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) + 3600 });
        }
    } catch { /* not a session payload */ }
    return raw;
};

const authStorage = {
    getItem: (key: string) => {
        const offline = isOffline();
        const raw = window.sessionStorage.getItem(key) ??
            (offline ? window.localStorage.getItem(LAST_SESSION_PREFIX + key) : null);
        return raw && offline && isAuthTokenKey(key) ? keepSessionOffline(raw) : raw;
    },
    setItem: (key: string, value: string) => {
        window.sessionStorage.setItem(key, value);
        try { window.localStorage.setItem(LAST_SESSION_PREFIX + key, value); } catch { /* storage full */ }
    },
    removeItem: (key: string) => {
        window.sessionStorage.removeItem(key);
        window.localStorage.removeItem(LAST_SESSION_PREFIX + key);
    },
};

// Signed-in user from storage, used when the access token can't be refreshed offline.
export const getStoredUser = (): User | null => {
    const keys = [
        ...Object.keys(window.sessionStorage).filter(isAuthTokenKey),
        ...Object.keys(window.localStorage)
            .filter((k) => k.startsWith(LAST_SESSION_PREFIX) && isAuthTokenKey(k.slice(LAST_SESSION_PREFIX.length)))
            .map((k) => k.slice(LAST_SESSION_PREFIX.length)),
    ];
    for (const key of keys) {
        try {
            const raw = authStorage.getItem(key);
            const user = raw ? JSON.parse(raw)?.user : null;
            if (user?.id) return user as User;
        } catch { /* ignore malformed entries */ }
    }
    return null;
};

export const clearStoredSession = () => {
    for (const key of Object.keys(window.sessionStorage).filter(isAuthTokenKey)) authStorage.removeItem(key);
    for (const key of Object.keys(window.localStorage).filter((k) => k.startsWith(LAST_SESSION_PREFIX))) {
        window.localStorage.removeItem(key);
    }
};

export const supabase = createClient(supabaseUrl || '', supabaseAnonKey || '', {
    global: { fetch: offlineFetch },
    auth: {
        storage: authStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
    },
});
