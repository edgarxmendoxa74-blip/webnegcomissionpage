import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Send,
    Paperclip,
    Download,
    Trash2,
    FileText,
    Loader2,
    ChevronDown,
    ChevronLeft,
    AtSign,
    Edit2,
    Check,
    X as XIcon,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { uploadImage } from '../lib/cloudinary';
import { ADMIN_AVATAR_URL } from '../assets/admin-avatar';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Capacitor Local Notifications (Android native)
import { LocalNotifications } from '@capacitor/local-notifications';
import { Capacitor } from '@capacitor/core';

function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)); }

interface ChatMessage {
    id: string;
    sender_id: string;
    content: string | null;
    file_url: string | null;
    file_name: string | null;
    file_type: string | null;
    created_at: string;
    sender?: { id: string; name: string; photo_url?: string | null; is_owner?: boolean };
}

interface Member {
    id: string;
    name: string;
    photo_url?: string | null;
    is_owner?: boolean;
}

const MAX_FILE_MB = 10;
const MG = 'linear-gradient(135deg,#0099ff 0%,#a033ff 50%,#ff5c87 100%)';
const MG_MSG = 'linear-gradient(135deg,#0099ff 0%,#a033ff 100%)';

/* ── Messenger icon ── */
function MessengerIcon({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 100 100" className={className} fill="white" xmlns="http://www.w3.org/2000/svg">
            <path d="M50 5C25.1 5 5 23.6 5 46.5c0 12.3 5.5 23.4 14.4 31.1V92l13.3-7.3c3.5 1 7.3 1.5 11.3 1.5 24.9 0 45-18.6 45-41.5C89 23.7 74.9 5 50 5zm4.5 55.9L44 50.3 23.5 60.9l22.5-23.9 10.7 10.6L77 36.9 54.5 60.9z" />
        </svg>
    );
}

