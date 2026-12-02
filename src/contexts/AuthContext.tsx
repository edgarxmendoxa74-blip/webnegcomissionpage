import React, { createContext, useContext, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase, getStoredUser, clearStoredSession } from '../lib/supabase';
import { clearOfflineCache, isOffline } from '../lib/offlineCache';

interface AuthContextType {
    user: User | null;
    profile: any | null;
    loading: boolean;
    isOwner: boolean;
    signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [profile, setProfile] = useState<any | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        // Check active sessions and sets relevant state
        supabase.auth.getSession().then(({ data: { session } }) => {
            // Offline, an expired token can't be refreshed; keep the stored user for read-only use.
            const currentUser = session?.user ?? (isOffline() ? getStoredUser() : null);
            setUser(currentUser);
            if (currentUser) fetchProfile(currentUser.id);
            else setLoading(false);
        }).catch((err) => {
            console.error('getSession failed:', err);
            setLoading(false);
        });

        // Listen for changes on auth state (sign in, sign out, etc.)
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            if (!session && event !== 'SIGNED_OUT' && isOffline()) return;
            setUser(session?.user ?? null);
            if (session?.user) fetchProfile(session.user.id);
            else {
                setProfile(null);
                setLoading(false);
            }
        });

        return () => subscription.unsubscribe();
    }, []);

    const fetchProfile = async (userId: string) => {
        try {
            const { data, error } = await supabase
                .from('workers')
                .select('*')
                .eq('user_id', userId)
                .maybeSingle();

            if (error && isOffline()) {
                // No saved copy of this profile yet; they need to log in online first.
                setUser(null);
                setProfile(null);
            } else if (error) {
                console.error('Error fetching profile:', error);
                setProfile({ is_owner: true });
            } else if (!data) {
                // No workers row linked to this auth user yet.
                // Fallback for owner if not found in workers (e.g., initial setup)
                setProfile({ is_owner: true });
            } else {
                setProfile(data);
            }
        } finally {
            setLoading(false);
        }
    };

    const signOut = async () => {
        const offline = isOffline();
        await supabase.auth.signOut().catch(() => undefined);
        await clearOfflineCache();
        if (offline) {
            clearStoredSession();
            setUser(null);
            setProfile(null);
        }
    };

    const value = {
        user,
        profile,
        loading,
        isOwner: profile?.is_owner ?? false,
        signOut,
    };

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};
