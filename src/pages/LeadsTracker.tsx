import React, { useState, useEffect, useRef } from 'react';
import {
    ChevronLeft,
    ChevronRight,
    CheckCircle2,
    XCircle,
    Clock,
    Download,
    Eye,
    EyeOff,
    Trash2,
    Search,
    ArrowLeft,
    X,
    FileSpreadsheet,
    LayoutGrid,
    AlertCircle,
    ChevronDown,
    RefreshCw,
    Pencil,
    Save
} from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { supabase } from '../lib/supabase';
import { downloadCsv } from '../lib/csv';
import { dealCommission, dealBalance } from '../lib/dealMath';
import { useAuth } from '../contexts/AuthContext';
import { useOnline } from '../hooks/useOnline';
import { OFFLINE_WRITE_MESSAGE } from '../lib/offlineCache';

function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

interface Lead {
    id: string;
    client_name: string;
    contact_info: string;
    ad_source: string;
    status: 'pending' | 'closed' | 'failed';
    payment_status: 'Fully Paid' | 'Cancelled Project' | 'Downpayment Only';
    deal_value: number;
    down_payment: number;
    tip: number;
    worker_id: string;
    webdev_id?: string;
    worker?: { name: string; commission_percentage: number };
    webdev?: { name: string };
    is_hidden: boolean;
    commission_rate?: number;
    commission_amount?: number | null;
    created_at: string;
    month?: string | null;
    down_payment_date?: string | null;
    full_payment?: number | null;
    full_payment_date?: string | null;
    paid_balance?: number | null;
    paid_balance_date?: string | null;
    proof_image_url?: string | null;
    paid_stamped_at?: string | null;
    branch_monthly_price?: number | null;
    number_of_branch?: number | null;
    added_staff_accounts?: number | null;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

type PaymentStatus = Lead['payment_status'];

interface EditForm {
    month: string;
    client_name: string;
    contact_info: string;
    worker_id: string;
    webdev_id: string;
    payment_status: PaymentStatus;
    deal_value: number;
    down_payment: number;
    down_payment_date: string;
    full_payment: number;
    full_payment_date: string;
    paid_balance: number;
    paid_balance_date: string;
    tip: number;
    commission_rate: number;
    commission_amount: number;
    branch_monthly_price: number;
    number_of_branch: number;
    added_staff_accounts: number;
}

const toEditForm = (lead: Lead): EditForm => ({
    month: lead.month || MONTHS[new Date(lead.created_at).getMonth()],
    client_name: lead.client_name || '',
    contact_info: lead.contact_info || '',
    worker_id: lead.worker_id || '',
    webdev_id: lead.webdev_id || '',
    payment_status: lead.payment_status || 'Downpayment Only',
    deal_value: Number(lead.deal_value) || 0,
    down_payment: Number(lead.down_payment) || 0,
    down_payment_date: lead.down_payment_date || '',
    full_payment: Number(lead.full_payment) || 0,
    full_payment_date: lead.full_payment_date || '',
    paid_balance: Number(lead.paid_balance) || 0,
    paid_balance_date: lead.paid_balance_date || '',
    tip: Number(lead.tip) || 0,
    commission_rate: Number(lead.commission_rate ?? lead.worker?.commission_percentage ?? 0) || 0,
    commission_amount: Number(lead.commission_amount) || 0,
    branch_monthly_price: Number(lead.branch_monthly_price) || 0,
    number_of_branch: Number(lead.number_of_branch) || 0,
    added_staff_accounts: Number(lead.added_staff_accounts) || 0,
});

interface Worker {
    id: string;
    name: string;
    commission_percentage: number;
    assigned_webdev_id?: string;
}

export const LeadsTracker: React.FC = () => {
    const { profile, isOwner } = useAuth();
    const [leads, setLeads] = useState<Lead[]>([]);
    const [workers, setWorkers] = useState<Worker[]>([]);
    const [loading, setLoading] = useState(true);
    const [fetchError, setFetchError] = useState<string | null>(null);
    const [closingLead, setClosingLead] = useState<Lead | null>(null);
    const [showHidden, setShowHidden] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | 'Fully Paid' | 'Downpayment Only' | 'Cancelled Project'>('all');
    const [mobileView, setMobileView] = useState<'cards' | 'sheet'>('cards');
    const [checkedLeads, setCheckedLeads] = useState<Set<string>>(new Set());
    const [previewImage, setPreviewImage] = useState<string | null>(null);
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [editingLead, setEditingLead] = useState<Lead | null>(null);
    const [editForm, setEditForm] = useState<EditForm | null>(null);
    const [isSavingEdit, setIsSavingEdit] = useState(false);
    const online = useOnline();

    const tableScrollRef = useRef<HTMLDivElement>(null);
    const mobileSheetRef = useRef<HTMLDivElement>(null);

    const slideTable = (dir: 1 | -1) => {
        const el = tableScrollRef.current;
        if (el) el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: 'smooth' });
    };

    const toggleCheck = (id: string) => {
        setCheckedLeads(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    // Form States for Closing Lead
    const [formData, setFormData] = useState({
        client_name: '',
        contact_info: '',
        ad_source: '',
        worker_id: '',
        webdev_id: '',
        deal_value: 0,
        down_payment: 0,
        tip: 0,
        commission_amount: 0,
        payment_status: 'Downpayment Only' as string
    });
    const [isSubmitting, setIsSubmitting] = useState(false);

    useEffect(() => {
        fetchData();

        // Subscribe to real-time changes
        const channel = supabase
            .channel(`schema-db-changes-leads-${Date.now()}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'leads'
                },
                () => {
                    fetchData(true);
                }
            )
            .subscribe();

        // Auto sync fallback every 8 seconds & on window focus
        const pollInterval = setInterval(() => {
            fetchData(true);
        }, 8000);

        const handleFocus = () => {
            fetchData(true);
        };
        window.addEventListener('focus', handleFocus);

        return () => {
            clearInterval(pollInterval);
            window.removeEventListener('focus', handleFocus);
            supabase.removeChannel(channel);
        };
    }, [isOwner, profile?.id]);

    const openCloseDeal = (lead: Lead) => {
        const worker = workers.find(w => w.id === lead.worker_id);
        setFormData({
            client_name: lead.client_name || '',
            contact_info: lead.contact_info || '',
            ad_source: lead.ad_source || '',
            worker_id: lead.worker_id || '',
            webdev_id: lead.webdev_id || worker?.assigned_webdev_id || '',
            deal_value: Number(lead.deal_value) || 0,
            down_payment: Number(lead.down_payment) || 0,
            tip: Number(lead.tip) || 0,
            commission_amount: Number(lead.commission_amount) || 0,
            payment_status: lead.payment_status || 'Downpayment Only'
        });
        setClosingLead(lead);
    };

    const openEdit = (lead: Lead) => {
        setEditForm(toEditForm(lead));
        setEditingLead(lead);
    };

    const closeEdit = () => {
        setEditingLead(null);
        setEditForm(null);
    };

    const saveEdit = async () => {
        if (!editingLead || !editForm) return;
        const clientName = editForm.client_name.trim();
        if (!clientName) {
            alert('Client name is required.');
            return;
        }
        setIsSavingEdit(true);
        try {
            // Write only fields the owner actually changed, so a save cannot
            // overwrite payment updates made by an employee while editing.
            const norm = (v: unknown): unknown =>
                v === undefined || v === null || v === '' ? null : v;
            const numEq = (a: unknown, b: unknown) =>
                (Number(a) || 0) === (Number(b) || 0);
            const base = toEditForm(editingLead);
            const payload: Record<string, unknown> = {};
            const put = (key: string, next: unknown, same: boolean) => {
                if (!same) payload[key] = next;
            };

            put('month', editForm.month, editForm.month === base.month);
            put('client_name', clientName, clientName === base.client_name.trim());
            put('contact_info', editForm.contact_info.trim(), editForm.contact_info.trim() === base.contact_info.trim());
            put('worker_id', editForm.worker_id || editingLead.worker_id, editForm.worker_id === base.worker_id);
            put('webdev_id', editForm.webdev_id || null, norm(editForm.webdev_id) === norm(base.webdev_id));
            put('payment_status', editForm.payment_status, editForm.payment_status === base.payment_status);
            put('deal_value', Number(editForm.deal_value) || 0, numEq(editForm.deal_value, base.deal_value));
            put('down_payment', Number(editForm.down_payment) || 0, numEq(editForm.down_payment, base.down_payment));
            put('down_payment_date', editForm.down_payment_date || null, norm(editForm.down_payment_date) === norm(base.down_payment_date));
            put('full_payment', Number(editForm.full_payment) || 0, numEq(editForm.full_payment, base.full_payment));
            put('full_payment_date', editForm.full_payment_date || null, norm(editForm.full_payment_date) === norm(base.full_payment_date));
            put('paid_balance', Number(editForm.paid_balance) || 0, numEq(editForm.paid_balance, base.paid_balance));
            put('paid_balance_date', editForm.paid_balance_date || null, norm(editForm.paid_balance_date) === norm(base.paid_balance_date));
            put('tip', Number(editForm.tip) || 0, numEq(editForm.tip, base.tip));
            put('commission_rate', Math.min(100, Math.max(0, Number(editForm.commission_rate) || 0)), numEq(editForm.commission_rate, base.commission_rate));
            put('branch_monthly_price', Number(editForm.branch_monthly_price) || 0, numEq(editForm.branch_monthly_price, base.branch_monthly_price));
            put('number_of_branch', Number(editForm.number_of_branch) || 0, numEq(editForm.number_of_branch, base.number_of_branch));
            put('added_staff_accounts', Number(editForm.added_staff_accounts) || 0, numEq(editForm.added_staff_accounts, base.added_staff_accounts));
            // Older databases may not have this column yet; only write it when the row exposes it.
            if ('commission_amount' in editingLead) {
                put('commission_amount',
                    Number(editForm.commission_amount) > 0 ? Number(editForm.commission_amount) : null,
                    numEq(editForm.commission_amount, base.commission_amount));
            }

            if (Object.keys(payload).length === 0) {
                closeEdit();
                return;
            }
            payload.updated_at = new Date().toISOString();

            const { error } = await supabase.from('leads').update(payload).eq('id', editingLead.id);
            if (error) throw error;

            closeEdit();
            fetchData(true);
        } catch (err) {
            console.error('Error saving lead:', err);
            alert(`Could not save changes: ${(err as Error)?.message || 'Unknown error'}`);
        } finally {
            setIsSavingEdit(false);
        }
    };

    const fetchData = async (silent = false) => {
        try {
            if (!silent) setLoading(true);
            setFetchError(null);
            const leadsQuery = supabase
                .from('leads')
                .select('*, worker:workers!worker_id(name, commission_percentage), webdev:workers!webdev_id(name)')
                .order('created_at', { ascending: false });

            if (!isOwner && profile?.id) {
                leadsQuery.eq('worker_id', profile.id);
            }

            const [leadsRes, workersRes] = await Promise.all([
                leadsQuery,
                supabase.from('workers').select('id, name, commission_percentage, assigned_webdev_id').eq('active', true)
            ]);

            if (leadsRes.error) throw leadsRes.error;
            if (workersRes.error) throw workersRes.error;

            setLeads(leadsRes.data || []);
            setWorkers(workersRes.data || []);
        } catch (err) {
            console.error('Error fetching data:', err);
            setFetchError((err as Error)?.message || 'Failed to connect to database. Please check connection and click Refresh.');
        } finally {
            setLoading(false);
        }
    };

    const handleCloseDeal = async (dealValue: number) => {
        if (!closingLead) return;
        setIsSubmitting(true);
        try {
            const closePayload: Record<string, unknown> = {
                status: 'closed',
                deal_value: dealValue,
                down_payment: formData.down_payment,
                tip: formData.tip,
                payment_status: formData.payment_status,
                webdev_id: formData.webdev_id || null,
                closed_at: new Date().toISOString()
            };
            if ('commission_amount' in closingLead) {
                closePayload.commission_amount = formData.commission_amount || null;
            }
            const { error: leadError } = await supabase
                .from('leads')
                .update(closePayload)
                .eq('id', closingLead.id);

            if (leadError) throw leadError;

            const commissionAmount = formData.commission_amount > 0
                ? formData.commission_amount
                : dealCommission(
                    { payment_status: formData.payment_status, deal_value: dealValue, down_payment: formData.down_payment, commission_rate: closingLead.commission_rate },
                    closingLead.worker?.commission_percentage ?? 0
                );

            const { error: commError } = await supabase
                .from('commissions')
                .insert([{
                    lead_id: closingLead.id,
                    worker_id: closingLead.worker_id,
                    amount: commissionAmount,
                    status: 'pending'
                }]);

            if (commError) throw commError;

            setClosingLead(null);
            fetchData();
        } catch (err) {
            console.error('Error closing deal:', err);
            alert(`Could not close deal: ${(err as Error)?.message || 'Unknown error'}`);
        } finally {
            setIsSubmitting(false);
        }
    };

    const getStatusIcon = (status: string) => {
        switch (status) {
            case 'closed': return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />;
            case 'failed': return <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />;
            default: return <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
        }
    };

    const handleDeleteLead = async (id: string) => {
        if (!confirm('Are you sure you want to permanently delete this record?')) return;
        try {
            const { error } = await supabase.from('leads').delete().eq('id', id);
            if (error) throw error;
            fetchData();
        } catch (err) {
            console.error('Error deleting lead:', err);
            alert(`Could not delete record: ${(err as Error)?.message || 'Unknown error'}`);
        }
    };

    const toggleHideLead = async (lead: Lead) => {
        const nextHidden = !lead.is_hidden;
        setLeads(prev => prev.map(l => (l.id === lead.id ? { ...l, is_hidden: nextHidden } : l)));
        try {
            const { error } = await supabase
                .from('leads')
                .update({ is_hidden: !lead.is_hidden })
                .eq('id', lead.id);
            if (error) throw error;
            fetchData();
        } catch (err) {
            console.error('Error toggling hide status:', err);
            setLeads(prev => prev.map(l => (l.id === lead.id ? { ...l, is_hidden: lead.is_hidden } : l)));
        }
    };

    const stampableChecked = leads.filter(l => checkedLeads.has(l.id) && !l.paid_stamped_at);

    const stampCheckedPaid = async () => {
        if (stampableChecked.length === 0) return;
        const names = stampableChecked.map(l => l.client_name).join(', ');
        if (!confirm(`Stamp ${stampableChecked.length} record(s) as PAID?\n\n${names}\n\nThis is permanent and cannot be removed.`)) return;
        try {
            const { error } = await supabase
                .from('leads')
                .update({ paid_stamped_at: new Date().toISOString() })
                .in('id', stampableChecked.map(l => l.id))
                .is('paid_stamped_at', null);
            if (error) throw error;
            setCheckedLeads(new Set());
            fetchData();
        } catch (err) {
            console.error('Error stamping lead as paid:', err);
            alert('Could not stamp as paid. Make sure add_paid_stamp.sql was run in Supabase.');
        }
    };

    const fmtDate = (d?: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString() : '—');

    const getCommission = (lead: Lead) => dealCommission(lead, lead.worker?.commission_percentage ?? 0);
    const getBalance = (lead: Lead) => dealBalance(lead, lead.worker?.commission_percentage ?? 0);

    const filteredLeads = leads.filter(l => {
        const query = searchQuery.trim().toLowerCase();
        const clientName = (l.client_name || '').toLowerCase();
        const workerName = (l.worker?.name || '').toLowerCase();
        const webdevName = (l.webdev?.name || '').toLowerCase();
        const contact = (l.contact_info || '').toLowerCase();

        const matchesSearch = query === '' ||
            clientName.includes(query) ||
            workerName.includes(query) ||
            webdevName.includes(query) ||
            contact.includes(query);

        const matchesHidden = showHidden ? true : !l.is_hidden;

        const effectivePaymentStatus = l.payment_status || 'Downpayment Only';
        const matchesStatus =
            statusFilter === 'all'
                ? true
                : effectivePaymentStatus === statusFilter;

        return matchesSearch && matchesHidden && matchesStatus;
    });

    // Excel-style export
    const exportToCSV = () => {
        const headers = [
            'Month', 'Date', 'Employee', 'Client Name', 'Sales Consultant', 'Total Package',
            'Downpayment', 'Downpayment Date', 'Full Payment', 'Full Payment Date',
            'Paid Balance', 'Paid Balance Date', 'Tip', 'Total Balance', 'Status', 'Commission', 'Paid Stamp'
        ];
        const rows = filteredLeads.map(l => {
            const date = new Date(l.created_at);
            const commission = getCommission(l);
            const totalBalance = getBalance(l);

            return [
                date.toLocaleString('default', { month: 'long' }),
                date.toLocaleDateString(),
                l.worker?.name || 'Unknown',
                l.client_name,
                l.webdev?.name || 'Unassigned',
                l.deal_value,
                l.down_payment,
                l.down_payment_date || '',
                l.full_payment || 0,
                l.full_payment_date || '',
                l.paid_balance || 0,
                l.paid_balance_date || '',
                l.tip || 0,
                Number(totalBalance).toFixed(2),
                l.status === 'failed' ? 'Cancelled' : (l.payment_status || 'Downpayment Only'),
                Number(commission).toFixed(2),
                l.paid_stamped_at ? new Date(l.paid_stamped_at).toLocaleDateString() : ''
            ];
        });

        downloadCsv(`Master_List_${new Date().toISOString().split('T')[0]}.csv`, [headers, ...rows]);
    };

    // Aggregate KPI Stats
    const totalCount = filteredLeads.length;
    const fullyPaidCount = filteredLeads.filter(l => l.payment_status === 'Fully Paid').length;
    const dpCount = filteredLeads.filter(l => (l.payment_status || 'Downpayment Only') === 'Downpayment Only').length;
    const totalPackage = filteredLeads.reduce((sum, l) => sum + (Number(l.deal_value) || 0), 0);
    const totalBalance = filteredLeads.reduce((sum, l) => sum + (Number(getBalance(l)) || 0), 0);
    const totalCommission = filteredLeads.reduce((sum, l) => sum + (Number(getCommission(l)) || 0), 0);
    const totalTip = filteredLeads.reduce((sum, l) => sum + (Number(l.tip) || 0), 0);
    const totalDP = filteredLeads.reduce((sum, l) => sum + (Number(l.down_payment) || 0), 0);
    const totalFullPayment = filteredLeads.reduce((sum, l) => sum + (Number(l.full_payment) || 0), 0);
    const totalPaidBalance = filteredLeads.reduce((sum, l) => sum + (Number(l.paid_balance) || 0), 0);

    // Full-page Edit Record form
    if (editingLead && editForm) {
        const setField = <K extends keyof EditForm>(key: K, value: EditForm[K]) =>
            setEditForm(prev => (prev ? { ...prev, [key]: value } : prev));
        const inputCls = "w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none text-sm font-bold text-slate-900 focus:border-slate-800 focus:bg-white transition-all";
        const labelCls = "text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1";
        const moneyInput = (key: keyof EditForm) => (
            <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-sm">₱</span>
                <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    className={cn(inputCls, "pl-8 tabular-nums")}
                    placeholder="0"
                    value={(editForm[key] as number) || ''}
                    onChange={(e) => setField(key, (Number(e.target.value) || 0) as never)}
                />
            </div>
        );
        const previewLead = { ...editingLead, ...editForm, commission_amount: editForm.commission_amount || null };
        const previewRate = workers.find(w => w.id === editForm.worker_id)?.commission_percentage ?? editingLead.worker?.commission_percentage ?? 0;

        return (
            <div className="max-w-3xl mx-auto space-y-4 animate-in fade-in duration-300">
                <div className="flex items-center justify-between gap-3">
                    <button
                        type="button"
                        onClick={closeEdit}
                        className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-slate-600 hover:text-black hover:bg-white active:scale-95 transition-all"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        Back to Master List
                    </button>
                    {editingLead.paid_stamped_at && (
                        <span className="px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200">
                            Paid stamped
                        </span>
                    )}
                </div>

                <form
                    onSubmit={(e) => { e.preventDefault(); saveEdit(); }}
                    className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl shadow-sm p-4 sm:p-6 space-y-5"
                >
                    <div className="flex items-center gap-3">
                        <div className="w-11 h-11 bg-slate-100 rounded-xl flex items-center justify-center border border-slate-200 shrink-0">
                            <Pencil className="w-5 h-5 text-slate-700" />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-lg sm:text-xl font-black tracking-tight text-slate-900">Edit Record</h2>
                            <p className="text-xs text-slate-500 font-semibold truncate">{editingLead.client_name}</p>
                        </div>
                    </div>

                    <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="sm:col-span-2">
                            <label className={labelCls}>Client Name *</label>
                            <input type="text" required className={inputCls} value={editForm.client_name} onChange={(e) => setField('client_name', e.target.value)} />
                        </div>
                        <div className="sm:col-span-2">
                            <label className={labelCls}>Contact Info</label>
                            <input type="text" className={inputCls} value={editForm.contact_info} onChange={(e) => setField('contact_info', e.target.value)} />
                        </div>
                        <div>
                            <label className={labelCls}>Employee</label>
                            <select className={inputCls} value={editForm.worker_id} onChange={(e) => setField('worker_id', e.target.value)}>
                                {!workers.some(w => w.id === editForm.worker_id) && (
                                    <option value={editForm.worker_id}>{editingLead.worker?.name || 'Unknown'}</option>
                                )}
                                {workers.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className={labelCls}>Sales Consultant</label>
                            <select className={inputCls} value={editForm.webdev_id} onChange={(e) => setField('webdev_id', e.target.value)}>
                                <option value="">Unassigned</option>
                                {editForm.webdev_id && !workers.some(w => w.id === editForm.webdev_id) && (
                                    <option value={editForm.webdev_id}>{editingLead.webdev?.name || 'Unknown'}</option>
                                )}
                                {workers.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className={labelCls}>Month</label>
                            <select className={inputCls} value={editForm.month} onChange={(e) => setField('month', e.target.value)}>
                                {MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className={labelCls}>Package Price</label>
                            {moneyInput('deal_value')}
                        </div>
                    </section>

                    <section>
                        <label className={labelCls}>Payment Status</label>
                        <div className="grid grid-cols-3 gap-2">
                            {([
                                { value: 'Fully Paid', label: 'Fully Paid', active: 'bg-emerald-600 text-white border-emerald-600', inactive: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
                                { value: 'Downpayment Only', label: 'Downpayment', active: 'bg-blue-600 text-white border-blue-600', inactive: 'bg-blue-50 text-blue-800 border-blue-200' },
                                { value: 'Cancelled Project', label: 'Cancelled', active: 'bg-rose-600 text-white border-rose-600', inactive: 'bg-rose-50 text-rose-800 border-rose-200' },
                            ] as const).map(opt => (
                                <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => setField('payment_status', opt.value)}
                                    className={cn(
                                        "py-2.5 px-1 rounded-xl text-[11px] sm:text-xs font-black uppercase tracking-wide border transition-all text-center",
                                        editForm.payment_status === opt.value ? opt.active : opt.inactive
                                    )}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>
                    </section>

                    <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {([
                            ['Downpayment', 'down_payment', 'down_payment_date'],
                            ['Full Payment', 'full_payment', 'full_payment_date'],
                            ['Paid Balance', 'paid_balance', 'paid_balance_date'],
                        ] as const).map(([title, amountKey, dateKey]) => (
                            <div key={amountKey} className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                                <p className="text-[10px] font-black uppercase tracking-wider text-slate-600">{title}</p>
                                <div className="grid grid-cols-1 gap-2">
                                    <div>
                                        <label className={labelCls}>Amount</label>
                                        {moneyInput(amountKey)}
                                    </div>
                                    <div>
                                        <label className={labelCls}>Date</label>
                                        <input type="date" className={cn(inputCls, "bg-white")} value={editForm[dateKey]} onChange={(e) => setField(dateKey, e.target.value)} />
                                    </div>
                                </div>
                            </div>
                        ))}
                    </section>

                    <section className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <div>
                            <label className={labelCls}>Tip</label>
                            {moneyInput('tip')}
                        </div>
                        <div>
                            <label className={labelCls}>Commission Amount</label>
                            {moneyInput('commission_amount')}
                        </div>
                        <div className="col-span-2 sm:col-span-1">
                            <label className={labelCls}>Commission Rate (%)</label>
                            <input
                                type="number"
                                inputMode="decimal"
                                min={0}
                                max={100}
                                step="any"
                                className={cn(inputCls, "tabular-nums")}
                                value={editForm.commission_rate || ''}
                                placeholder="0"
                                onChange={(e) => setField('commission_rate', Number(e.target.value) || 0)}
                            />
                        </div>
                        <div>
                            <label className={labelCls}>Branch Monthly Price</label>
                            {moneyInput('branch_monthly_price')}
                        </div>
                        <div>
                            <label className={labelCls}>No. of Branch</label>
                            <input type="number" inputMode="numeric" min={0} step="1" className={cn(inputCls, "tabular-nums")} placeholder="0" value={editForm.number_of_branch || ''} onChange={(e) => setField('number_of_branch', Number(e.target.value) || 0)} />
                        </div>
                        <div className="col-span-2 sm:col-span-1">
                            <label className={labelCls}>Added Staff Accounts</label>
                            <input type="number" inputMode="numeric" min={0} step="1" className={cn(inputCls, "tabular-nums")} placeholder="0" value={editForm.added_staff_accounts || ''} onChange={(e) => setField('added_staff_accounts', Number(e.target.value) || 0)} />
                        </div>
                    </section>

                    <div className="grid grid-cols-2 gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
                        <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">Balance</span>
                            <span className="font-black text-rose-600 tabular-nums text-sm">₱{Number(dealBalance(previewLead, previewRate)).toLocaleString()}</span>
                        </div>
                        <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">Commission</span>
                            <span className="font-black text-emerald-600 tabular-nums text-sm">₱{Number(dealCommission(previewLead, previewRate)).toLocaleString()}</span>
                        </div>
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
                        <button
                            type="button"
                            onClick={closeEdit}
                            className="w-full sm:w-auto px-5 py-3 rounded-xl font-bold text-xs uppercase tracking-wider text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={isSavingEdit || !online}
                            title={online ? undefined : OFFLINE_WRITE_MESSAGE}
                            className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3 bg-slate-900 hover:bg-black text-white rounded-xl font-bold uppercase tracking-wider text-xs transition-all shadow-md disabled:opacity-50 active:scale-98"
                        >
                            {isSavingEdit
                                ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                : <Save className="w-4 h-4" />}
                            Save Changes
                        </button>
                    </div>
                </form>
            </div>
        );
    }

    // Modal Close Deal
    if (closingLead) {
        return (
            <div className="max-w-lg mx-auto space-y-4 animate-in fade-in duration-300 px-4 py-6">
                <button
                    type="button"
                    onClick={() => setClosingLead(null)}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-slate-600 hover:text-black hover:bg-white active:scale-95 transition-all shadow-xs"
                >
                    <ArrowLeft className="w-4 h-4" />
                    Back to Master List
                </button>
                <div className="bg-white border border-slate-200 rounded-3xl shadow-lg p-6 sm:p-8 text-center">
                    <div className="w-14 h-14 bg-emerald-50 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-emerald-100">
                        <CheckCircle2 className="w-7 h-7 text-emerald-600" />
                    </div>
                    <h2 className="text-2xl font-black tracking-tight text-slate-900 mb-1">Close Deal</h2>
                    <p className="text-slate-500 text-xs font-semibold mb-6">
                        Enter final deal values for <span className="font-bold text-slate-900">{closingLead.client_name}</span>
                    </p>

                    <div className="space-y-4 mb-6 text-left">
                        <div>
                            <label className="text-xs font-bold text-slate-700 block mb-1">Deal Value (₱)</label>
                            <div className="relative">
                                <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold text-slate-400">₱</span>
                                <input
                                    type="number"
                                    autoFocus
                                    className="w-full pl-9 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none text-base font-bold text-slate-900 focus:border-slate-800 focus:bg-white transition-all tabular-nums"
                                    placeholder="0.00"
                                    value={formData.deal_value || ''}
                                    onChange={(e) => setFormData({ ...formData, deal_value: Number(e.target.value) })}
                                />
                            </div>
                        </div>

                        <div>
                            <label className="text-xs font-bold text-slate-700 block mb-1">Down Payment (₱)</label>
                            <div className="relative">
                                <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold text-slate-400">₱</span>
                                <input
                                    type="number"
                                    className="w-full pl-9 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none text-base font-bold text-slate-900 focus:border-slate-800 focus:bg-white transition-all tabular-nums"
                                    placeholder="0.00"
                                    value={formData.down_payment || ''}
                                    onChange={(e) => setFormData({ ...formData, down_payment: Number(e.target.value) })}
                                />
                            </div>
                        </div>

                        <div>
                            <label className="text-xs font-bold text-slate-700 block mb-1">Tip (₱)</label>
                            <div className="relative">
                                <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold text-slate-400">₱</span>
                                <input
                                    type="number"
                                    className="w-full pl-9 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none text-base font-bold text-slate-900 focus:border-slate-800 focus:bg-white transition-all tabular-nums"
                                    placeholder="0.00"
                                    value={formData.tip || ''}
                                    onChange={(e) => setFormData({ ...formData, tip: Number(e.target.value) })}
                                />
                            </div>
                            <p className="text-[10px] font-semibold text-amber-600 mt-1 flex items-start gap-1">
                                <AlertCircle className="w-3 h-3 shrink-0 mt-0.5" />
                                <span>Tips must be sent to the sales consultant's personal e-wallet, NOT the company e-wallet</span>
                            </p>
                        </div>

                        <div>
                            <label className="text-xs font-bold text-slate-700 block mb-1">Commission Amount (₱)</label>
                            <div className="relative">
                                <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold text-slate-400">₱</span>
                                <input
                                    type="number"
                                    className="w-full pl-9 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none text-base font-bold text-slate-900 focus:border-slate-800 focus:bg-white transition-all tabular-nums"
                                    placeholder="0.00"
                                    value={formData.commission_amount || ''}
                                    onChange={(e) => setFormData({ ...formData, commission_amount: Number(e.target.value) })}
                                />
                            </div>
                        </div>

                        <div>
                            <label className="text-xs font-bold text-slate-700 block mb-1">Payment Status</label>
                            <select
                                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none text-xs font-bold text-slate-900 focus:border-slate-800 focus:bg-white transition-all"
                                value={formData.payment_status}
                                onChange={(e) => setFormData({ ...formData, payment_status: e.target.value as any })}
                            >
                                <option value="Downpayment Only">Downpayment Only</option>
                                <option value="Fully Paid">Fully Paid</option>
                                <option value="Cancelled Project">Cancelled Project</option>
                            </select>
                        </div>

                        <div>
                            <label className="text-xs font-bold text-slate-700 block mb-1">Sales Consultant Assigned</label>
                            <select
                                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none text-xs font-bold text-slate-900 focus:border-slate-800 focus:bg-white transition-all"
                                value={formData.webdev_id}
                                onChange={(e) => setFormData({ ...formData, webdev_id: e.target.value })}
                            >
                                <option value="">Select Sales Consultant</option>
                                {workers.map(worker => (
                                    <option key={worker.id} value={worker.id}>{worker.name}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    {/* Terms & Policies Section */}
                    <div className="mt-4 p-4 bg-amber-50 border border-amber-200 rounded-xl">
                        <div className="flex items-start gap-2 mb-2">
                            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                            <h3 className="text-xs font-black uppercase tracking-wider text-amber-900">Payment Terms & Policies</h3>
                        </div>
                        <div className="space-y-2 text-[11px] text-amber-800 font-semibold leading-relaxed">
                            <p className="flex items-start gap-2">
                                <span className="text-amber-600 shrink-0">•</span>
                                <span><strong>Tips Payment Method:</strong> All tips must be sent directly to the sales consultant's personal e-wallet (GCash, PayMaya, etc.).</span>
                            </p>
                            <p className="flex items-start gap-2">
                                <span className="text-amber-600 shrink-0">•</span>
                                <span><strong>Company Payment Separation:</strong> Tips should NOT be sent to the company's official e-wallet or bank account.</span>
                            </p>
                            <p className="flex items-start gap-2">
                                <span className="text-amber-600 shrink-0">•</span>
                                <span><strong>Direct to Consultant:</strong> Always confirm the sales consultant's personal e-wallet details before sending tips.</span>
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-col gap-2 mt-4">
                        <button
                            onClick={() => handleCloseDeal(formData.deal_value)}
                            disabled={isSubmitting || !online}
                            title={online ? undefined : OFFLINE_WRITE_MESSAGE}
                            className="w-full py-3.5 bg-slate-900 hover:bg-black text-white rounded-xl font-bold uppercase tracking-wider text-xs transition-all shadow-md disabled:opacity-50 active:scale-98"
                        >
                            Confirm Deal
                        </button>
                        <button
                            onClick={() => setClosingLead(null)}
                            className="w-full py-2.5 font-bold text-xs uppercase tracking-wider text-slate-400 hover:text-slate-800 transition-colors"
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-4 animate-in fade-in duration-300 pb-12">
            {/* Network / Fetch Error Banner */}
            {fetchError && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-center justify-between gap-3 text-rose-800 text-xs">
                    <div className="flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span className="font-semibold">{fetchError}</span>
                    </div>
                    <button
                        onClick={() => fetchData(false)}
                        className="flex items-center gap-1.5 px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold text-xs shrink-0 active:scale-95"
                    >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Retry
                    </button>
                </div>
            )}

            {/* Top Excel Dashboard Banner / KPI Metric Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div className="bg-white border border-slate-200/80 rounded-xl p-3 shadow-xs">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Total Deals</span>
                    <div className="flex items-baseline justify-between">
                        <span className="text-lg lg:text-xl font-black text-slate-900 tabular-nums">{totalCount}</span>
                        <span className="text-[10px] font-bold text-slate-400">Records</span>
                    </div>
                </div>

                <div className="bg-white border border-emerald-200/70 rounded-xl p-3 shadow-xs bg-emerald-50/20">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 block mb-1">Fully Paid</span>
                    <div className="flex items-baseline justify-between">
                        <span className="text-lg lg:text-xl font-black text-emerald-700 tabular-nums">{fullyPaidCount}</span>
                        <span className="text-[10px] font-bold text-emerald-600">
                            {totalCount > 0 ? `${Math.round((fullyPaidCount / totalCount) * 100)}%` : '0%'}
                        </span>
                    </div>
                </div>

                <div className="bg-white border border-blue-200/70 rounded-xl p-3 shadow-xs bg-blue-50/20">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-blue-800 block mb-1">Downpayment</span>
                    <div className="flex items-baseline justify-between">
                        <span className="text-lg lg:text-xl font-black text-blue-700 tabular-nums">{dpCount}</span>
                        <span className="text-[10px] font-bold text-blue-500">Deals</span>
                    </div>
                </div>

                <div className="bg-white border border-slate-200/80 rounded-xl p-3 shadow-xs">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Total Sales</span>
                    <div className="text-lg lg:text-xl font-black text-slate-900 tabular-nums truncate">
                        ₱{totalPackage.toLocaleString()}
                    </div>
                </div>

                <div className="bg-white border border-rose-200/70 rounded-xl p-3 shadow-xs bg-rose-50/20">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-rose-800 block mb-1">Total Balance</span>
                    <div className="text-lg lg:text-xl font-black text-rose-600 tabular-nums truncate">
                        ₱{totalBalance.toLocaleString()}
                    </div>
                </div>

                <div className="bg-white border border-emerald-200/70 rounded-xl p-3 shadow-xs bg-emerald-50/30">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 block mb-1">Total Commission</span>
                    <div className="text-lg lg:text-xl font-black text-emerald-600 tabular-nums truncate">
                        ₱{totalCommission.toLocaleString()}
                    </div>
                </div>
            </div>

            {/* Excel Toolbar & Controls */}
            <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    {/* Search Input */}
                    <div className="relative flex-1 max-w-md">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input
                            type="text"
                            placeholder="Search client, employee, sales consultant, contact..."
                            className="w-full pl-10 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-slate-800 outline-none transition-all"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                        {searchQuery && (
                            <button
                                onClick={() => setSearchQuery('')}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    {/* Toolbar Actions */}
                    <div className="flex flex-wrap items-center gap-2">
                        {/* Refresh Button */}
                        <button
                            onClick={() => fetchData(false)}
                            disabled={loading}
                            title="Refresh data from server"
                            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all border bg-white text-slate-600 border-slate-200 hover:border-slate-400 hover:bg-slate-50 active:scale-95 disabled:opacity-50"
                        >
                            <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin text-slate-800")} />
                            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
                        </button>

                        {/* Hidden Toggle */}
                        <button
                            onClick={() => setShowHidden(v => !v)}
                            className={cn(
                                "flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all border",
                                showHidden
                                    ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                                    : "bg-white text-slate-600 border-slate-200 hover:border-slate-400 hover:bg-slate-50"
                            )}
                        >
                            {showHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                            <span>{showHidden ? 'Showing Hidden' : `Hidden (${leads.filter(l => l.is_hidden).length})`}</span>
                        </button>

                        {/* Stamp Paid Button (Owner only) */}
                        {isOwner && (
                            <button
                                onClick={stampCheckedPaid}
                                disabled={stampableChecked.length === 0}
                                title="Check the Done box of records first, then click to stamp them PAID"
                                className="flex items-center gap-1.5 px-3 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
                            >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Stamp Paid {stampableChecked.length > 0 && `(${stampableChecked.length})`}</span>
                            </button>
                        )}

                        {/* CSV Export Button */}
                        <button
                            onClick={exportToCSV}
                            title="Export spreadsheet to CSV file"
                            className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs active:scale-95"
                        >
                            <Download className="w-3.5 h-3.5" />
                            <span>Export Excel</span>
                        </button>

                        {/* Mobile View Switcher (Visible only on mobile screens) */}
                        <div className="flex md:hidden items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
                            <button
                                onClick={() => setMobileView('cards')}
                                className={cn(
                                    "flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all",
                                    mobileView === 'cards' ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-900"
                                )}
                            >
                                <LayoutGrid className="w-3.5 h-3.5" />
                                <span>Cards</span>
                            </button>
                            <button
                                onClick={() => setMobileView('sheet')}
                                className={cn(
                                    "flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all",
                                    mobileView === 'sheet' ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-900"
                                )}
                            >
                                <FileSpreadsheet className="w-3.5 h-3.5" />
                                <span>Sheet</span>
                            </button>
                        </div>
                    </div>
                </div>

                {/* Filter Tabs / Quick Excel Filter Pills */}
                <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1 hidden sm:inline">Filter:</span>
                        <button
                            onClick={() => setStatusFilter('all')}
                            className={cn(
                                "px-3 py-1 rounded-lg font-bold transition-all whitespace-nowrap text-xs",
                                statusFilter === 'all'
                                    ? "bg-slate-800 text-white shadow-xs"
                                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            )}
                        >
                            All ({leads.filter(l => showHidden ? true : !l.is_hidden).length})
                        </button>
                        <button
                            onClick={() => setStatusFilter('Fully Paid')}
                            className={cn(
                                "px-3 py-1 rounded-lg font-bold transition-all whitespace-nowrap text-xs flex items-center gap-1.5",
                                statusFilter === 'Fully Paid'
                                    ? "bg-emerald-700 text-white shadow-xs"
                                    : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                            )}
                        >
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                            Fully Paid ({leads.filter(l => (showHidden ? true : !l.is_hidden) && l.payment_status === 'Fully Paid').length})
                        </button>
                        <button
                            onClick={() => setStatusFilter('Downpayment Only')}
                            className={cn(
                                "px-3 py-1 rounded-lg font-bold transition-all whitespace-nowrap text-xs flex items-center gap-1.5",
                                statusFilter === 'Downpayment Only'
                                    ? "bg-blue-700 text-white shadow-xs"
                                    : "bg-blue-50 text-blue-800 hover:bg-blue-100"
                            )}
                        >
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                            Downpayment ({leads.filter(l => (showHidden ? true : !l.is_hidden) && (l.payment_status || 'Downpayment Only') === 'Downpayment Only').length})
                        </button>
                        <button
                            onClick={() => setStatusFilter('Cancelled Project')}
                            className={cn(
                                "px-3 py-1 rounded-lg font-bold transition-all whitespace-nowrap text-xs flex items-center gap-1.5",
                                statusFilter === 'Cancelled Project'
                                    ? "bg-rose-700 text-white shadow-xs"
                                    : "bg-rose-50 text-rose-800 hover:bg-rose-100"
                            )}
                        >
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                            Cancelled ({leads.filter(l => (showHidden ? true : !l.is_hidden) && l.payment_status === 'Cancelled Project').length})
                        </button>
                    </div>

                    {/* Desktop Slide Table Controls */}
                    <div className="hidden md:flex items-center gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">Pan Table:</span>
                        <button
                            type="button"
                            onClick={() => slideTable(-1)}
                            title="Slide left"
                            className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-900 hover:text-white transition-all active:scale-95"
                        >
                            <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                            type="button"
                            onClick={() => slideTable(1)}
                            title="Slide right"
                            className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-900 hover:text-white transition-all active:scale-95"
                        >
                            <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                    </div>
                </div>
            </div>

            {/* ============================================================== */}
            {/* MOBILE VIEW (CARD OR SHEET TOGGLE)                            */}
            {/* ============================================================== */}
            <div className="md:hidden">
                {mobileView === 'cards' ? (
                    /* MOBILE CARD VIEW: Clean, high-contrast, touch-optimized */
                    <div className="space-y-3">
                        {loading ? (
                            [1, 2, 3].map(i => (
                                <div key={i} className="h-32 bg-slate-100 rounded-2xl animate-pulse" />
                            ))
                        ) : filteredLeads.length === 0 ? (
                            <div className="py-12 text-center bg-white border border-slate-200 rounded-2xl p-6">
                                <AlertCircle className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                                <p className="text-slate-700 font-bold text-sm">
                                    {searchQuery ? "No matching clients found" : "No records found in Master List"}
                                </p>
                                <p className="text-slate-400 text-xs mt-1 mb-3">Try adjusting search or status filters, or click Reload Data.</p>
                                <button
                                    onClick={() => fetchData(false)}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold"
                                >
                                    <RefreshCw className="w-3.5 h-3.5" />
                                    Reload Data
                                </button>
                            </div>
                        ) : (
                            filteredLeads.map((lead) => {
                                const isExpanded = expandedId === lead.id;
                                const isFullyPaid = lead.payment_status === 'Fully Paid';
                                const isDP = (lead.payment_status || 'Downpayment Only') === 'Downpayment Only';
                                const isCancelled = lead.payment_status === 'Cancelled Project';
                                const isChecked = checkedLeads.has(lead.id);

                                return (
                                    <div
                                        key={lead.id}
                                        className={cn(
                                            "bg-white border rounded-2xl shadow-xs overflow-hidden transition-all",
                                            isFullyPaid ? "border-emerald-200 border-l-4 border-l-emerald-500" :
                                                isDP ? "border-blue-200 border-l-4 border-l-blue-500" :
                                                    isCancelled ? "border-rose-200 border-l-4 border-l-rose-500" :
                                                        "border-slate-200 border-l-4 border-l-slate-400",
                                            lead.is_hidden && "opacity-50 grayscale"
                                        )}
                                    >
                                        {/* Card Header */}
                                        <div className="p-3.5 pb-2">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="flex items-start gap-2.5 flex-1 min-w-0">
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleCheck(lead.id)}
                                                        className={cn(
                                                            "mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-all",
                                                            isChecked
                                                                ? "bg-emerald-600 border-emerald-600 text-white"
                                                                : "border-slate-300 hover:border-slate-500 bg-white"
                                                        )}
                                                        title="Select for stamp"
                                                    >
                                                        {isChecked && <CheckCircle2 className="w-3.5 h-3.5" />}
                                                    </button>
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <h3 className="font-black text-sm text-slate-900 tracking-tight leading-snug truncate">
                                                                {lead.client_name}
                                                            </h3>
                                                            {lead.paid_stamped_at && (
                                                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200">
                                                                    PAID
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="text-xs text-slate-500 font-medium mt-0.5 flex items-center gap-2 flex-wrap">
                                                            <span>Agent: <strong className="text-slate-700 font-semibold">{lead.worker?.name || 'Unknown'}</strong></span>
                                                            <span>·</span>
                                                            <span>{new Date(lead.created_at).toLocaleDateString()}</span>
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Status Pill Badge */}
                                                <div className="shrink-0">
                                                    <span className={cn(
                                                        "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider",
                                                        isFullyPaid ? "bg-emerald-100 text-emerald-800 border border-emerald-300" :
                                                            isDP ? "bg-blue-100 text-blue-800 border border-blue-300" :
                                                                isCancelled ? "bg-rose-100 text-rose-800 border border-rose-300" :
                                                                    "bg-slate-100 text-slate-700 border border-slate-300"
                                                    )}>
                                                        {getStatusIcon(lead.status)}
                                                        {lead.status === 'failed' ? 'Cancelled' : (lead.payment_status || 'Downpayment Only')}
                                                    </span>
                                                </div>
                                            </div>

                                            {/* Stamp Image if applied */}
                                            {lead.paid_stamped_at && (
                                                <div className="flex items-center gap-2 mt-2 px-2 py-1 bg-rose-50/60 rounded-lg border border-rose-100">
                                                    <img
                                                        src="/paid-stamp.jpg"
                                                        alt="Paid Stamp"
                                                        className="w-7 h-7 object-contain mix-blend-multiply pointer-events-none select-none"
                                                    />
                                                    <span className="text-[10px] font-bold text-rose-800 uppercase tracking-wider">
                                                        Paid stamped on {new Date(lead.paid_stamped_at).toLocaleDateString()}
                                                    </span>
                                                </div>
                                            )}
                                        </div>

                                        {/* Excel-style mini metrics grid inside card */}
                                        <div className="px-3.5 py-2">
                                            <div className="grid grid-cols-2 gap-2 bg-slate-50/80 border border-slate-200/80 rounded-xl p-2.5 text-xs">
                                                <div>
                                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">Package</span>
                                                    <span className="font-black text-slate-900 tabular-nums text-sm">
                                                        ₱{Number(lead.deal_value).toLocaleString()}
                                                    </span>
                                                </div>
                                                <div>
                                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">Down Payment</span>
                                                    <span className="font-black text-amber-700 tabular-nums text-sm">
                                                        ₱{Number(lead.down_payment).toLocaleString()}
                                                    </span>
                                                </div>
                                                <div className="border-t border-slate-200/60 pt-1.5">
                                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">Balance</span>
                                                    <span className="font-black text-rose-600 tabular-nums text-sm">
                                                        ₱{Number(getBalance(lead)).toLocaleString()}
                                                    </span>
                                                </div>
                                                <div className="border-t border-slate-200/60 pt-1.5">
                                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">Commission</span>
                                                    <span className="font-black text-emerald-600 tabular-nums text-sm">
                                                        ₱{Number(getCommission(lead)).toLocaleString()}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Expandable Details Drawer */}
                                        {isExpanded && (
                                            <div className="px-3.5 py-2.5 bg-slate-50/50 border-t border-slate-100 text-xs space-y-2">
                                                {lead.contact_info && (
                                                    <div>
                                                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Contact Info</span>
                                                        <span className="text-slate-800 font-medium break-all">{lead.contact_info}</span>
                                                    </div>
                                                )}
                                                <div className="grid grid-cols-2 gap-2 text-xs">
                                                    <div>
                                                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Sales Consultant</span>
                                                        <span className="font-semibold text-slate-800">{lead.webdev?.name || 'Unassigned'}</span>
                                                    </div>
                                                    <div>
                                                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Tip</span>
                                                        <span className="font-bold text-blue-600 tabular-nums">₱{Number(lead.tip || 0).toLocaleString()}</span>
                                                    </div>
                                                    <div>
                                                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Full Payment</span>
                                                        <span className="font-semibold text-slate-800 tabular-nums">₱{Number(lead.full_payment || 0).toLocaleString()}</span>
                                                        {lead.full_payment_date && <span className="text-[10px] text-slate-400 block">{fmtDate(lead.full_payment_date)}</span>}
                                                    </div>
                                                    <div>
                                                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Paid Balance</span>
                                                        <span className="font-semibold text-slate-800 tabular-nums">₱{Number(lead.paid_balance || 0).toLocaleString()}</span>
                                                        {lead.paid_balance_date && <span className="text-[10px] text-slate-400 block">{fmtDate(lead.paid_balance_date)}</span>}
                                                    </div>
                                                </div>

                                                {lead.proof_image_url && (
                                                    <div className="pt-1 flex items-center gap-2">
                                                        <span className="text-[10px] font-bold uppercase text-slate-400">Proof Image:</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => setPreviewImage(lead.proof_image_url!)}
                                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-700 shadow-xs"
                                                        >
                                                            <Eye className="w-3.5 h-3.5 text-slate-500" />
                                                            View Receipt Proof
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {/* Card Actions Footer */}
                                        <div className="px-3.5 py-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                                            <button
                                                type="button"
                                                onClick={() => setExpandedId(isExpanded ? null : lead.id)}
                                                className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1 py-1"
                                            >
                                                <span>{isExpanded ? 'Less details' : 'More details'}</span>
                                                <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", isExpanded && "rotate-180")} />
                                            </button>

                                            <div className="flex items-center gap-1.5">
                                                {lead.status === 'pending' && (
                                                    <button
                                                        onClick={() => openCloseDeal(lead)}
                                                        className="px-3 py-1.5 bg-slate-900 hover:bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg shadow-xs active:scale-95"
                                                    >
                                                        Close
                                                    </button>
                                                )}
                                                <button
                                                    onClick={() => openEdit(lead)}
                                                    title="Edit Record"
                                                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-800 text-xs font-bold hover:bg-slate-100 active:scale-95"
                                                >
                                                    <Pencil className="w-3.5 h-3.5" />
                                                    Edit
                                                </button>
                                                <button
                                                    onClick={() => toggleHideLead(lead)}
                                                    title={lead.is_hidden ? "Unhide" : "Hide Record"}
                                                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 active:scale-95"
                                                >
                                                    {lead.is_hidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                                                </button>
                                                {!lead.paid_stamped_at && (
                                                    <button
                                                        onClick={() => handleDeleteLead(lead.id)}
                                                        title="Delete Record"
                                                        className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 active:scale-95"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                ) : (
                    /* MOBILE SPREADSHEET VIEW: Scrollable table with sticky client name */
                    <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
                        <div className="p-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-xs font-bold text-slate-600">
                            <span>Swipe horizontally to view all columns 👉</span>
                            <span className="text-[10px] text-slate-500 font-medium">({filteredLeads.length} rows)</span>
                        </div>
                        <div ref={mobileSheetRef} className="overflow-x-auto pb-2">
                            <table className="w-full text-left border-collapse min-w-[700px] text-xs">
                                <thead>
                                    <tr className="bg-slate-100 border-b border-slate-300 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                                        <th className="px-2 py-2 border-r border-slate-200 sticky left-0 bg-slate-100 z-10 w-28">Client</th>
                                        <th className="px-2 py-2 border-r border-slate-200">Status</th>
                                        <th className="px-2 py-2 border-r border-slate-200 text-right">Package</th>
                                        <th className="px-2 py-2 border-r border-slate-200 text-right">Downpayment</th>
                                        <th className="px-2 py-2 border-r border-slate-200 text-right">Balance</th>
                                        <th className="px-2 py-2 border-r border-slate-200 text-right">Commission</th>
                                        <th className="px-2 py-2 border-r border-slate-200 text-right">Received</th>
                                        <th className="px-2 py-2 border-r border-slate-200 text-right">To Receive</th>
                                        <th className="px-2 py-2 border-r border-slate-200 text-center">Date Issued</th>
                                        <th className="px-2 py-2 border-r border-slate-200 text-center">Stamp Paid Status</th>
                                        <th className="px-2 py-2 border-r border-slate-200 text-right">Branch Monthly</th>
                                        <th className="px-2 py-2 border-r border-slate-200 text-center">No. of Branch</th>
                                        <th className="px-2 py-2 border-r border-slate-200 text-center">Added Staff</th>
                                        <th className="px-2 py-2 border-r border-slate-200">Employee</th>
                                        <th className="px-2 py-2 border-r border-slate-200">Date</th>
                                        <th className="px-2 py-2 text-center">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                    {filteredLeads.map((lead) => (
                                        <tr
                                            key={lead.id}
                                            className={cn(
                                                "border-b border-slate-200",
                                                lead.payment_status === 'Fully Paid' ? "bg-emerald-50/50" :
                                                    (lead.payment_status || 'Downpayment Only') === 'Downpayment Only' ? "bg-blue-50/30" :
                                                        lead.payment_status === 'Cancelled Project' ? "bg-rose-50/40" : "bg-white"
                                            )}
                                        >
                                            <td className="px-2 py-2 border-r border-slate-200 sticky left-0 bg-inherit font-bold text-slate-900 z-10 truncate max-w-[120px]">
                                                {lead.client_name}
                                            </td>
                                            <td className="px-2 py-2 border-r border-slate-200 whitespace-nowrap">
                                                <span className={cn(
                                                    "px-1.5 py-0.5 rounded text-[9px] font-bold uppercase",
                                                    lead.payment_status === 'Fully Paid' ? "bg-emerald-100 text-emerald-800" :
                                                        (lead.payment_status || 'Downpayment Only') === 'Downpayment Only' ? "bg-blue-100 text-blue-800" :
                                                            lead.payment_status === 'Cancelled Project' ? "bg-rose-100 text-rose-800" : "bg-slate-100 text-slate-700"
                                                )}>
                                                    {lead.payment_status || 'Downpayment Only'}
                                                </span>
                                            </td>
                                            <td className="px-2 py-2 border-r border-slate-200 text-right font-bold tabular-nums">
                                                ₱{Number(lead.deal_value).toLocaleString()}
                                            </td>
                                            <td className="px-2 py-2 border-r border-slate-200 text-right font-bold text-amber-700 tabular-nums">
                                                ₱{Number(lead.down_payment).toLocaleString()}
                                            </td>
                                            <td className="px-2 py-2 border-r border-slate-200 text-right font-bold text-rose-600 tabular-nums">
                                                ₱{Number(getBalance(lead)).toLocaleString()}
                                            </td>
                                            <td className="px-2 py-2 border-r border-slate-200 text-right font-bold text-emerald-700 tabular-nums">
                                                ₱{Number(getCommission(lead)).toLocaleString()}
                                            </td>
                                            <td className="px-2 py-2 border-r border-slate-200 text-right font-bold tabular-nums text-emerald-700">
                                                {lead.payment_status === 'Fully Paid' ? `₱${(lead.paid_stamped_at ? Number(getCommission(lead)) : 0).toLocaleString()}` : '—'}
                                            </td>
                                            <td className="px-2 py-2 border-r border-slate-200 text-right font-bold tabular-nums text-amber-700">
                                                {lead.payment_status === 'Fully Paid' ? `₱${(lead.paid_stamped_at ? 0 : Number(getCommission(lead))).toLocaleString()}` : '—'}
                                            </td>
                                            <td className="px-2 py-2 border-r border-slate-200 text-center whitespace-nowrap text-slate-600 tabular-nums">
                                                {lead.paid_stamped_at ? new Date(lead.paid_stamped_at).toLocaleDateString('en-PH', { month: 'numeric', day: 'numeric' }) : '—'}
                                            </td>
                                            <td className="px-2 py-2 border-r border-slate-200 text-center whitespace-nowrap">
                                                {lead.paid_stamped_at ? (
                                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-emerald-100 text-emerald-800">PAID</span>
                                                ) : lead.payment_status === 'Fully Paid' ? (
                                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-amber-100 text-amber-700">Pending</span>
                                                ) : '—'}
                                            </td>
                                            <td className="px-2 py-2 border-r border-slate-200 text-right font-bold tabular-nums text-slate-700">
                                                ₱{Number(lead.branch_monthly_price || 0).toLocaleString()}
                                            </td>
                                            <td className="px-2 py-2 border-r border-slate-200 text-center font-bold tabular-nums text-slate-700">
                                                {Number(lead.number_of_branch || 0)}
                                            </td>
                                            <td className="px-2 py-2 border-r border-slate-200 text-center font-bold tabular-nums text-slate-700">
                                                {Number(lead.added_staff_accounts || 0)}
                                            </td>
                                            <td className="px-2 py-2 border-r border-slate-200 whitespace-nowrap text-slate-700">
                                                {lead.worker?.name || 'Unknown'}
                                            </td>
                                            <td className="px-2 py-2 border-r border-slate-200 whitespace-nowrap text-slate-600 tabular-nums">
                                                {new Date(lead.created_at).toLocaleDateString()}
                                            </td>
                                            <td className="px-2 py-2 text-center">
                                                <div className="flex items-center justify-center gap-2">
                                                    <button
                                                        onClick={() => openEdit(lead)}
                                                        title="Edit Record"
                                                        className="p-1.5 rounded-md border border-slate-300 bg-white text-slate-700 active:scale-95"
                                                    >
                                                        <Pencil className="w-3.5 h-3.5" />
                                                    </button>
                                                    <button
                                                        onClick={() => (lead.is_hidden ? toggleHideLead(lead) : toggleCheck(lead.id))}
                                                        className={cn(
                                                            "w-5 h-5 rounded border flex items-center justify-center",
                                                            checkedLeads.has(lead.id) ? "bg-emerald-600 border-emerald-600 text-white" : "border-slate-300"
                                                        )}
                                                    >
                                                        {checkedLeads.has(lead.id) && <CheckCircle2 className="w-3 h-3" />}
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
            </div>

            {/* ============================================================== */}
            {/* DESKTOP WEBSITE VIEW: Excel Spreadsheet Grid in Familiar Order */}
            {/* ============================================================== */}
            <div className="hidden md:block bg-white border border-slate-300 rounded-xl overflow-hidden shadow-sm">
                <div
                    ref={tableScrollRef}
                    className="overflow-x-auto scroll-smooth [&::-webkit-scrollbar]:h-2.5 [&::-webkit-scrollbar-track]:bg-slate-100 [&::-webkit-scrollbar-thumb]:bg-slate-400 [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-slate-600"
                >
                    <table className="w-full text-left border-collapse border-spacing-0">
                        {/* Excel Table Header in Familiar Order */}
                        <thead>
                            <tr className="bg-slate-100 text-slate-700 border-b-2 border-slate-300 text-xs font-bold uppercase tracking-wider select-none sticky top-0 z-20">
                                <th className="px-3 py-2.5 border-r border-slate-200">Employee</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 min-w-[180px]">Client</th>
                                <th className="px-3 py-2.5 border-r border-slate-200">Date</th>
                                <th className="px-3 py-2.5 border-r border-slate-200">Sales Consultant</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 text-right">Package</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 text-right">Down Payment</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 text-right">Full Payment</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 text-right">Paid Balance</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 text-right">Tip</th>
                                <th className="px-3 py-2.5 border-r border-slate-200">Status</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 text-right bg-rose-50/40 text-rose-900">Balance</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 text-right bg-emerald-50/40 text-emerald-900">Commission</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 text-right bg-emerald-50/40 text-emerald-900">Received</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 text-right bg-amber-50/60 text-amber-900">To Receive</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 text-center text-slate-700">Date Issued</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 text-center text-slate-700">Stamp Paid Status</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 text-right text-slate-700">Branch Monthly Price</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 text-center text-slate-700">Number of Branch</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 text-center text-slate-700">Added Staff Accounts</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 text-center w-14">Proof</th>
                                <th className="px-3 py-2.5 border-r border-slate-200 text-center w-14">Done</th>
                                <th className="px-3 py-2.5 text-right w-32 sticky right-0 z-10 bg-slate-100 border-l border-slate-200">Actions</th>
                            </tr>
                        </thead>

                        {/* Excel Table Body with Gridlines */}
                        <tbody className="divide-y divide-slate-200 text-xs">
                            {loading ? (
                                [1, 2, 3, 4, 5].map(i => (
                                    <tr key={i} className="animate-pulse">
                                        <td colSpan={22} className="px-4 py-4 bg-slate-50/50">
                                            <div className="h-4 bg-slate-200 rounded-full w-full" />
                                        </td>
                                    </tr>
                                ))
                            ) : filteredLeads.length === 0 ? (
                                <tr>
                                    <td colSpan={22} className="px-6 py-16 text-center bg-white">
                                        <div className="max-w-xs mx-auto space-y-2">
                                            <AlertCircle className="w-8 h-8 text-slate-300 mx-auto" />
                                            <p className="text-slate-800 font-bold text-sm">
                                                {searchQuery ? "No matching clients found" : "Your master list is currently empty"}
                                            </p>
                                            <p className="text-slate-400 text-xs">
                                                {searchQuery ? "Try searching for a different keyword or resetting filters." : "Click below to refresh data from database."}
                                            </p>
                                            <button
                                                onClick={() => fetchData(false)}
                                                className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold shadow-xs hover:bg-black mt-2"
                                            >
                                                <RefreshCw className="w-3.5 h-3.5" />
                                                Reload Data
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                filteredLeads.map((lead) => {
                                    const isChecked = checkedLeads.has(lead.id);
                                    const isFullyPaid = lead.payment_status === 'Fully Paid';
                                    const isDP = (lead.payment_status || 'Downpayment Only') === 'Downpayment Only';
                                    const isCancelled = lead.payment_status === 'Cancelled Project';

                                    return (
                                        <tr
                                            key={lead.id}
                                            className={cn(
                                                "transition-colors group",
                                                /* Soft Excel tints that preserve dark contrast and grid readability */
                                                isFullyPaid
                                                    ? "bg-emerald-50/40 hover:bg-emerald-100/50"
                                                    : isDP
                                                        ? "bg-blue-50/30 hover:bg-blue-100/40"
                                                        : isCancelled
                                                            ? "bg-rose-50/40 hover:bg-rose-100/50"
                                                            : "bg-white hover:bg-slate-50",
                                                lead.is_hidden && "opacity-40 grayscale"
                                            )}
                                        >
                                            {/* 1. Employee */}
                                            <td className="px-3 py-2 border-r border-slate-200 whitespace-nowrap">
                                                <span className="font-bold text-slate-800">
                                                    {lead.worker?.name || 'Unknown'}
                                                </span>
                                            </td>

                                            {/* 2. Client Name & Contact */}
                                            <td className="px-3 py-2 border-r border-slate-200 relative pr-12">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <span className="font-bold text-slate-900 text-[13px]">
                                                        {lead.client_name}
                                                    </span>
                                                    {lead.paid_stamped_at && (
                                                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200">
                                                            PAID
                                                        </span>
                                                    )}
                                                </div>
                                                {lead.contact_info && (
                                                    <div className="text-[11px] text-slate-500 font-normal truncate max-w-[200px]" title={lead.contact_info}>
                                                        {lead.contact_info}
                                                    </div>
                                                )}
                                                {/* Visual Paid Stamp Image Overlay */}
                                                {lead.paid_stamped_at && (
                                                    <img
                                                        src="/paid-stamp.jpg"
                                                        alt="Paid"
                                                        title={`Paid stamped on ${new Date(lead.paid_stamped_at).toLocaleDateString()}`}
                                                        className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 object-contain -rotate-12 pointer-events-none select-none mix-blend-multiply opacity-80"
                                                    />
                                                )}
                                            </td>

                                            {/* 3. Date */}
                                            <td className="px-3 py-2 border-r border-slate-200 whitespace-nowrap">
                                                <div className="font-semibold text-slate-800 tabular-nums">
                                                    {new Date(lead.created_at).toLocaleDateString()}
                                                </div>
                                                <div className="text-[10px] text-slate-400 font-medium uppercase tracking-wider">
                                                    {lead.month || new Date(lead.created_at).toLocaleString('default', { month: 'short' })}
                                                </div>
                                            </td>

                                            {/* 4. Webdev */}
                                            <td className="px-3 py-2 border-r border-slate-200 whitespace-nowrap">
                                                <span className={cn(
                                                    "font-medium",
                                                    lead.webdev?.name ? "text-slate-800" : "text-slate-400 italic"
                                                )}>
                                                    {lead.webdev?.name || 'Unassigned'}
                                                </span>
                                            </td>

                                            {/* 5. Package Value */}
                                            <td className="px-3 py-2 border-r border-slate-200 text-right whitespace-nowrap">
                                                <span className="font-bold text-slate-900 tabular-nums">
                                                    ₱{Number(lead.deal_value).toLocaleString()}
                                                </span>
                                            </td>

                                            {/* 6. Down Payment */}
                                            <td className="px-3 py-2 border-r border-slate-200 text-right whitespace-nowrap">
                                                <span className="font-bold text-amber-700 tabular-nums">
                                                    ₱{Number(lead.down_payment).toLocaleString()}
                                                </span>
                                                {lead.down_payment_date && (
                                                    <span className="block text-[10px] text-slate-400 font-medium">
                                                        {fmtDate(lead.down_payment_date)}
                                                    </span>
                                                )}
                                            </td>

                                            {/* 7. Full Payment */}
                                            <td className="px-3 py-2 border-r border-slate-200 text-right whitespace-nowrap">
                                                <span className="font-semibold text-slate-800 tabular-nums">
                                                    ₱{Number(lead.full_payment || 0).toLocaleString()}
                                                </span>
                                                {lead.full_payment_date && (
                                                    <span className="block text-[10px] text-slate-400 font-medium">
                                                        {fmtDate(lead.full_payment_date)}
                                                    </span>
                                                )}
                                            </td>

                                            {/* 8. Paid Balance */}
                                            <td className="px-3 py-2 border-r border-slate-200 text-right whitespace-nowrap">
                                                <span className="font-semibold text-slate-800 tabular-nums">
                                                    ₱{Number(lead.paid_balance || 0).toLocaleString()}
                                                </span>
                                                {lead.paid_balance_date && (
                                                    <span className="block text-[10px] text-slate-400 font-medium">
                                                        {fmtDate(lead.paid_balance_date)}
                                                    </span>
                                                )}
                                            </td>

                                            {/* 9. Tip */}
                                            <td className="px-3 py-2 border-r border-slate-200 text-right whitespace-nowrap">
                                                <span className="font-semibold text-blue-700 tabular-nums">
                                                    ₱{Number(lead.tip || 0).toLocaleString()}
                                                </span>
                                            </td>

                                            {/* 10. Payment Status Pill */}
                                            <td className="px-3 py-2 border-r border-slate-200 whitespace-nowrap">
                                                <span className={cn(
                                                    "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border shadow-2xs",
                                                    isFullyPaid
                                                        ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                                                        : isDP
                                                            ? "bg-blue-100 text-blue-800 border-blue-300"
                                                            : isCancelled
                                                                ? "bg-rose-100 text-rose-800 border-rose-300"
                                                                : "bg-slate-100 text-slate-700 border-slate-300"
                                                )}>
                                                    {getStatusIcon(lead.status)}
                                                    {lead.status === 'failed' ? 'Cancelled' : (lead.payment_status || 'Downpayment Only')}
                                                </span>
                                            </td>

                                            {/* 11. Balance */}
                                            <td className="px-3 py-2 border-r border-slate-200 text-right whitespace-nowrap bg-rose-50/20">
                                                <span className="font-black text-rose-600 tabular-nums">
                                                    ₱{Number(getBalance(lead)).toLocaleString()}
                                                </span>
                                            </td>

                                            {/* 12. Commission */}
                                            <td className="px-3 py-2 border-r border-slate-200 text-right whitespace-nowrap bg-emerald-50/20">
                                                <span className="font-black text-emerald-700 tabular-nums">
                                                    ₱{Number(getCommission(lead)).toLocaleString()}
                                                </span>
                                            </td>

                                            {/* 12b. Received */}
                                            <td className="px-3 py-2 border-r border-slate-200 text-right whitespace-nowrap bg-emerald-50/20">
                                                <span className={cn("font-black tabular-nums", lead.paid_stamped_at ? "text-emerald-700" : "text-slate-300")}>
                                                    {isFullyPaid ? `₱${(lead.paid_stamped_at ? Number(getCommission(lead)) : 0).toLocaleString()}` : '—'}
                                                </span>
                                            </td>

                                            {/* 12c. To Receive */}
                                            <td className="px-3 py-2 border-r border-slate-200 text-right whitespace-nowrap bg-amber-50/20">
                                                <span className={cn("font-black tabular-nums", !lead.paid_stamped_at && isFullyPaid ? "text-amber-600" : "text-slate-300")}>
                                                    {isFullyPaid ? `₱${(lead.paid_stamped_at ? 0 : Number(getCommission(lead))).toLocaleString()}` : '—'}
                                                </span>
                                            </td>

                                            {/* 12d. Date Issued */}
                                            <td className="px-3 py-2 border-r border-slate-200 text-center whitespace-nowrap text-slate-600 tabular-nums text-[11px]">
                                                {lead.paid_stamped_at
                                                    ? new Date(lead.paid_stamped_at).toLocaleDateString('en-PH', { month: 'numeric', day: 'numeric' })
                                                    : <span className="text-slate-300">—</span>}
                                            </td>

                                            {/* 12e. Stamp Paid Status */}
                                            <td className="px-3 py-2 border-r border-slate-200 text-center whitespace-nowrap">
                                                {lead.paid_stamped_at ? (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300">
                                                        ✓ Released
                                                    </span>
                                                ) : isFullyPaid ? (
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-700 border border-amber-300">
                                                        Pending
                                                    </span>
                                                ) : (
                                                    <span className="text-slate-300 text-[10px]">—</span>
                                                )}
                                            </td>

                                            {/* 12f. Branch Monthly Subscription Price */}
                                            <td className="px-3 py-2 border-r border-slate-200 text-right whitespace-nowrap">
                                                <span className="font-semibold text-slate-800 tabular-nums">
                                                    ₱{Number(lead.branch_monthly_price || 0).toLocaleString()}
                                                </span>
                                            </td>

                                            {/* 12g. Number of Branch */}
                                            <td className="px-3 py-2 border-r border-slate-200 text-center whitespace-nowrap">
                                                <span className="font-bold text-slate-800 tabular-nums">
                                                    {Number(lead.number_of_branch || 0)}
                                                </span>
                                            </td>

                                            {/* 12h. Added Staff Accounts */}
                                            <td className="px-3 py-2 border-r border-slate-200 text-center whitespace-nowrap">
                                                <span className="font-bold text-slate-800 tabular-nums">
                                                    {Number(lead.added_staff_accounts || 0)}
                                                </span>
                                            </td>

                                            {/* 13. Proof Thumbnail */}
                                            <td className="px-2 py-2 border-r border-slate-200 text-center">
                                                {lead.proof_image_url ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => setPreviewImage(lead.proof_image_url!)}
                                                        title="Click to view full receipt proof"
                                                        className="inline-block"
                                                    >
                                                        <img
                                                            src={lead.proof_image_url}
                                                            alt="Receipt Proof"
                                                            className="w-7 h-7 object-cover rounded-md border border-slate-300 hover:scale-125 transition-transform shadow-xs mx-auto cursor-zoom-in"
                                                        />
                                                    </button>
                                                ) : (
                                                    <span className="text-slate-300 select-none">—</span>
                                                )}
                                            </td>

                                            {/* 14. Done Checkbox */}
                                            <td className="px-2.5 py-2 border-r border-slate-200 text-center">
                                                <button
                                                    onClick={() => (lead.is_hidden ? toggleHideLead(lead) : toggleCheck(lead.id))}
                                                    title={lead.is_hidden ? "Restore to Master List" : "Check for stamping"}
                                                    className={cn(
                                                        "w-4 h-4 rounded border flex items-center justify-center transition-all mx-auto active:scale-90",
                                                        isChecked
                                                            ? "bg-emerald-600 border-emerald-600 text-white shadow-xs"
                                                            : "border-slate-300 hover:border-slate-500 bg-white"
                                                    )}
                                                >
                                                    {isChecked && <CheckCircle2 className="w-3.5 h-3.5" />}
                                                </button>
                                            </td>

                                            {/* 15. Row Actions */}
                                            <td className="px-3 py-2 text-right whitespace-nowrap sticky right-0 z-10 bg-white/95 backdrop-blur-sm border-l border-slate-200 shadow-[-4px_0_8px_-6px_rgba(0,0,0,0.25)]">
                                                <div className="flex items-center justify-end gap-1">
                                                    {lead.status === 'pending' && (
                                                        <button
                                                            onClick={() => openCloseDeal(lead)}
                                                            className="px-2.5 py-1 bg-slate-900 hover:bg-black text-white text-[10px] font-bold uppercase tracking-wider rounded-lg shadow-xs active:scale-95"
                                                        >
                                                            Close
                                                        </button>
                                                    )}
                                                    <button
                                                        onClick={() => openEdit(lead)}
                                                        title="Edit Record"
                                                        className="flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-700 text-[10px] font-bold uppercase tracking-wider hover:border-slate-400 hover:text-black transition-colors"
                                                    >
                                                        <Pencil className="w-3 h-3" />
                                                        Edit
                                                    </button>
                                                    <button
                                                        onClick={() => toggleHideLead(lead)}
                                                        title={lead.is_hidden ? "Unhide" : "Hide Record"}
                                                        className="p-1 rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors"
                                                    >
                                                        {lead.is_hidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                                                    </button>
                                                    {!lead.paid_stamped_at && (
                                                        <button
                                                            onClick={() => handleDeleteLead(lead.id)}
                                                            title="Delete Record"
                                                            className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}

                            {/* Excel Spreadsheet Summary / Totals Row */}
                            {filteredLeads.length > 0 && (
                                <tr className="bg-slate-100 font-bold border-t-2 border-b-2 border-slate-400 text-xs text-slate-900 select-none">
                                    <td colSpan={4} className="px-3 py-3 border-r border-slate-300">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs uppercase tracking-wider font-black text-slate-800">
                                                Total ({filteredLeads.length} deals)
                                            </span>
                                            <span className="text-[10px] text-slate-500 font-semibold">
                                                Spreadsheet Sums
                                            </span>
                                        </div>
                                    </td>
                                    {/* Total Package */}
                                    <td className="px-3 py-3 border-r border-slate-300 text-right tabular-nums text-slate-900 font-black">
                                        ₱{totalPackage.toLocaleString()}
                                    </td>
                                    {/* Total Down Payment */}
                                    <td className="px-3 py-3 border-r border-slate-300 text-right tabular-nums text-amber-800 font-black">
                                        ₱{totalDP.toLocaleString()}
                                    </td>
                                    {/* Total Full Payment */}
                                    <td className="px-3 py-3 border-r border-slate-300 text-right tabular-nums text-slate-900 font-black">
                                        ₱{totalFullPayment.toLocaleString()}
                                    </td>
                                    {/* Total Paid Balance */}
                                    <td className="px-3 py-3 border-r border-slate-300 text-right tabular-nums text-slate-900 font-black">
                                        ₱{totalPaidBalance.toLocaleString()}
                                    </td>
                                    {/* Total Tip */}
                                    <td className="px-3 py-3 border-r border-slate-300 text-right tabular-nums text-blue-700 font-black">
                                        ₱{totalTip.toLocaleString()}
                                    </td>
                                    <td className="px-3 py-3 border-r border-slate-300 text-center text-slate-400 font-medium text-[10px]">
                                        —
                                    </td>
                                    {/* Total Deal Balance */}
                                    <td className="px-3 py-3 border-r border-slate-300 text-right tabular-nums text-rose-600 font-black bg-rose-50/50">
                                        ₱{totalBalance.toLocaleString()}
                                    </td>
                                    {/* Total Commission */}
                                    <td className="px-3 py-3 border-r border-slate-300 text-right tabular-nums text-emerald-700 font-black bg-emerald-50/50">
                                        ₱{totalCommission.toLocaleString()}
                                    </td>
                                    {Array.from({ length: 9 }).map((_, i) => (
                                        <td key={i} className="px-3 py-3 border-r border-slate-300"></td>
                                    ))}
                                    <td className="px-3 py-3 sticky right-0 z-10 bg-slate-100 border-l border-slate-300"></td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Receipt Proof Image Zoom Modal */}
            {previewImage && (
                <div
                    className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 cursor-zoom-out animate-in fade-in duration-200"
                    onClick={() => setPreviewImage(null)}
                >
                    <div className="relative max-w-lg w-full bg-white rounded-2xl p-3 shadow-2xl" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">Proof of Payment</span>
                            <button
                                type="button"
                                title="Close"
                                className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors"
                                onClick={() => setPreviewImage(null)}
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <div className="max-h-[75vh] overflow-auto flex items-center justify-center bg-slate-50 rounded-xl p-2">
                            <img
                                src={previewImage}
                                alt="Proof of payment"
                                className="w-auto max-w-full max-h-[70vh] object-contain rounded-lg"
                            />
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
