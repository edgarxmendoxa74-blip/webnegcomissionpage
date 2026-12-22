import React from 'react';
import { createPortal } from 'react-dom';
import {
    Users,
    Target,
    Banknote,
    TrendingUp,
    Eye,
    ClipboardList,
    Wallet,
    Menu,
    LogOut,
    UserCheck,
    Video,
    Bell,
    X,
    UserPlus,
    Briefcase,
    Award,
    FileSpreadsheet,
    CalendarClock,
    ChevronLeft,
    Shield,
    CreditCard,
    ExternalLink,
    ChevronDown,
    Mail,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';
import { LogoMark } from './Logo';
import { GroupChat } from './GroupChat';
import { ADMIN_AVATAR_URL } from '../assets/admin-avatar';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

interface NavItemProps {
    icon: React.ElementType;
    label: string;
    isActive?: boolean;
    onClick: () => void;
}

const NavItem = ({ icon: Icon, label, isActive, onClick }: NavItemProps) => (
    <button
        onClick={onClick}
        className={cn(
            "flex items-center gap-3 px-5 py-3.5 rounded-xl transition-all duration-500 w-full group relative overflow-hidden",
            isActive
                ? "bg-black text-white shadow-xl shadow-black/10 scale-[1.02]"
                : "text-zinc-500 hover:bg-zinc-50 hover:text-black"
        )}
    >
        <Icon className={cn("w-5 h-5 transition-all duration-500", isActive ? "text-white" : "group-hover:scale-110 group-hover:text-black")} />
        <span className="font-semibold tracking-tight">{label}</span>
        {isActive && (
            <motion.div
                layoutId="active-pill"
                className="absolute right-3 w-1.5 h-1.5 rounded-full bg-white/40"
            />
        )}
    </button>
);

interface LayoutProps {
    children: React.ReactNode;
    activeTab: string;
    setActiveTab: (tab: string) => void;
}

interface AppNotification {
    id: string;
    name: string;
    time: Date;
    read: boolean;
}

const navItems = [
    { icon: Target, label: 'Master List', short: 'Leads' },
    { icon: Users, label: 'Manage Team', short: 'Team' },
    { icon: UserCheck, label: 'Applicants', short: 'Hiring' },
    { icon: Video, label: 'Training Videos', short: 'Videos' },
    { icon: Banknote, label: 'Receipts', short: 'Receipts' },
    { icon: ClipboardList, label: 'Daily Audit', short: 'Audit' },
    { icon: Eye, label: 'Monitoring', short: 'Monitoring' },
    { icon: Wallet, label: 'Expenses', short: 'Expenses' },
    { icon: TrendingUp, label: 'Sales', short: 'Sales' },
    { icon: Briefcase, label: 'Partners', short: 'Partners' },
    { icon: Award, label: 'Certificate', short: 'Cert' },
    { icon: FileSpreadsheet, label: 'Quotation', short: 'Quote' },
    { icon: CalendarClock, label: 'Monthly', short: 'Monthly' },
    { icon: Mail, label: 'Email Template', short: 'Email' },
    { icon: CreditCard, label: 'Pay Subscription', short: 'Pay' },
];

const primaryLabels = ['Master List', 'Receipts', 'Daily Audit'];
const primaryItems = navItems.filter((n) => primaryLabels.includes(n.label));
const navGroups = [
    { label: 'Sales', icon: TrendingUp, items: ['Sales', 'Master List', 'Receipts', 'Daily Audit', 'Monitoring', 'Expenses'] },
    { label: 'Team', icon: Users, items: ['Manage Team', 'Applicants', 'Training Videos'] },
    { label: 'Business', icon: Briefcase, items: ['Partners', 'Certificate', 'Quotation', 'Monthly', 'Email Template', 'Pay Subscription'] },
];
const navItemByLabel = Object.fromEntries(navItems.map((item) => [item.label, item]));

export const Layout: React.FC<LayoutProps> = ({ children, activeTab, setActiveTab }) => {
    const { profile, isOwner, signOut } = useAuth();
    const [moreOpen, setMoreOpen] = React.useState(false);
    const [expandedNavGroup, setExpandedNavGroup] = React.useState('Sales');
    const [showTerms, setShowTerms] = React.useState(false);
    const [userMenuOpen, setUserMenuOpen] = React.useState(false);
    const userMenuRef = React.useRef<HTMLDivElement>(null);

    React.useEffect(() => {
        if (!userMenuOpen) return;
        const handler = (e: MouseEvent) => {
            if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
                setUserMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [userMenuOpen]);
    const mainRef = React.useRef<HTMLElement>(null);

    React.useEffect(() => {
        const activeGroup = navGroups.find((group) => group.items.includes(activeTab));
        if (activeGroup) setExpandedNavGroup(activeGroup.label);
    }, [activeTab]);

    // ── Notification permission + SW message ───────────────────────────────
    const [notifPermission, setNotifPermission] = React.useState<string | null>(null);

    // Read notification permission without prompting until the owner taps Allow.
    React.useEffect(() => {
        if (!isOwner) return;
        if (Capacitor.isNativePlatform()) {
            void LocalNotifications.checkPermissions().then(({ display }) => setNotifPermission(display)).catch(() => setNotifPermission('denied'));
            return;
        }
        if (!('Notification' in window)) return;
        setNotifPermission(Notification.permission);
    }, [isOwner]);

    const requestNotificationPermission = async () => {
        try {
            if (Capacitor.isNativePlatform()) {
                const { display } = await LocalNotifications.requestPermissions();
                setNotifPermission(display);
            } else if ('Notification' in window) {
                setNotifPermission(await Notification.requestPermission());
            }
        } catch {
            setNotifPermission('denied');
        }
    };

    // Send a native Android notification in the APK, or use the web service worker.
    const fireNativeNotification = React.useCallback((name: string) => {
        if (Capacitor.isNativePlatform()) {
            void LocalNotifications.schedule({
                notifications: [{
                    id: Math.floor(Math.random() * 2_000_000_000),
                    title: 'New Applicant!',
                    body: `${name} just applied via the hiring portal.`,
                    smallIcon: 'ic_stat_webnegosyo',
                    schedule: { at: new Date(Date.now() + 500) },
                    sound: 'default',
                    extra: { tab: 'Applicants' },
                }],
            }).catch((error) => console.error('Could not show applicant notification:', error));
            return;
        }
        // The service worker notification is useful in the background; this
        // short chime also covers the case where the app is already open.
        try {
            const AudioContextConstructor = window.AudioContext || (window as any).webkitAudioContext;
            if (AudioContextConstructor) {
                const context = new AudioContextConstructor();
                const oscillator = context.createOscillator();
                const gain = context.createGain();
                oscillator.connect(gain);
                gain.connect(context.destination);
                oscillator.type = 'sine';
                oscillator.frequency.setValueAtTime(880, context.currentTime);
                oscillator.frequency.setValueAtTime(1046, context.currentTime + 0.13);
                gain.gain.setValueAtTime(0.0001, context.currentTime);
                gain.gain.linearRampToValueAtTime(0.22, context.currentTime + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.4);
                oscillator.start();
                oscillator.stop(context.currentTime + 0.42);
                window.setTimeout(() => void context.close(), 600);
            }
        } catch { /* Browser may block audio until the owner interacts. */ }
        if (!('serviceWorker' in navigator)) return;
        navigator.serviceWorker.ready.then(reg => {
            reg.active?.postMessage({ type: 'NEW_APPLICANT', name });
        });
    }, []);

    // Listen for SW → app messages (e.g. notificationclick navigate)
    React.useEffect(() => {
        if (!('serviceWorker' in navigator)) return;
        const handler = (event: MessageEvent) => {
            if (event.data?.type === 'NAVIGATE_TO' && event.data.tab) {
                setActiveTab(event.data.tab);
            }
        };
        navigator.serviceWorker.addEventListener('message', handler);
        return () => navigator.serviceWorker.removeEventListener('message', handler);
    }, [setActiveTab]);

    // ── Notification state ──────────────────────────────────────────────────
    const [notifications, setNotifications] = React.useState<AppNotification[]>([]);
    const [notifOpen, setNotifOpen] = React.useState(false);
    const notifRef = React.useRef<HTMLDivElement>(null);
    const unreadCount = notifications.filter(n => !n.read).length;

    // Subscribe to new applicants (owner only)
    React.useEffect(() => {
        if (!isOwner) return;

        let isMounted = true;
        void supabase
            .from('applicants')
            .select('id, full_name, created_at')
            .order('created_at', { ascending: false })
            .limit(20)
            .then(({ data, error }) => {
                if (error) {
                    console.error('Could not load applicant notifications:', error);
                    return;
                }
                if (!isMounted || !data) return;
                setNotifications((current) => {
                    const liveNotifications = current.filter((item) => !item.read);
                    const liveIds = new Set(liveNotifications.map((item) => item.id));
                    const recentApplicants = data
                        .filter((applicant) => !liveIds.has(applicant.id))
                        .map((applicant) => ({
                            id: applicant.id,
                            name: applicant.full_name || 'Someone',
                            time: applicant.created_at ? new Date(applicant.created_at) : new Date(),
                            read: true,
                        }));
                    return [...liveNotifications, ...recentApplicants].slice(0, 20);
                });
            });

        const channel = supabase
            .channel('layout-applicants-notif')
            .on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'applicants' },
                (payload) => {
                    const name = (payload.new as any)?.full_name || 'Someone';
                    setNotifications(prev => [
                        {
                            id: (payload.new as any)?.id || String(Date.now()),
                            name,
                            time: new Date(),
                            read: false,
                        },
                        ...prev,
                    ]);
                    fireNativeNotification(name);
                }
            )
            .subscribe();

        return () => {
            isMounted = false;
            supabase.removeChannel(channel);
        };
    }, [isOwner]);

    // Close notif panel when clicking outside
    React.useEffect(() => {
        if (!notifOpen) return;
        const handler = (e: MouseEvent) => {
            if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
                setNotifOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [notifOpen]);

    const openNotif = () => {
        setNotifOpen(o => !o);
    };

    const markAllRead = () => {
        setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    };

    const clearAll = () => {
        setNotifications([]);
        setNotifOpen(false);
    };

    const timeAgo = (date: Date) => {
        const diff = Math.floor((Date.now() - date.getTime()) / 1000);
        if (diff < 60) return 'just now';
        if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
        if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
        return date.toLocaleDateString();
    };

    // ── Other layout state ──────────────────────────────────────────────────
    React.useEffect(() => {
        mainRef.current?.scrollTo({ top: 0 });
        setMoreOpen(false);
    }, [activeTab]);

    React.useEffect(() => {
        if (!moreOpen) return;
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMoreOpen(false);
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [moreOpen]);

    const moreActive = navGroups.some((group) => group.items.includes(activeTab) && !primaryLabels.includes(activeTab));

    const profileBadge = profile && (
        <>
            <div className="w-10 h-10 rounded-xl bg-zinc-100 flex items-center justify-center font-black text-black overflow-hidden shrink-0">
                {profile.photo_url ? (
                    <img src={profile.photo_url} alt="" className="w-full h-full object-cover" />
                ) : isOwner ? (
                    <img src={ADMIN_AVATAR_URL} alt="Admin" className="w-full h-full object-cover p-1" />
                ) : (
                    profile.name?.charAt(0) || 'U'
                )}
            </div>
            <div className="flex-1 min-w-0">
                <p className="text-xs font-black truncate text-black uppercase tracking-tight">{isOwner ? 'Admin' : (profile.name || 'User')}</p>
                <p className="text-[9px] font-bold text-zinc-400 uppercase tracking-widest">{isOwner ? 'Admin' : 'Employee'}</p>
            </div>
        </>
    );

    return (
        <div className="flex h-dvh text-foreground overflow-hidden">
            {/* Desktop sidebar */}
            <aside className="hidden lg:flex h-dvh w-72 shrink-0 bg-white border-r border-zinc-100 p-8 flex-col shadow-sm overflow-y-auto">
                <div className="flex flex-col items-center mb-6 px-2 text-center">
                    <div className="mb-2 min-h-[2.5rem] flex flex-col items-center justify-center">
                        <LogoMark className="h-10 w-auto" />
                    </div>
                    <div>
                        <h2 className="font-extrabold text-sm tracking-tight text-ink">WebNegosyo</h2>
                    </div>
                </div>

                <nav className="space-y-2">
                    {navGroups.map((group) => {
                        const GroupIcon = group.icon;
                        const isExpanded = expandedNavGroup === group.label;
                        const groupActive = group.items.includes(activeTab);
                        return (
                            <div key={group.label}>
                                <button
                                    type="button"
                                    onClick={() => setExpandedNavGroup(isExpanded ? '' : group.label)}
                                    aria-expanded={isExpanded}
                                    className={cn(
                                        "flex items-center justify-between gap-3 px-5 py-3.5 rounded-xl border transition-all w-full",
                                        groupActive || isExpanded ? "text-white bg-black border-black shadow-lg shadow-black/10" : "text-zinc-600 bg-white border-zinc-200 hover:border-zinc-400 hover:bg-zinc-50 hover:text-black"
                                    )}
                                >
                                    <span className="flex items-center gap-3"><GroupIcon className="w-5 h-5" /><span className="font-bold tracking-tight">{group.label}</span></span>
                                    <ChevronDown className={cn("w-4 h-4 transition-transform", isExpanded && "rotate-180")} />
                                </button>
                                {isExpanded && <div className="ml-3 pl-2 border-l border-zinc-100 space-y-1">
                                    {group.items.map((label) => {
                                        const item = navItemByLabel[label];
                                        if (!item) return null;
                                        return <NavItem key={label} icon={item.icon} label={label} isActive={activeTab === label} onClick={() => setActiveTab(label)} />;
                                    })}
                                </div>}
                            </div>
                        );
                    })}
                    <button type="button" onClick={() => setActiveTab('Links')} aria-current={activeTab === 'Links' ? 'page' : undefined} className={cn("flex items-center justify-between gap-3 px-5 py-3.5 rounded-xl border transition-all w-full", activeTab === 'Links' ? "text-white bg-black border-black shadow-lg shadow-black/10" : "text-zinc-600 bg-white border-zinc-200 hover:border-zinc-400 hover:bg-zinc-50 hover:text-black")}>
                        <span className="flex items-center gap-3"><ExternalLink className="w-5 h-5" /><span className="font-bold tracking-tight">Links</span></span>
                    </button>
                </nav>

                <div className="mt-auto space-y-2 pt-8">
                    {profile && (
                        <div className="pt-4 border-t border-zinc-100 mt-4 flex items-center gap-3 px-2">
                            {profileBadge}
                        </div>
                    )}
                </div>
            </aside>

            {/* Main Content */}
            <main ref={mainRef} className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden">
                <header className="h-[calc(3.5rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] lg:h-16 lg:pt-0 px-4 sm:px-6 lg:px-12 flex items-center justify-between sticky top-0 bg-white/80 backdrop-blur-2xl z-30 border-b border-zinc-200/60">
                    <div className="flex items-center gap-3 min-w-0">
                        <LogoMark className="lg:hidden h-6 w-auto shrink-0" />
                        <span className="lg:hidden w-px h-5 bg-zinc-200 shrink-0" />
                        <h1 className="text-sm lg:text-xl font-black tracking-tighter text-black uppercase truncate">{activeTab}</h1>
                    </div>

                    {/* Right side of header */}
                    <div className="flex items-center gap-2 shrink-0">

                        {/* Notification bell — owner only */}
                        {isOwner && (
                            <div className="relative" ref={notifRef}>
                                <button
                                    onClick={openNotif}
                                    aria-label="Notifications"
                                    className={cn(
                                        "relative flex items-center justify-center w-9 h-9 rounded-xl border transition-colors active:scale-95",
                                        notifOpen
                                            ? "bg-black text-white border-black"
                                            : "bg-zinc-100 text-zinc-500 border-zinc-200 hover:border-zinc-400 hover:text-zinc-700"
                                    )}
                                >
                                    <Bell className="w-4 h-4" />
                                    {unreadCount > 0 && (
                                        <span className="absolute -top-1 -right-1 min-w-[1.1rem] h-[1.1rem] flex items-center justify-center rounded-full bg-emerald-500 text-white text-[9px] font-black px-0.5 ring-2 ring-white">
                                            {unreadCount > 9 ? '9+' : unreadCount}
                                        </span>
                                    )}
                                    {/* Muted indicator when permission denied */}
                                    {notifPermission === 'denied' && (
                                        <span className="absolute -bottom-1 -right-1 w-3 h-3 rounded-full bg-red-500 ring-2 ring-white flex items-center justify-center">
                                            <X className="w-1.5 h-1.5 text-white" />
                                        </span>
                                    )}
                                </button>

                                {/* Notification popup modal */}
                                {createPortal(<AnimatePresence>
                                    {notifOpen && (
                                        <motion.div
                                            className="fixed inset-0 z-[55] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 1 }}
                                            exit={{ opacity: 0 }}
                                            onClick={() => setNotifOpen(false)}
                                        >
                                            <motion.div
                                                role="dialog"
                                                aria-modal="true"
                                                aria-label="Notifications"
                                                onClick={(event) => event.stopPropagation()}
                                                className="flex h-[min(42rem,calc(100dvh-2rem))] min-h-0 w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl"
                                                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                                exit={{ opacity: 0, y: 12, scale: 0.97 }}
                                                transition={{ duration: 0.18, ease: 'easeOut' }}
                                            >
                                            <div className="flex items-center gap-3 px-4 py-3 shrink-0 border-b border-zinc-100 bg-white">
                                                <div className="flex items-center gap-2 flex-1 min-w-0">
                                                    <Bell className="w-4 h-4 text-zinc-700 shrink-0" />
                                                    <span className="text-sm font-black text-black uppercase tracking-tight">Notifications</span>
                                                    {unreadCount > 0 && (
                                                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[9px] font-black shrink-0">
                                                            {unreadCount} new
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-1 shrink-0">
                                                    {unreadCount > 0 && (
                                                        <button onClick={markAllRead}
                                                            className="text-[10px] font-bold text-zinc-400 hover:text-black px-2 py-1 rounded-lg hover:bg-zinc-50 transition-colors">
                                                            Mark all read
                                                        </button>
                                                    )}
                                                    {notifications.length > 0 && (
                                                        <button onClick={clearAll}
                                                            className="text-[10px] font-bold text-zinc-400 hover:text-red-500 px-2 py-1 rounded-lg hover:bg-zinc-50 transition-colors">
                                                            Clear
                                                        </button>
                                                    )}
                                                </div>
                                                <button
                                                    onClick={() => setNotifOpen(false)}
                                                    aria-label="Close notifications"
                                                    className="w-9 h-9 rounded-xl border border-zinc-200 flex items-center justify-center text-zinc-500 hover:text-black hover:bg-zinc-50 active:scale-95 transition-all shrink-0"
                                                >
                                                    <X className="w-4 h-4" />
                                                </button>
                                            </div>
                                            {/* Permission status banner */}
                                            {notifPermission !== 'granted' && (
                                                <div className={cn(
                                                    "flex items-center justify-between gap-2 px-4 py-3 text-xs border-b shrink-0",
                                                    notifPermission === 'denied' ? "bg-red-50 border-red-100" : "bg-amber-50 border-amber-100"
                                                )}>
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <span className={notifPermission === 'denied' ? "text-red-500" : "text-amber-500"}>
                                                            {notifPermission === 'denied' ? '🔕' : '🔔'}
                                                        </span>
                                                        <span className={cn("font-semibold leading-tight", notifPermission === 'denied' ? "text-red-700" : "text-amber-700")}>
                                                            {notifPermission === 'denied'
                                                                ? Capacitor.isNativePlatform()
                                                                    ? 'Notifications blocked. Enable them in Android app settings.'
                                                                    : 'Notifications blocked. Enable in browser settings.'
                                                                : 'Allow notifications to get alerts on your device.'}
                                                        </span>
                                                    </div>
                                                    {notifPermission !== 'denied' && (
                                                        <button
                                                            onClick={() => void requestNotificationPermission()}
                                                            className="shrink-0 px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-[10px] font-black transition-colors cursor-pointer"
                                                        >
                                                            Allow
                                                        </button>
                                                    )}
                                                </div>
                                            )}

                                            {/* Notification list */}
                                            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                                                {notifications.length === 0 ? (
                                                    <div className="flex flex-col items-center justify-center h-full gap-3 text-zinc-300 py-24">
                                                        <Bell className="w-12 h-12" />
                                                        <p className="text-sm font-bold text-zinc-400">No notifications yet</p>
                                                        <p className="text-xs text-zinc-300">New applicants will appear here</p>
                                                    </div>
                                                ) : (
                                                    <ul className="divide-y divide-zinc-100">
                                                        {notifications.map(notif => (
                                                            <li
                                                                key={notif.id}
                                                                onClick={() => {
                                                                    setNotifications(prev => prev.map(n => n.id === notif.id ? { ...n, read: true } : n));
                                                                    setActiveTab('Applicants');
                                                                    setNotifOpen(false);
                                                                }}
                                                                className={cn(
                                                                    "flex items-start gap-3 px-4 py-4 cursor-pointer transition-colors hover:bg-zinc-50 active:bg-zinc-100",
                                                                    !notif.read && "bg-emerald-50/60"
                                                                )}
                                                            >
                                                                <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center shrink-0 mt-0.5">
                                                                    <UserPlus className="w-5 h-5 text-emerald-600" />
                                                                </div>
                                                                <div className="flex-1 min-w-0">
                                                                    <p className="text-sm font-black leading-snug text-black whitespace-normal break-words">{notif.name}</p>
                                                                    <p className="text-xs text-zinc-500 font-medium mt-0.5">Applied via hiring portal</p>
                                                                    <p className="text-[10px] text-zinc-400 font-medium mt-0.5">{timeAgo(notif.time)}</p>
                                                                </div>
                                                                {!notif.read && (
                                                                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0 mt-1.5" />
                                                                )}
                                                            </li>
                                                        ))}
                                                    </ul>
                                                )}
                                            </div>

                                            {/* Footer */}
                                            {notifications.length > 0 && (
                                                <div className="border-t border-zinc-100 p-3 shrink-0">
                                                    <button
                                                        onClick={() => { markAllRead(); setActiveTab('Applicants'); setNotifOpen(false); }}
                                                        className="w-full py-3 text-sm font-bold text-zinc-600 hover:text-black hover:bg-zinc-50 rounded-xl transition-colors cursor-pointer"
                                                    >
                                                        View all applicants →
                                                    </button>
                                                </div>
                                            )}
                                            </motion.div>
                                        </motion.div>
                                    )}
                                </AnimatePresence>, document.body)}
                            </div>
                        )}

                        {/* Mobile nav menu button */}
                        <button
                            onClick={() => setMoreOpen(true)}
                            aria-haspopup="dialog"
                            aria-label="Navigation"
                            className={cn(
                                "lg:hidden flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors active:scale-95",
                                moreActive ? "bg-black text-white border-black" : "bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400"
                            )}
                        >
                            <Menu className="w-4 h-4" />
                            <span>Nav</span>
                        </button>

                        {/* Logout — desktop header */}
                        <button
                            onClick={signOut}
                            aria-label="Logout"
                            title="Logout"
                            className="hidden lg:flex items-center justify-center w-9 h-9 rounded-xl border border-zinc-200 bg-white text-red-400 hover:border-red-300 hover:text-red-600 hover:bg-red-50 transition-colors active:scale-95"
                        >
                            <LogOut className="w-4 h-4" />
                        </button>
                    </div>
                </header>

                <div className="p-4 sm:p-6 lg:p-8 pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-8">
                    {children}
                </div>
            </main>

            {/* Mobile menu — full-page slide-in */}
            <AnimatePresence>
                {moreOpen && (
                    <motion.div
                        role="dialog"
                        aria-label="Menu"
                        className="lg:hidden fixed inset-0 z-[60] bg-white flex flex-col"
                        initial={{ x: '100%' }}
                        animate={{ x: 0 }}
                        exit={{ x: '100%' }}
                        transition={{ type: 'spring', damping: 30, stiffness: 320 }}
                    >
                        {/* Page header */}
                        <div className="flex items-center gap-3 px-5 py-4 border-b border-zinc-100 pt-[calc(1rem+env(safe-area-inset-top))]">
                            <button
                                onClick={() => setMoreOpen(false)}
                                className="flex items-center justify-center w-9 h-9 rounded-xl border border-zinc-200 text-zinc-600 hover:text-black active:scale-95 transition-all"
                            >
                                <ChevronLeft className="w-5 h-5" />
                            </button>
                            <h2 className="text-sm font-black uppercase tracking-tight text-black">Menu</h2>
                        </div>

                        {/* Profile */}
                        {profile && (
                            <div className="flex items-center gap-3 px-5 py-4 border-b border-zinc-100">
                                {profileBadge}
                            </div>
                        )}

                        {/* Nav items */}
                        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-1.5">
                            {navGroups.map((group) => {
                                const GroupIcon = group.icon;
                                const isExpanded = expandedNavGroup === group.label;
                                const groupActive = group.items.includes(activeTab);
                                return (
                                    <div key={group.label}>
                                        <button type="button" onClick={() => setExpandedNavGroup(isExpanded ? '' : group.label)} aria-expanded={isExpanded} className={cn("flex items-center justify-between gap-3 w-full px-4 py-3.5 rounded-2xl text-left border transition-all", groupActive || isExpanded ? "bg-black border-black text-white shadow-lg shadow-black/10" : "bg-white border-zinc-200 text-zinc-700 hover:border-zinc-400 hover:bg-zinc-50")}>
                                            <span className="flex items-center gap-3"><GroupIcon className="w-5 h-5" /><span className="text-sm font-black uppercase tracking-tight">{group.label}</span></span>
                                            <ChevronDown className={cn("w-4 h-4 transition-transform", isExpanded && "rotate-180")} />
                                        </button>
                                        {isExpanded && <div className="pl-3 pt-1 space-y-1">
                                            {group.items.map((label) => {
                                                const item = navItemByLabel[label];
                                                if (!item) return null;
                                                const ItemIcon = item.icon;
                                                const active = activeTab === label;
                                                return <button key={label} onClick={() => { setActiveTab(label); setMoreOpen(false); }} aria-current={active ? 'page' : undefined} className={cn("flex items-center gap-3 w-full px-4 py-3 rounded-xl text-left", active ? "bg-black text-white" : "text-zinc-600 hover:bg-zinc-50")}><ItemIcon className="w-4 h-4" /><span className="text-xs font-bold">{label}</span></button>;
                                            })}
                                        </div>}
                                    </div>
                                );
                            })}
                            <button type="button" onClick={() => { setActiveTab('Links'); setMoreOpen(false); }} aria-current={activeTab === 'Links' ? 'page' : undefined} className={cn("flex items-center justify-between gap-3 w-full px-4 py-3.5 rounded-2xl border transition-all", activeTab === 'Links' ? "bg-black border-black text-white shadow-lg shadow-black/10" : "bg-white border-zinc-200 text-zinc-700 hover:border-zinc-400 hover:bg-zinc-50")}>
                                <span className="flex items-center gap-3"><ExternalLink className="w-5 h-5" /><span className="text-sm font-black uppercase tracking-tight">Links</span></span>
                            </button>
                        </div>

                        {/* Footer actions */}
                        <div className="px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3 border-t border-zinc-100 space-y-2">
                            <button
                                onClick={signOut}
                                className="flex items-center gap-4 w-full px-4 py-3.5 rounded-2xl bg-zinc-50 text-red-500 hover:bg-red-50 transition-all active:scale-[0.98]"
                            >
                                <LogOut className="w-5 h-5 shrink-0" />
                                <span className="text-sm font-black uppercase tracking-tight">Logout</span>
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Terms & Policies modal */}
            <AnimatePresence>
                {showTerms && (
                    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4">
                        <motion.div
                            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setShowTerms(false)}
                        />
                        <motion.div
                            className="relative w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[90dvh]"
                            initial={{ opacity: 0, y: 40 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 40 }}
                            transition={{ type: 'spring', damping: 30, stiffness: 320 }}
                        >
                            {/* Header */}
                            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100 shrink-0">
                                <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 rounded-xl bg-zinc-100 flex items-center justify-center">
                                        <Shield className="w-4 h-4 text-zinc-700" />
                                    </div>
                                    <h2 className="text-sm font-black uppercase tracking-tight text-black">Terms & Policies</h2>
                                </div>
                                <button
                                    onClick={() => setShowTerms(false)}
                                    className="w-8 h-8 rounded-xl border border-zinc-200 flex items-center justify-center text-zinc-500 hover:text-black active:scale-95 transition-all"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            {/* Content */}
                            <div className="overflow-y-auto px-6 py-5 space-y-5 text-sm text-zinc-700">
                                <section className="space-y-2">
                                    <h3 className="text-xs font-black uppercase tracking-widest text-black">1. Confidentiality</h3>
                                    <p className="text-xs leading-relaxed text-zinc-600">All client information, deal values, and business data accessed through this system are strictly confidential. Sharing or disclosing any data to unauthorized parties is grounds for immediate termination.</p>
                                </section>
                                <section className="space-y-2">
                                    <h3 className="text-xs font-black uppercase tracking-widest text-black">2. Data Accuracy</h3>
                                    <p className="text-xs leading-relaxed text-zinc-600">All employees are responsible for entering accurate and truthful information. Falsification of records, deal values, or payment statuses is a serious violation.</p>
                                </section>
                                <section className="space-y-2">
                                    <h3 className="text-xs font-black uppercase tracking-widest text-black">3. System Use</h3>
                                    <p className="text-xs leading-relaxed text-zinc-600">This system is for official WebNegosyo business use only. Unauthorized access attempts, data scraping, or misuse of system features is prohibited.</p>
                                </section>
                                <section className="space-y-2">
                                    <h3 className="text-xs font-black uppercase tracking-widest text-black">4. Commission & Payments</h3>
                                    <p className="text-xs leading-relaxed text-zinc-600">Commission is computed based on approved deal values and payment status. Disputes on commission must be raised within 7 days of the payment record.</p>
                                </section>
                                <section className="space-y-2">
                                    <h3 className="text-xs font-black uppercase tracking-widest text-black">5. Account Security</h3>
                                    <p className="text-xs leading-relaxed text-zinc-600">Keep your login credentials private. You are responsible for all actions performed under your account. Report any unauthorized access immediately.</p>
                                </section>
                                <section className="space-y-2">
                                    <h3 className="text-xs font-black uppercase tracking-widest text-black">6. Amendments</h3>
                                    <p className="text-xs leading-relaxed text-zinc-600">WebNegosyo reserves the right to update these terms at any time. Continued use of this system constitutes acceptance of the latest version.</p>
                                </section>
                                <p className="text-[10px] text-zinc-400 font-medium pt-2 border-t border-zinc-100">WebNegosyo · All rights reserved</p>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Mobile bottom tab bar */}
            <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-2xl border-t border-zinc-200 pb-safe" aria-label="Main">
                <div className="grid grid-cols-3 px-1 pt-1.5 pb-1.5">
                    {primaryItems.map(({ icon: Icon, short, label }) => {
                        const active = activeTab === label;
                        return (
                            <button
                                key={label}
                                onClick={() => setActiveTab(label)}
                                aria-current={active ? 'page' : undefined}
                                className={cn(
                                    "flex flex-col items-center gap-1 py-1.5 min-w-0 transition-colors active:scale-95",
                                    active ? "text-ink" : "text-zinc-400"
                                )}
                            >
                                <span className={cn("px-5 py-1 rounded-full transition-colors", active && "bg-ink text-white")}>
                                    <Icon className="w-5 h-5" />
                                </span>
                                <span className="text-[10px] font-extrabold tracking-tight truncate max-w-full px-0.5">{short}</span>
                            </button>
                        );
                    })}
                </div>
            </nav>

            {/* Group Chat — visible to everyone */}
            <GroupChat />
        </div>
    );
};