/* ── Helpers ── */
function fmtTime(iso: string) {
    const d = new Date(iso);
    const isToday = d.toDateString() === new Date().toDateString();
    if (isToday) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' +
        d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function Avatar({ name, photoUrl, isOwner, size = 8 }: { name: string; photoUrl?: string | null; isOwner?: boolean; size?: number }) {
    const s = `w-${size} h-${size}`;
    return (
        <div className={cn(s, "rounded-xl shrink-0 flex items-center justify-center font-black text-[10px] overflow-hidden border border-zinc-100",
            isOwner ? "bg-zinc-100" : "bg-zinc-200 text-zinc-700")}>
            {isOwner
                ? <img src={ADMIN_AVATAR_URL} alt="Admin" className="w-full h-full object-cover p-0.5" />
                : photoUrl
                    ? <img src={photoUrl} alt={name} className="w-full h-full object-cover" />
                    : name.charAt(0).toUpperCase()}
        </div>
    );
}

/* ── Render message text with @mention highlights ── */
function MessageText({ content }: { content: string }) {
    const parts = content.split(/(@\S+)/g);
    return (
        <p className="whitespace-pre-wrap break-words">
            {parts.map((part, i) =>
                part.startsWith('@')
                    ? <span key={i} className="font-black bg-white/30 rounded px-0.5">{part}</span>
                    : part
            )}
        </p>
    );
}

export const GroupChat: React.FC = () => {
    const { profile } = useAuth();
    const [open, setOpen] = useState(false);
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [members, setMembers] = useState<Member[]>([]);
    const [text, setText] = useState('');
    const [sending, setSending] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [unread, setUnread] = useState(0);
    const [atBottom, setAtBottom] = useState(true);

    // Mention state
    const [mentionQuery, setMentionQuery] = useState('');
    const [mentionPos, setMentionPos] = useState<number | null>(null); // caret position of '@'
    const [showMentions, setShowMentions] = useState(false);
    const [toast, setToast] = useState<{ id: string; text: string; sender: string } | null>(null);

    const bottomRef = useRef<HTMLDivElement>(null);
    const scrollRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    // ── Request notification permission once ──
    useEffect(() => {
        if (Capacitor.isNativePlatform()) {
            // Android — request native permission
            LocalNotifications.requestPermissions().catch(() => {});
        } else {
            // Browser
            if (!('Notification' in window)) return;
            if (Notification.permission === 'default') {
                Notification.requestPermission().catch(() => {});
            }
        }
    }, []);

    // ── Play notification sound via Web Audio API (web only) ──
    const playNotificationSound = useCallback(() => {
        try {
            const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
            const playTone = (freq: number, startTime: number, duration: number, gain: number) => {
                const osc = ctx.createOscillator();
                const gainNode = ctx.createGain();
                osc.connect(gainNode);
                gainNode.connect(ctx.destination);
                osc.frequency.setValueAtTime(freq, startTime);
                osc.type = 'sine';
                gainNode.gain.setValueAtTime(0, startTime);
                gainNode.gain.linearRampToValueAtTime(gain, startTime + 0.01);
                gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
                osc.start(startTime);
                osc.stop(startTime + duration);
            };
            const now = ctx.currentTime;
            playTone(880, now, 0.15, 0.3);
            playTone(1046, now + 0.12, 0.25, 0.25);
            setTimeout(() => ctx.close(), 600);
        } catch { /* audio blocked or not supported */ }
    }, []);

    // ── Fire notification — native on Android, Web API on browser ──
    const fireNotification = useCallback((msg: ChatMessage) => {
        const senderName = (msg as any).sender?.name || 'Someone';
        const body = msg.content
            ? (msg.content.length > 80 ? msg.content.slice(0, 80) + '…' : msg.content)
            : '📎 Sent a file';

        if (Capacitor.isNativePlatform()) {
            // Android native notification — no AudioContext needed, system sound plays automatically
            LocalNotifications.schedule({
                notifications: [{
                    id: Math.floor(Math.random() * 100000),
                    title: `${senderName} · Group Chat`,
                    body,
                    smallIcon: 'ic_stat_webnegosyo',
                    sound: 'default',
                }],
            }).catch(() => {});
        } else {
            // Browser — Web Audio + Web Notifications
            playNotificationSound();
            if (!('Notification' in window) || Notification.permission !== 'granted') return;
            try {
                new Notification(`${senderName} · Group Chat`, {
                    body,
                    icon: '/favicon.ico',
                    tag: 'group-chat',
                });
            } catch { /* blocked */ }
        }
    }, [playNotificationSound]);

    /* ── Fetch messages ── */
    const fetchMessages = useCallback(async () => {
        const { data, error } = await supabase
            .from('chat_messages')
            .select('*, sender:workers(id, name, photo_url, is_owner)')
            .order('created_at', { ascending: true })
            .limit(200);
        if (error) console.error('[Chat] fetchMessages error:', error.message);
        if (data) setMessages(data as ChatMessage[]);
    }, []);

    /* ── Fetch members for mention list ── */
    const fetchMembers = useCallback(async () => {
        const { data } = await supabase
            .from('workers')
            .select('id, name, photo_url, is_owner')
            .eq('active', true)
            .order('name');
        if (data) setMembers(data as Member[]);
    }, []);

    useEffect(() => { fetchMessages(); fetchMembers(); }, [fetchMessages, fetchMembers]);

    // Refs to avoid stale closures in realtime handler
    const openRef = React.useRef(open);
    const atBottomRef = React.useRef(atBottom);
    useEffect(() => { openRef.current = open; }, [open]);
    useEffect(() => { atBottomRef.current = atBottom; }, [atBottom]);

    /* ── Realtime ── */
    useEffect(() => {
        console.log('[Chat] Setting up realtime channel...');
        const channel = supabase.channel('group-chat-v2')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, async (payload) => {
                console.log('[Chat] INSERT received:', payload.new);

                const { data: fullMsg, error: fetchErr } = await supabase
                    .from('chat_messages')
                    .select('*, sender:workers(id, name, photo_url, is_owner)')
                    .eq('id', (payload.new as ChatMessage).id)
                    .single();

                if (fetchErr) console.warn('[Chat] fetch fullMsg error:', fetchErr.message);
                console.log('[Chat] fullMsg:', fullMsg);

                if (fullMsg) {
                    setMessages(prev => {
                        if (prev.find(m => m.id === fullMsg.id)) return prev;
                        return [...prev, fullMsg as ChatMessage];
                    });
                }

                const incoming = (fullMsg || payload.new) as ChatMessage;
                console.log('[Chat] incoming.sender_id:', incoming.sender_id, 'profile?.id:', profile?.id, 'openRef:', openRef.current);

                // Only skip if it's truly our own message
                if (incoming.sender_id === profile?.id) {
                    console.log('[Chat] Skipping own message');
                    return;
                }

                if (!openRef.current) {
                    console.log('[Chat] Chat closed → incrementing badge');
                    setUnread(u => u + 1);
                    fireNotification(incoming);
                } else if (Capacitor.isNativePlatform()) {
                    // Native system notifications cover a closed chat. When it
                    // is open, play the in-app chime so new messages stay audible.
                    playNotificationSound();
                } else if (!atBottomRef.current) {
                    console.log('[Chat] Chat open but scrolled up → showing toast');
                    playNotificationSound();
                    const senderName = (incoming as any).sender?.name || 'Someone';
                    const preview = incoming.content
                        ? (incoming.content.length > 50 ? incoming.content.slice(0, 50) + '…' : incoming.content)
                        : '📎 Sent a file';
                    setToast({ id: incoming.id, text: preview, sender: senderName });
                    setTimeout(() => setToast(null), 4000);
                } else {
                    console.log('[Chat] Chat open and at bottom — playing incoming message sound');
                    if (!Capacitor.isNativePlatform()) playNotificationSound();
                }
            })
            .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'chat_messages' }, () => {
                fetchMessages();
            })
            .subscribe((status) => {
                console.log('[Chat] Realtime channel status:', status);
            });
        return () => { supabase.removeChannel(channel); };
    }, [fetchMessages, profile?.id, fireNotification, playNotificationSound]);

    useEffect(() => {
        if (atBottom) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, atBottom]);

    useEffect(() => {
        if (open) {
            setUnread(0);
            setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'instant' }), 80);
        }
    }, [open]);

    /* ── Auto-delete 2 weeks (admin only) ── */
    useEffect(() => {
        if (!profile?.is_owner) return;
        const cut = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
        supabase.from('chat_messages').delete().lt('created_at', cut).then(() => {});
    }, [profile?.is_owner]);

    const handleScroll = () => {
        const el = scrollRef.current;
        if (!el) return;
        setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 60);
    };

    /* ── Mention detection on textarea change ── */
    const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        const val = e.target.value;
        setText(val);

        const caret = e.target.selectionStart ?? val.length;
        const before = val.slice(0, caret);
        const match = before.match(/@(\w*)$/);

        if (match) {
            setMentionQuery(match[1].toLowerCase());
            setMentionPos(caret - match[0].length);
            setShowMentions(true);
        } else {
            setShowMentions(false);
            setMentionPos(null);
        }
    };

    /* ── Insert mention into text ── */
    const insertMention = (member: Member) => {
        if (mentionPos === null) return;
        const before = text.slice(0, mentionPos);
        const after = text.slice(mentionPos).replace(/^@\w*/, '');
        const inserted = `@${member.name} `;
        const newText = before + inserted + after;
        setText(newText);
        setShowMentions(false);
        setMentionPos(null);
        setTimeout(() => {
            const ta = textareaRef.current;
            if (ta) {
                const pos = before.length + inserted.length;
                ta.focus();
                ta.setSelectionRange(pos, pos);
            }
        }, 0);
    };

    const filteredMembers = members.filter(m =>
        m.id !== profile?.id && m.name.toLowerCase().includes(mentionQuery)
    );

    /* ── Send text ── */
    const send = async () => {
        if (!profile?.id || !text.trim()) return;
        setSending(true);
        setShowMentions(false);
        const { error } = await supabase.from('chat_messages').insert({ sender_id: profile.id, content: text.trim() });
        if (error) {
            console.error('[Chat] insert error:', error.message, error.code, error.details);
            alert('Could not send message: ' + error.message);
        }
        setText('');
        setSending(false);
        setAtBottom(true);
        textareaRef.current?.focus();
    };

    /* ── Send file ── */
    const sendFile = async (file: File) => {
        if (!profile?.id) return;
        if (file.size > MAX_FILE_MB * 1024 * 1024) { alert(`Max file size is ${MAX_FILE_MB} MB.`); return; }
        setUploading(true);
        try {
            let fileUrl = '';
            const fileType = file.type;
            if (file.type.startsWith('image/')) {
                const res = await uploadImage(file, 'webnegosyo/chat');
                fileUrl = res.url;
            } else {
                const ext = file.name.split('.').pop() || 'bin';
                const path = `chat/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
                const { error } = await supabase.storage.from('profiles').upload(path, file, { upsert: true });
                if (error) throw error;
                const { data: { publicUrl } } = supabase.storage.from('profiles').getPublicUrl(path);
                fileUrl = publicUrl;
            }
            await supabase.from('chat_messages').insert({ sender_id: profile.id, content: null, file_url: fileUrl, file_name: file.name, file_type: fileType });
            setAtBottom(true);
        } catch (err: any) {
            alert('Upload failed: ' + (err?.message || 'Unknown error'));
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const deleteMsg = async (id: string) => {
        if (!confirm('Delete this message?')) return;
        const { error } = await supabase.from('chat_messages').delete().eq('id', id);
        if (error) {
            alert('Hindi ma-delete ang message: ' + error.message);
            return;
        }
        setMessages((prev) => prev.filter((m) => m.id !== id));
    };
    const isOwn = (msg: ChatMessage) => msg.sender_id === profile?.id;

    // ── Edit message state ──
    const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
    const [editingText, setEditingText] = useState('');
    const editInputRef = useRef<HTMLTextAreaElement>(null);

    const startEdit = (msg: ChatMessage) => {
        setEditingMsgId(msg.id);
        setEditingText(msg.content || '');
        setTimeout(() => editInputRef.current?.focus(), 50);
    };

    const cancelEdit = () => {
        setEditingMsgId(null);
        setEditingText('');
    };

    const saveEdit = async (id: string) => {
        const nextText = editingText.trim();
        if (!nextText) return;
        const { error } = await supabase.from('chat_messages').update({ content: nextText }).eq('id', id);
        if (error) {
            alert('Hindi ma-edit ang message: ' + error.message);
            return;
        }
        setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, content: nextText } : m)));
        setEditingMsgId(null);
        setEditingText('');
    };

    return (
        <>
            {/* ── Floating button + "new message" label beside it ── */}
            <div className="fixed bottom-[5.5rem] right-4 lg:bottom-6 lg:right-6 z-50 flex items-center gap-2 flex-row-reverse">
                {/* Chat button */}
                <button
                    onClick={() => setOpen(o => !o)}
                    aria-label="Group Chat"
                    className="relative rounded-full shadow-2xl flex items-center justify-center transition-all active:scale-95 hover:scale-105 shrink-0"
                    style={{ width: 54, height: 54, background: MG }}
                >
                    <MessengerIcon className="w-7 h-7" />
                    {/* Badge on button */}
                    {unread > 0 && !open && (
                        <motion.span
                            initial={{ scale: 0 }}
                            animate={{ scale: [1, 1.2, 1] }}
                            transition={{ repeat: Infinity, duration: 2, repeatDelay: 1 }}
                            className="absolute -top-2 -right-2 min-w-[1.4rem] h-6 flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-black px-1.5 ring-2 ring-white shadow-lg"
                        >
                            {unread > 9 ? '9+' : unread}
                        </motion.span>
                    )}
                </button>

                {/* New message pill beside the button */}
                <AnimatePresence>
                    {unread > 0 && !open && (
                        <motion.button
                            initial={{ opacity: 0, x: 20, scale: 0.8 }}
                            animate={{ opacity: 1, x: 0, scale: 1 }}
                            exit={{ opacity: 0, x: 20, scale: 0.8 }}
                            transition={{ type: 'spring', damping: 20, stiffness: 300 }}
                            onClick={() => setOpen(true)}
                            className="flex items-center gap-1.5 px-3 py-2 rounded-2xl shadow-xl text-white text-xs font-black whitespace-nowrap"
                            style={{ background: MG }}
                        >
                            <span>{unread} new message{unread > 1 ? 's' : ''}</span>
                        </motion.button>
                    )}
                </AnimatePresence>
            </div>

            {/* ── Full-page chat ── */}
            <AnimatePresence>
                {open && (
                    <motion.div
                        role="dialog"
                        aria-label="Group Chat"
                        className="fixed inset-0 h-dvh z-[55] flex flex-col bg-zinc-50 overflow-hidden"
                        initial={{ x: '100%' }}
                        animate={{ x: 0 }}
                        exit={{ x: '100%' }}
                        transition={{ type: 'spring', damping: 30, stiffness: 320 }}
                    >
                        {/* Header */}
                        <div
                            className="flex items-center gap-3 px-4 shrink-0"
                            style={{ background: MG, paddingTop: 'calc(0.75rem + env(safe-area-inset-top))', paddingBottom: '0.75rem' }}
                        >
                            <button
                                onClick={() => setOpen(false)}
                                className="w-9 h-9 rounded-xl bg-white/20 hover:bg-white/30 flex items-center justify-center text-white shrink-0 active:scale-95 transition-colors"
                            >
                                <ChevronLeft className="w-5 h-5" />
                            </button>
                            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                                <MessengerIcon className="w-5 h-5" />
                            </div>
                            <div className="text-white min-w-0">
                                <p className="text-sm font-black uppercase tracking-tight leading-tight">Group Chat</p>
                                <p className="text-[9px] font-bold text-white/70 truncate">
                                    WebNegosyo Team · {members.length} member{members.length !== 1 ? 's' : ''}
                                </p>
                            </div>
                        </div>

                        {/* Messages area */}
                        <div
                            ref={scrollRef}
                            onScroll={handleScroll}
                            className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-2"
                            style={{ overscrollBehavior: 'contain' }}
                        >
                            {/* Auto-delete notice */}
                            <div className="flex justify-center py-2">
                                <span className="text-[9px] font-bold text-zinc-400 bg-white border border-zinc-200 rounded-full px-3 py-1 shadow-sm">
                                    🗑 Messages auto-deleted after 2 weeks
                                </span>
                            </div>

                            {messages.length === 0 && (
                                <div className="flex flex-col items-center justify-center pt-20 gap-3">
                                    <div className="w-16 h-16 rounded-full flex items-center justify-center shadow-xl" style={{ background: MG }}>
                                        <MessengerIcon className="w-9 h-9" />
                                    </div>
                                    <p className="text-sm font-bold text-zinc-400">No messages yet</p>
                                    <p className="text-xs text-zinc-300">Type @ to mention someone</p>
                                </div>
                            )}

                            {messages.map((msg) => {
                                const own = isOwn(msg);
                                return (
                                    <div key={msg.id} className={cn("flex items-end gap-2 group", own ? "flex-row-reverse" : "flex-row")}>
                                        {/* Avatar — other side only */}
                                        {!own
                                            ? <Avatar name={msg.sender?.name || '?'} photoUrl={msg.sender?.photo_url} isOwner={msg.sender?.is_owner} size={8} />
                                            : <div className="hidden sm:block w-8 shrink-0" />
                                        }

                                        <div className={cn("flex flex-col max-w-[80%] sm:max-w-[65%] gap-0.5", own ? "items-end" : "items-start")}>
                                            {/* Sender name */}
                                            {!own && (
                                                <div className="flex items-center gap-1 px-1">
                                                    <span className="text-[9px] font-black text-zinc-500 uppercase tracking-wide">
                                                        {msg.sender?.is_owner ? 'Admin' : msg.sender?.name || 'Unknown'}
                                                    </span>
                                                    {msg.sender?.is_owner && (
                                                        <span className="text-[8px] font-black text-purple-500 bg-purple-50 rounded px-1 py-px">Admin</span>
                                                    )}
                                                </div>
                                            )}

                                            {/* Bubble or edit input */}
                                            {editingMsgId === msg.id ? (
                                                <div className="w-full space-y-1.5">
                                                    <textarea
                                                        ref={editInputRef}
                                                        value={editingText}
                                                        onChange={(e) => setEditingText(e.target.value)}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(msg.id); }
                                                            if (e.key === 'Escape') cancelEdit();
                                                        }}
                                                        className="w-full resize-none bg-zinc-50 border-2 border-purple-400 rounded-2xl px-3.5 py-2.5 text-[13px] outline-none leading-relaxed"
                                                        style={{ minHeight: 60 }}
                                                    />
                                                    <div className="flex gap-2 justify-end">
                                                        <button onClick={cancelEdit}
                                                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-600 text-[10px] font-black transition-colors">
                                                            <XIcon className="w-3 h-3" /> Cancel
                                                        </button>
                                                        <button onClick={() => saveEdit(msg.id)}
                                                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-white text-[10px] font-black transition-colors"
                                                            style={{ background: MG_MSG }}>
                                                            <Check className="w-3 h-3" /> Save
                                                        </button>
                                                    </div>
                                                </div>
                                            ) : (
                                            <div
                                                className={cn(
                                                    "rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed break-words",
                                                    own
                                                        ? "text-white rounded-br-sm"
                                                        : "bg-white text-zinc-900 rounded-bl-sm shadow-sm border border-zinc-100"
                                                )}
                                                style={own ? { background: MG_MSG } : {}}
                                            >
                                                {msg.content && <MessageText content={msg.content} />}
                                                {msg.file_url && msg.file_type?.startsWith('image/') && (
                                                    <a href={msg.file_url} target="_blank" rel="noopener noreferrer">
                                                        <img src={msg.file_url} alt={msg.file_name || 'image'} className="max-w-full rounded-xl mt-1.5 max-h-60 object-cover" />
                                                    </a>
                                                )}
                                                {msg.file_url && msg.file_type && !msg.file_type.startsWith('image/') && (
                                                    <a href={msg.file_url} target="_blank" rel="noopener noreferrer" download={msg.file_name || true}
                                                        className={cn("flex items-center gap-2 mt-1.5 px-3 py-2 rounded-xl transition-colors",
                                                            own ? "bg-white/20 hover:bg-white/30" : "bg-zinc-50 hover:bg-zinc-100 border border-zinc-200")}
                                                    >
                                                        <FileText className="w-4 h-4 shrink-0" />
                                                        <span className="text-[11px] font-bold truncate max-w-[160px]">{msg.file_name}</span>
                                                        <Download className="w-3.5 h-3.5 shrink-0 opacity-60 ml-auto" />
                                                    </a>
                                                )}
                                            </div>
                                            )}

                                            {/* Time + edit + delete */}
                                            {editingMsgId !== msg.id && (
                                            <div className={cn("flex items-center gap-1.5 px-1 mt-0.5", own ? "flex-row-reverse" : "flex-row")}>
                                                <span className="text-[9px] font-medium text-zinc-400">{fmtTime(msg.created_at)}</span>
                                                {own && msg.content && (
                                                    <button
                                                        type="button"
                                                        onClick={() => startEdit(msg)}
                                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-zinc-100 sm:bg-transparent text-zinc-600 sm:text-zinc-400 sm:opacity-0 sm:group-hover:opacity-100 hover:text-blue-600 hover:bg-blue-50 active:scale-95 transition-all text-[10px] font-bold"
                                                        title="Edit"
                                                    >
                                                        <Edit2 className="w-3 h-3" />
                                                        <span className="sm:hidden">Edit</span>
                                                    </button>
                                                )}
                                                {(own || profile?.is_owner) && (
                                                    <button
                                                        type="button"
                                                        onClick={() => deleteMsg(msg.id)}
                                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-red-50 sm:bg-transparent text-red-500 sm:text-zinc-400 sm:opacity-0 sm:group-hover:opacity-100 hover:text-red-600 hover:bg-red-50 active:scale-95 transition-all text-[10px] font-bold"
                                                        title="Delete"
                                                    >
                                                        <Trash2 className="w-3 h-3" />
                                                        <span className="sm:hidden">Delete</span>
                                                    </button>
                                                )}
                                            </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                            <div ref={bottomRef} />
                        </div>

                        {/* Scroll-to-bottom pill */}
                        <AnimatePresence>
                            {!atBottom && (
                                <motion.button
                                    initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }}
                                    onClick={() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); setAtBottom(true); }}
                                    className="absolute bottom-24 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-white text-[10px] font-black shadow-lg"
                                    style={{ background: MG }}
                                >
                                    <ChevronDown className="w-3 h-3" />
                                    New messages
                                </motion.button>
                            )}
                        </AnimatePresence>

                        {/* ── In-app toast (new message while scrolled up) ── */}
                        <AnimatePresence>
                            {toast && (
                                <motion.button
                                    key={toast.id}
                                    initial={{ opacity: 0, y: -12 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -12 }}
                                    onClick={() => {
                                        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
                                        setAtBottom(true);
                                        setToast(null);
                                    }}
                                    className="absolute top-16 left-3 right-3 flex items-center gap-3 bg-white border border-zinc-200 rounded-2xl px-4 py-3 shadow-xl z-20 text-left"
                                >
                                    <div className="w-8 h-8 rounded-xl shrink-0 flex items-center justify-center text-white text-xs font-black" style={{ background: MG }}>
                                        <MessengerIcon className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-[10px] font-black text-zinc-500 uppercase tracking-wide">{toast.sender}</p>
                                        <p className="text-xs font-medium text-zinc-800 truncate">{toast.text}</p>
                                    </div>
                                    <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                                </motion.button>
                            )}
                        </AnimatePresence>

                        {/* ── Mention dropdown ── */}
                        <AnimatePresence>
                            {showMentions && filteredMembers.length > 0 && (
                                <motion.div
                                    initial={{ opacity: 0, y: 6 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: 6 }}
                                    className="absolute bottom-[4.5rem] left-3 right-3 bg-white rounded-2xl border border-zinc-200 shadow-2xl overflow-hidden z-10 max-h-52 overflow-y-auto"
                                >
                                    <p className="px-4 py-2 text-[9px] font-black text-zinc-400 uppercase tracking-widest border-b border-zinc-100">
                                        <AtSign className="inline w-3 h-3 mr-1" />Mention
                                    </p>
                                    {filteredMembers.map(m => (
                                        <button
                                            key={m.id}
                                            type="button"
                                            onMouseDown={(e) => { e.preventDefault(); insertMention(m); }}
                                            className="flex items-center gap-3 w-full px-4 py-2.5 hover:bg-zinc-50 active:bg-zinc-100 transition-colors text-left"
                                        >
                                            <Avatar name={m.name} photoUrl={m.photo_url} isOwner={m.is_owner} size={7} />
                                            <div className="min-w-0">
                                                <p className="text-xs font-black text-zinc-800 truncate">{m.is_owner ? 'Admin' : m.name}</p>
                                                <p className="text-[9px] text-zinc-400 font-medium">{m.is_owner ? 'Administrator' : 'Employee'}</p>
                                            </div>
                                        </button>
                                    ))}
                                </motion.div>
                            )}
                        </AnimatePresence>

                        {/* ── Input bar ── */}
                        <div className="shrink-0 bg-white border-t border-zinc-200 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex items-end gap-2">
                            <input ref={fileInputRef} type="file" className="hidden"
                                accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,.zip"
                                onChange={(e) => { const f = e.target.files?.[0]; if (f) sendFile(f); }}
                            />
                            {/* Attach */}
                            <button type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={uploading || sending}
                                aria-label="Attach file"
                                className="w-[42px] h-[42px] shrink-0 rounded-xl bg-zinc-100 hover:bg-zinc-200 flex items-center justify-center text-zinc-500 transition-colors disabled:opacity-40 active:scale-95"
                            >
                                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
                            </button>

                            {/* Textarea */}
                            <div className="relative flex-1 min-w-0">
                                <textarea
                                    ref={textareaRef}
                                    rows={1}
                                    value={text}
                                    onChange={handleTextChange}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Escape') { setShowMentions(false); return; }
                                        if (showMentions && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); return; }
                                        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
                                    }}
                                    placeholder="Message… type @ to mention"
                                    className="block w-full resize-none bg-zinc-50 border border-zinc-200 rounded-2xl px-3.5 py-2.5 text-sm outline-none focus:border-purple-400 focus:bg-white transition-colors leading-snug"
                                    style={{ minHeight: 42, maxHeight: 120 }}
                                />
                            </div>

                            {/* Send */}
                            <button type="button"
                                onClick={send}
                                disabled={!text.trim() || sending}
                                aria-label="Send message"
                                className="w-[42px] h-[42px] shrink-0 rounded-xl text-white flex items-center justify-center transition-all disabled:opacity-30 active:scale-95"
                                style={{ background: MG }}
                            >
                                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    );
};
