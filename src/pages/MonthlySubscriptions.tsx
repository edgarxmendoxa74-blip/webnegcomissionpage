import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Search,
  Mail,
  Phone,
  CheckCircle2,
  AlertCircle,
  Clock,
  Calendar,
  Building2,
  User,
  Package,
  CreditCard,
  Edit2,
  Trash2,
  X,
  RotateCw,
  Copy,
  Check,
  RefreshCw,
  LayoutGrid,
  List,
  ChevronLeft,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { getEmailHref, getTelHref } from '../lib/contactLinks';
import { BRANCH_MONTHLY_RATE, buildSubscriptionPaymentLink } from '../lib/subscriptionPayments';

export interface SmartMenuSubscription {
  id: string;
  client_name: string;
  business_name: string;
  email: string;
  phone_number: string;
  package_name: string;
  package_price: number;
  monthly_price: number;
  number_of_branch?: number | null;
  total_branch_monthly_price?: number | null;
  total_price_subscription?: number | null;
  start_date: string; // YYYY-MM-DD
  due_date: string;   // YYYY-MM-DD
  payment_status: 'pending' | 'paid';
  payment_method: string | null;
  reference_number: string | null;
  paid_at: string | null;
  confirmed_by: string | null;
  last_notified_at: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

type StatusFilter = 'all' | 'due' | 'paid' | 'upcoming';
type ViewMode = 'grid' | 'sheet';
type InvoiceEmailTemplate = { subject: string; body: string };

export const INVOICE_TEMPLATE_KEY = 'smartmenu_monthly_invoice_email_template';
export const DEFAULT_INVOICE_TEMPLATE: InvoiceEmailTemplate = {
  subject: 'SmartMenu Subscription Invoice - {{business_name}}',
  body: `Dear {{client_name}},

Please find the billing details for your SmartMenu monthly subscription for {{business_name}} below.

SUBSCRIPTION INVOICE
Client: {{client_name}}
Business: {{business_name}}
Package: {{package_name}}
Monthly subscription fee: {{monthly_fee}}
Number of branches: {{branch_count}}
Branch monthly fee: {{branch_fee}} per branch
Total branch monthly fee: {{branch_total}}
Total monthly subscription: {{monthly_total}}
Due date: {{due_date}}

Please complete your payment by the due date to avoid any interruption to your SmartMenu service.

To submit your payment and upload proof of payment, please use the secure link below:
{{payment_link}}

Once submitted, our team will review your payment and contact you if any additional information is needed.

Thank you for choosing SmartMenu. We appreciate your continued business.

Kind regards,
WebNegosyo / SmartMenu Billing Team`,
};

const PAYMENT_CONFIRMATION_TEMPLATE: InvoiceEmailTemplate = {
  subject: 'Payment Received - SmartMenu Subscription for {{business_name}}',
  body: `Dear {{client_name}},

This is to confirm that we have received and verified your payment for the SmartMenu subscription of {{business_name}}.

PAYMENT CONFIRMATION
Package: {{package_name}}
Amount received: {{monthly_total}}
Payment method: {{payment_method}}
Reference number: {{reference_number}}
Date received: {{paid_date}}
Next due date: {{due_date}}

Your payment is complete for this billing cycle. Thank you for choosing SmartMenu.

Kind regards,
WebNegosyo / SmartMenu Billing Team`,
};

const PAYMENT_METHODS = ['GCash', 'Maya', 'BDO', 'BPI', 'Bank Transfer', 'Cash'];

const SETUP_SQL = `CREATE TABLE IF NOT EXISTS public.smartmenu_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_name TEXT NOT NULL,
    business_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone_number TEXT NOT NULL,
    package_name TEXT NOT NULL,
    package_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
    monthly_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
    number_of_branch INTEGER NOT NULL DEFAULT 0,
    total_branch_monthly_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
    total_price_subscription NUMERIC(12, 2) NOT NULL DEFAULT 0,
    start_date DATE NOT NULL,
    due_date DATE NOT NULL,
    payment_status TEXT NOT NULL DEFAULT 'pending',
    payment_method TEXT,
    reference_number TEXT,
    paid_at TIMESTAMPTZ,
    confirmed_by TEXT,
    last_notified_at TIMESTAMPTZ,
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.smartmenu_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can manage smartmenu subscriptions" ON public.smartmenu_subscriptions;
CREATE POLICY "Authenticated users can manage smartmenu subscriptions"
    ON public.smartmenu_subscriptions FOR ALL
    USING (auth.role() = 'authenticated')
    WITH CHECK (auth.role() = 'authenticated');`;

function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

type PlanChoice = 'monthly' | '7months' | 'yearly';

const PLAN_OPTIONS: { value: PlanChoice; label: string; months: number }[] = [
  { value: 'monthly', label: 'Monthly (1 month)', months: 1 },
  { value: '7months', label: '7 Months', months: 7 },
  { value: 'yearly', label: 'Yearly (12 months)', months: 12 },
];

function addMonthsISO(isoDate: string, months: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const next = new Date(year, month + months, day);
  if (next.getMonth() !== (month + months) % 12) next.setDate(0);
  return toISODate(next);
}

function addOneMonthISO(isoDate: string): string {
  return addMonthsISO(isoDate, 1);
}

function getPlanLabel(startIso: string, dueIso: string): string {
  const diffMonths = Math.round(
    (new Date(dueIso).getTime() - new Date(startIso).getTime()) / (1000 * 60 * 60 * 24 * 30)
  );
  if (diffMonths >= 11) return 'Yearly';
  if (diffMonths >= 6) return '7 Months';
  return 'Monthly';
}

function formatReadableDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

function peso(n: number | string | null | undefined): string {
  return `₱${(Number(n) || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getDiffDays(dueIso: string, todayIso: string): number {
  const d1 = new Date(`${todayIso}T00:00:00`).getTime();
  const d2 = new Date(`${dueIso}T00:00:00`).getTime();
  return Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
}

function buildInvoiceEmailContent(sub: SmartMenuSubscription, template: InvoiceEmailTemplate) {
  const branchCount = Number(sub.number_of_branch) || 0;
  const values: Record<string, string> = {
    client_name: sub.client_name,
    business_name: sub.business_name,
    package_name: sub.package_name || 'SmartMenu Monthly Subscription',
    monthly_fee: peso(sub.monthly_price),
    branch_count: String(branchCount),
    branch_fee: peso(BRANCH_MONTHLY_RATE),
    branch_total: peso(branchCount * BRANCH_MONTHLY_RATE),
    monthly_total: peso((Number(sub.monthly_price) || 0) + branchCount * BRANCH_MONTHLY_RATE),
    due_date: formatReadableDate(sub.due_date),
    payment_link: buildSubscriptionPaymentLink(sub),
    payment_method: sub.payment_method || 'N/A',
    reference_number: sub.reference_number || 'N/A',
    paid_date: formatReadableDate(sub.paid_at),
  };
  const render = (text: string) => text.replace(/{{\s*([a-z_]+)\s*}}/gi, (token, key: string) => values[key.toLowerCase()] ?? token);
  return { subject: render(template.subject), body: render(template.body) };
}

const inputCls =
  'w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 bg-white text-zinc-900 placeholder-zinc-400 text-sm sm:text-xs font-bold focus:outline-none focus:ring-2 focus:ring-black/10 focus:border-black transition-colors';
const labelCls =
  'block text-[9px] font-black text-zinc-500 uppercase tracking-widest mb-1.5';

export const MonthlySubscriptions: React.FC = () => {
  const { profile } = useAuth();
  const todayIso = toISODate(new Date());

  const [subs, setSubs] = useState<SmartMenuSubscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [invoiceTemplate, setInvoiceTemplate] = useState<InvoiceEmailTemplate>(DEFAULT_INVOICE_TEMPLATE);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  // Add / Edit Modal
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingSub, setEditingSub] = useState<SmartMenuSubscription | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [clientName, setClientName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [packageName, setPackageName] = useState('');
  const [packagePrice, setPackagePrice] = useState('');
  const [monthlyPrice, setMonthlyPrice] = useState('');
  const [numberOfBranch, setNumberOfBranch] = useState('');
  const [totalBranchMonthlyPrice, setTotalBranchMonthlyPrice] = useState('');
  const [totalPriceSubscription, setTotalPriceSubscription] = useState<string | null>(null);
  const [startDate, setStartDate] = useState(todayIso);
  const [dueDate, setDueDate] = useState(() => addOneMonthISO(todayIso));
  const [plan, setPlan] = useState<PlanChoice>('monthly');
  const [notes, setNotes] = useState('');

  // Confirm Payment Modal
  const [payTarget, setPayTarget] = useState<SmartMenuSubscription | null>(null);
  const [paymentMethod, setPaymentMethod] = useState('GCash');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [isConfirmingPay, setIsConfirmingPay] = useState(false);
  const [payError, setPayError] = useState('');

  const [notifyingId, setNotifyingId] = useState<string | null>(null);

  const fetchSubscriptions = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('smartmenu_subscriptions')
      .select('*')
      .order('due_date', { ascending: true });

    if (error) {
      setLoadError(error.message);
    } else {
      setSubs((data as SmartMenuSubscription[]) || []);
      setLoadError(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchSubscriptions();

    const channel = supabase
      .channel('smartmenu_subscriptions_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'smartmenu_subscriptions' },
        () => {
          fetchSubscriptions();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchSubscriptions]);

  useEffect(() => {
    let active = true;
    const loadTemplate = async () => {
      try {
        const { data } = await supabase.from('system_settings').select('value').eq('key', INVOICE_TEMPLATE_KEY).maybeSingle();
        const saved = data?.value ? (typeof data.value === 'string' ? JSON.parse(data.value) : data.value) : null;
        const local = localStorage.getItem(INVOICE_TEMPLATE_KEY);
        const parsedLocal = local ? JSON.parse(local) : null;
        const next = saved?.subject && saved?.body ? saved : parsedLocal?.subject && parsedLocal?.body ? parsedLocal : DEFAULT_INVOICE_TEMPLATE;
        if (active) {
          setInvoiceTemplate(next);
        }
      } catch {
        try {
          const local = localStorage.getItem(INVOICE_TEMPLATE_KEY);
          const parsed = local ? JSON.parse(local) : null;
          if (active && parsed?.subject && parsed?.body) {
            setInvoiceTemplate(parsed);
          }
        } catch { /* keep default template */ }
      }
    };
    void loadTemplate();
    return () => { active = false; };
  }, []);

  const isDueOrOverdue = (s: SmartMenuSubscription) =>
    s.payment_status !== 'paid' && s.due_date <= todayIso;

  const stats = useMemo(() => {
    const dueList = subs.filter(isDueOrOverdue);
    const paidList = subs.filter((s) => s.payment_status === 'paid');
    const upcomingList = subs.filter((s) => s.payment_status !== 'paid' && s.due_date > todayIso);

    return {
      total: subs.length,
      dueCount: dueList.length,
      dueAmount: dueList.reduce((acc, s) => acc + (Number(s.monthly_price) || 0), 0),
      paidCount: paidList.length,
      paidAmount: paidList.reduce((acc, s) => acc + (Number(s.monthly_price) || 0), 0),
      upcomingCount: upcomingList.length,
    };
  }, [subs, todayIso]);

  const filteredSubs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return subs
      .filter((s) => {
        if (statusFilter === 'due' && !isDueOrOverdue(s)) return false;
        if (statusFilter === 'paid' && s.payment_status !== 'paid') return false;
        if (statusFilter === 'upcoming' && (s.payment_status === 'paid' || s.due_date <= todayIso)) {
          return false;
        }
        if (!q) return true;
        return (
          s.client_name.toLowerCase().includes(q) ||
          s.business_name.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q) ||
          s.phone_number.toLowerCase().includes(q) ||
          s.package_name.toLowerCase().includes(q) ||
          (s.reference_number || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        // Put red (due/overdue) first, then upcoming, then paid
        const rank = (s: SmartMenuSubscription) => {
          if (isDueOrOverdue(s)) return 0;
          if (s.payment_status !== 'paid') return 1;
          return 2;
        };
        const rDiff = rank(a) - rank(b);
        if (rDiff !== 0) return rDiff;
        return a.due_date.localeCompare(b.due_date);
      });
  }, [subs, searchQuery, statusFilter, todayIso]);

  const openAddModal = () => {
    setEditingSub(null);
    setClientName('');
    setBusinessName('');
    setEmail('');
    setPhoneNumber('');
    setPackageName('');
    setPackagePrice('');
    setMonthlyPrice('');
    setNumberOfBranch('');
    setTotalBranchMonthlyPrice('');
    setTotalPriceSubscription(null);
    setStartDate(todayIso);
    setPlan('monthly');
    setDueDate(addOneMonthISO(todayIso));
    setNotes('');
    setFormError('');
    setShowFormModal(true);
  };

  const openEditModal = (sub: SmartMenuSubscription) => {
    setEditingSub(sub);
    setClientName(sub.client_name);
    setBusinessName(sub.business_name);
    setEmail(sub.email);
    setPhoneNumber(sub.phone_number);
    setPackageName(sub.package_name);
    setPackagePrice(String(sub.package_price));
    setMonthlyPrice(String(sub.monthly_price));
    setNumberOfBranch(sub.number_of_branch ? String(sub.number_of_branch) : '');
    setTotalBranchMonthlyPrice(sub.total_branch_monthly_price ? String(sub.total_branch_monthly_price) : '');
    setTotalPriceSubscription(
      sub.total_price_subscription != null && Number(sub.total_price_subscription) > 0
        ? String(sub.total_price_subscription)
        : null,
    );
    setStartDate(sub.start_date);
    setDueDate(sub.due_date);
    // Detect plan from due_date diff
    const startMs = new Date(sub.start_date).getTime();
    const dueMs = new Date(sub.due_date).getTime();
    const diffMonths = Math.round((dueMs - startMs) / (1000 * 60 * 60 * 24 * 30));
    if (diffMonths >= 11) setPlan('yearly');
    else if (diffMonths >= 6) setPlan('7months');
    else setPlan('monthly');
    setNotes(sub.notes || '');
    setFormError('');
    setShowFormModal(true);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessName.trim() || !packageName.trim() || !startDate || !dueDate) {
      setFormError('Pakisuyo punan ang Business Name, Package, at Starting Date.');
      return;
    }
    if (!packageName.trim() || !startDate || !dueDate) {
      setFormError('Pakisuyo punan ang Package, Starting Date, at Due Date.');
      return;
    }

    setIsSaving(true);
    setFormError('');

    const autoTotalSub = (Number(monthlyPrice) || 0) + (Number(totalBranchMonthlyPrice) || 0);
    const effectiveTotalSub =
      totalPriceSubscription !== null && totalPriceSubscription.trim() !== ''
        ? Number(totalPriceSubscription) || 0
        : autoTotalSub;

    const payload = {
      client_name: clientName.trim(),
      business_name: businessName.trim(),
      email: email.trim(),
      phone_number: phoneNumber.trim(),
      package_name: packageName.trim(),
      package_price: Number(packagePrice) || 0,
      monthly_price: Number(monthlyPrice) || 0,
      number_of_branch: Number(numberOfBranch) || 0,
      total_branch_monthly_price: Number(totalBranchMonthlyPrice) || 0,
      total_price_subscription: effectiveTotalSub,
      start_date: startDate,
      due_date: dueDate,
      notes: notes.trim() || null,
      updated_at: new Date().toISOString(),
    };

    if (editingSub) {
      const { error } = await supabase
        .from('smartmenu_subscriptions')
        .update(payload)
        .eq('id', editingSub.id);
      if (error) {
        setFormError(error.message);
        setIsSaving(false);
        return;
      }
    } else {
      const { error } = await supabase.from('smartmenu_subscriptions').insert({
        ...payload,
        payment_status: 'pending',
        created_by: profile?.id || null,
      });
      if (error) {
        setFormError(error.message);
        setIsSaving(false);
        return;
      }
    }

    setIsSaving(false);
    setShowFormModal(false);
    fetchSubscriptions();
  };

  const handleSendInvoiceEmail = async (sub: SmartMenuSubscription) => {
    const isPaid = sub.payment_status === 'paid';
    const { subject, body } = buildInvoiceEmailContent(
      sub,
      isPaid ? PAYMENT_CONFIRMATION_TEMPLATE : invoiceTemplate,
    );
    const href = getEmailHref(sub.email, subject, body);
    if (!href) {
      alert(`Invalid email address para kay ${sub.client_name}: "${sub.email}"`);
      return;
    }

    setNotifyingId(sub.id);
    const isMobileDevice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobileDevice) {
      window.location.href = href;
    } else {
      window.open(href, '_blank', 'noopener,noreferrer');
    }

    // Record notification timestamp
    const nowIso = new Date().toISOString();
    await supabase
      .from('smartmenu_subscriptions')
      .update({ last_notified_at: nowIso, updated_at: nowIso })
      .eq('id', sub.id);

    setSubs((prev) =>
      prev.map((item) => (item.id === sub.id ? { ...item, last_notified_at: nowIso } : item)),
    );
    setNotifyingId(null);
  };

  const openConfirmPayModal = (sub: SmartMenuSubscription) => {
    setPayTarget(sub);
    setPaymentMethod(sub.payment_method || 'GCash');
    setReferenceNumber('');
    setPayError('');
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    if (!paymentMethod.trim()) {
      setPayError('Ilagay ang Payment Method (hal. GCash, Maya, BDO).');
      return;
    }
    if (!referenceNumber.trim()) {
      setPayError('Ilagay ang Reference Number ng bayad.');
      return;
    }

    setIsConfirmingPay(true);
    setPayError('');
    const nowIso = new Date().toISOString();

    const { error } = await supabase
      .from('smartmenu_subscriptions')
      .update({
        payment_status: 'paid',
        payment_method: paymentMethod.trim(),
        reference_number: referenceNumber.trim(),
        paid_at: nowIso,
        confirmed_by: profile?.name || 'Employee',
        updated_at: nowIso,
      })
      .eq('id', payTarget.id);

    setIsConfirmingPay(false);
    if (error) {
      setPayError(error.message);
      return;
    }

    setPayTarget(null);
    fetchSubscriptions();
  };

  const handleRenewNextMonth = async (sub: SmartMenuSubscription) => {
    const nextDue = addOneMonthISO(sub.due_date);
    if (
      !confirm(
        `I-advance ang billing cycle ni ${sub.business_name}?\n\nBagong Due Date: ${formatReadableDate(nextDue)}\nStatus ay babalik sa Pending para sa susunod na buwan.`,
      )
    ) {
      return;
    }

    const { error } = await supabase
      .from('smartmenu_subscriptions')
      .update({
        due_date: nextDue,
        payment_status: 'pending',
        payment_method: null,
        reference_number: null,
        paid_at: null,
        confirmed_by: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', sub.id);

    if (error) {
      alert(`Hindi ma-update: ${error.message}`);
      return;
    }
    fetchSubscriptions();
  };

  const handleDelete = async (sub: SmartMenuSubscription) => {
    if (!confirm(`Sigurado ka bang gusto mong i-delete ang subscription ni ${sub.client_name} (${sub.business_name})?`)) {
      return;
    }
    const { error } = await supabase
      .from('smartmenu_subscriptions')
      .delete()
      .eq('id', sub.id);

    if (error) {
      alert(`Hindi ma-delete: ${error.message}`);
      return;
    }
    setSubs((prev) => prev.filter((item) => item.id !== sub.id));
  };

  const copySetupSql = async () => {
    try {
      await navigator.clipboard.writeText(SETUP_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      alert('Hindi ma-copy. Pakikopya na lang mula sa supabase/migrations/20261201000000_create_smartmenu_subscriptions.sql');
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6 animate-in fade-in duration-500 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="text-[9px] font-black text-zinc-400 uppercase tracking-[0.28em] mb-1">
            SmartMenu Billing
          </p>
          <h1 className="text-xl sm:text-3xl font-black tracking-tight text-black uppercase">
            Monthly Subscription
          </h1>
          <p className="text-[11px] sm:text-xs text-zinc-500 font-medium mt-1">
            I-monitor ang mga SmartMenu clients, due dates, invoice emails, at confirmed payments.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={fetchSubscriptions}
            className="p-2.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-600 transition-colors cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="flex flex-1 sm:flex-none items-center justify-center gap-2 px-4 py-2.5 bg-black hover:bg-zinc-800 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg shadow-black/10 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Client
          </button>
        </div>
      </div>

      {/* Supabase table missing helper */}
      {loadError && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-black text-red-700 uppercase tracking-wider">
                Database Setup Required
              </p>
              <p className="text-xs text-red-600 mt-0.5">
                {loadError} — I-run ang migration file{' '}
                <code className="font-mono bg-red-100 px-1.5 py-0.5 rounded">
                  supabase/migrations/20261201000000_create_smartmenu_subscriptions.sql
                </code>{' '}
                sa Supabase SQL Editor.
              </p>
            </div>
            <button
              type="button"
              onClick={copySetupSql}
              className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[10px] font-black uppercase tracking-wider cursor-pointer"
            >
              {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedSql ? 'Copied!' : 'Copy SQL'}
            </button>
          </div>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
        <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-white border border-zinc-200 shadow-sm">
          <p className="text-[9px] font-black text-zinc-400 uppercase tracking-widest">Total Clients</p>
          <p className="text-2xl font-black text-black mt-1">{stats.total}</p>
          <p className="text-[10px] text-zinc-400 font-bold mt-0.5">SmartMenu Subscribers</p>
        </div>

        <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-red-50 border border-red-200 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-[9px] font-black text-red-600 uppercase tracking-widest">Due / Overdue</p>
            <AlertCircle className="w-4 h-4 text-red-500" />
          </div>
          <p className="text-2xl font-black text-red-700 mt-1">{stats.dueCount}</p>
          <p className="text-[10px] text-red-600 font-bold mt-0.5">{peso(stats.dueAmount)} to collect</p>
        </div>

        <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-emerald-50 border border-emerald-200 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-[9px] font-black text-emerald-700 uppercase tracking-widest">Fully Paid</p>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-emerald-800 mt-1">{stats.paidCount}</p>
          <p className="text-[10px] text-emerald-700 font-bold mt-0.5">{peso(stats.paidAmount)} confirmed</p>
        </div>

        <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-white border border-zinc-200 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-[9px] font-black text-zinc-400 uppercase tracking-widest">Upcoming</p>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black text-black mt-1">{stats.upcomingCount}</p>
          <p className="text-[10px] text-zinc-400 font-bold mt-0.5">Not yet due</p>
        </div>
      </div>

      {/* Search, Filter & Grid/Sheet Toggle */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search client, business, email, phone, package, ref#..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-zinc-200 bg-white text-xs font-bold text-black placeholder-zinc-400 focus:outline-none focus:border-black"
            />
          </div>

          {/* Grid / Sheet toggle */}
          <div className="flex items-center rounded-xl border border-zinc-200 bg-white overflow-hidden shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-black text-white'
                  : 'bg-white text-zinc-500 hover:bg-zinc-50 hover:text-black'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode('sheet')}
              className={`flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'sheet'
                  ? 'bg-black text-white'
                  : 'bg-white text-zinc-500 hover:bg-zinc-50 hover:text-black'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Sheet
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {([
            { id: 'all', label: `All (${subs.length})` },
            { id: 'due', label: `Due / Red (${stats.dueCount})` },
            { id: 'paid', label: `Fully Paid (${stats.paidCount})` },
            { id: 'upcoming', label: `Upcoming (${stats.upcomingCount})` },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-black text-white shadow-sm'
                  : 'bg-white border border-zinc-200 text-zinc-500 hover:text-black'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Client Grid / Sheet View */}
      {loading && subs.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-zinc-200">
          <RefreshCw className="w-6 h-6 animate-spin text-zinc-400 mx-auto mb-2" />
          <p className="text-xs font-bold text-zinc-400 uppercase tracking-widest">
            Loading subscriptions...
          </p>
        </div>
      ) : filteredSubs.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-zinc-200 space-y-3">
          <Package className="w-8 h-8 text-zinc-300 mx-auto" />
          <div>
            <p className="text-sm font-black text-black uppercase">Walang nakitang subscription</p>
            <p className="text-xs text-zinc-400 mt-1">
              Mag-click ng &ldquo;Add Client&rdquo; para ilagay ang mga nag-avail ng SmartMenu.
            </p>
          </div>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3 sm:gap-4">
          {filteredSubs.map((sub) => {
            const isPaid = sub.payment_status === 'paid';
            const isDue = isDueOrOverdue(sub);
            const diffDays = getDiffDays(sub.due_date, todayIso);
            const telHref = getTelHref(sub.phone_number);

            const cardStyle = isPaid
              ? 'bg-emerald-50/90 border-emerald-300 shadow-emerald-100/60'
              : isDue
              ? 'bg-red-50/95 border-red-300 shadow-red-100/70'
              : 'bg-white border-zinc-200';

            return (
              <motion.div
                key={sub.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`min-w-0 rounded-xl sm:rounded-2xl border-2 p-2 sm:p-3 shadow-sm transition-colors space-y-2 sm:space-y-3 ${cardStyle}`}
              >
                {/* Top Row: Business & Status Badge */}
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1.5 sm:gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Building2
                        className={`w-4 h-4 shrink-0 ${
                          isPaid ? 'text-emerald-700' : isDue ? 'text-red-600' : 'text-zinc-700'
                        }`}
                      />
                      <h3 className="text-xs sm:text-sm font-black text-black truncate">
                        {sub.business_name}
                      </h3>
                    </div>
                    <p className="text-[10px] sm:text-xs font-bold text-zinc-600 flex items-center gap-1 mt-1 min-w-0">
                      <User className="w-3 h-3 text-zinc-400 shrink-0" />
                      <span className="truncate">{sub.client_name}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isPaid ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-emerald-600 text-white text-[7px] sm:text-[9px] font-black uppercase tracking-tight">
                        <CheckCircle2 className="w-2.5 h-2.5" />
                        Paid
                      </span>
                    ) : isDue ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-red-600 text-white text-[7px] sm:text-[9px] font-black uppercase tracking-tight">
                        <AlertCircle className="w-2.5 h-2.5" />
                        {diffDays === 0
                          ? 'Due Today'
                          : `Overdue ${Math.abs(diffDays)}d`}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[7px] sm:text-[9px] font-black uppercase tracking-tight">
                        <Clock className="w-2.5 h-2.5" />
                        Due in {diffDays}d
                      </span>
                    )}
                  </div>
                </div>

                {/* Contact Info */}
                <div className="flex flex-col gap-1 text-[9px] sm:text-[11px] font-semibold text-zinc-700 min-w-0">
                  <span className="inline-flex items-center gap-1 min-w-0">
                    <Mail className="w-3 h-3 text-zinc-400 shrink-0" />
                    <span className="truncate">{sub.email}</span>
                  </span>
                  {telHref ? (
                    <a
                      href={telHref}
                      className="inline-flex items-center gap-1 hover:underline text-zinc-800 min-w-0"
                    >
                      <Phone className="w-3 h-3 text-zinc-400 shrink-0" />
                      <span className="truncate">{sub.phone_number}</span>
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="w-3 h-3 text-zinc-400 shrink-0" />
                      <span className="truncate">{sub.phone_number}</span>
                    </span>
                  )}
                </div>

                {/* Package & Pricing Grid */}
                <div className="grid grid-cols-2 gap-x-1.5 gap-y-2 p-2 rounded-lg bg-white/80 border border-black/5">
                  <div>
                    <p className="text-[7px] sm:text-[8px] font-black text-zinc-400 uppercase tracking-wide">Package</p>
                    <p className="text-[10px] sm:text-xs font-black text-black mt-0.5 truncate" title={sub.package_name}>
                      {sub.package_name}
                    </p>
                  </div>
                  <div>
                    <p className="text-[7px] sm:text-[8px] font-black text-zinc-400 uppercase tracking-wide">Pkg Price</p>
                    <p className="text-[10px] sm:text-xs font-black text-black mt-0.5">{peso(sub.package_price)}</p>
                  </div>
                  <div>
                    <p className="text-[7px] sm:text-[8px] font-black text-zinc-400 uppercase tracking-wide">Monthly</p>
                    <p className="text-[10px] sm:text-xs font-black text-[#E8191A] mt-0.5">{peso(sub.monthly_price)}/mo</p>
                  </div>
                  <div>
                    <p className="text-[7px] sm:text-[8px] font-black text-zinc-400 uppercase tracking-wide">Branches</p>
                    <p className="text-[10px] sm:text-xs font-black text-black mt-0.5">{Number(sub.number_of_branch || 0)}</p>
                  </div>
                  <div>
                    <p className="text-[7px] sm:text-[8px] font-black text-zinc-400 uppercase tracking-wide">Branch Fee</p>
                    <p className="text-[10px] sm:text-xs font-black text-[#E8191A] mt-0.5">{peso(sub.total_branch_monthly_price || 0)}/mo</p>
                  </div>
                  <div>
                    <p className="text-[7px] sm:text-[8px] font-black text-zinc-400 uppercase tracking-wide">Total / mo</p>
                    <p className="text-[10px] sm:text-xs font-black text-black mt-0.5">
                      {peso(sub.total_price_subscription ?? ((Number(sub.monthly_price) || 0) + (Number(sub.total_branch_monthly_price) || 0)))}/mo
                    </p>
                  </div>
                  <div>
                    <p className="text-[7px] sm:text-[8px] font-black text-zinc-400 uppercase tracking-wide">Plan</p>
                    <p className="text-[10px] sm:text-xs font-black text-black mt-0.5">{getPlanLabel(sub.start_date, sub.due_date)}</p>
                  </div>
                  <div>
                    <p className="text-[7px] sm:text-[8px] font-black text-zinc-400 uppercase tracking-wide">Due Date</p>
                    <p
                      className={`text-[10px] sm:text-xs font-black mt-0.5 ${
                        isPaid ? 'text-emerald-700' : isDue ? 'text-red-600' : 'text-black'
                      }`}
                    >
                      {formatReadableDate(sub.due_date)}
                    </p>
                  </div>
                </div>

                {/* Start date & notification meta */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold text-zinc-500">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    Started: {formatReadableDate(sub.start_date)}
                  </span>
                  {sub.last_notified_at && (
                    <span className="text-zinc-500">
                      Last emailed: {new Date(sub.last_notified_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  )}
                </div>

                {/* Paid Confirmation Details (shown when Green / Paid) */}
                {isPaid && (
                  <div className="p-3 rounded-xl bg-emerald-100/80 border border-emerald-300 text-xs space-y-1">
                    <p className="text-[9px] font-black text-emerald-800 uppercase tracking-widest">
                      Payment Confirmed
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-emerald-950 font-bold">
                      <span>Method: {sub.payment_method || '—'}</span>
                      <span>Ref #: {sub.reference_number || '—'}</span>
                    </div>
                    <p className="text-[10px] text-emerald-800 font-semibold">
                      Confirmed by {sub.confirmed_by || 'Staff'}
                      {sub.paid_at ? ` · ${new Date(sub.paid_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}
                    </p>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {/* Send an invoice while pending, or a payment confirmation once paid. */}
                  <button
                    type="button"
                    disabled={notifyingId === sub.id}
                    onClick={() => handleSendInvoiceEmail(sub)}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                      isDue
                        ? 'bg-red-600 hover:bg-red-700 text-white shadow-sm'
                        : 'bg-zinc-900 hover:bg-black text-white'
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    {isPaid ? 'Send Payment Confirmation' : 'Send Email Invoice'}
                  </button>

                  {/* Confirm Payment OR Renew Next Month */}
                  {!isPaid ? (
                    <button
                      type="button"
                      onClick={() => openConfirmPayModal(sub)}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black uppercase tracking-wider shadow-sm transition-all cursor-pointer"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      Confirm Payment
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleRenewNextMonth(sub)}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-emerald-400 hover:bg-emerald-100 text-emerald-800 text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      Next Month
                    </button>
                  )}

                  <div className="ml-auto flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(sub)}
                      className="p-2 rounded-xl bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-600 transition-colors cursor-pointer"
                      title="Edit"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(sub)}
                      className="p-2 rounded-xl bg-white border border-zinc-200 hover:bg-red-50 hover:border-red-200 text-red-500 transition-colors cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      ) : (
        /* ── SHEET VIEW ── */
        <div className="bg-white rounded-2xl border border-zinc-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[1040px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200">
                  <th className="px-4 py-3 text-left text-[10px] font-black uppercase tracking-wider text-zinc-500">Business / Client</th>
                  <th className="px-4 py-3 text-left text-[10px] font-black uppercase tracking-wider text-zinc-500">Contact</th>
                  <th className="px-4 py-3 text-left text-[10px] font-black uppercase tracking-wider text-zinc-500">Package</th>
                  <th className="px-4 py-3 text-right text-[10px] font-black uppercase tracking-wider text-zinc-500">Pkg Price</th>
                  <th className="px-4 py-3 text-right text-[10px] font-black uppercase tracking-wider text-zinc-500">Monthly</th>
                  <th className="px-4 py-3 text-center text-[10px] font-black uppercase tracking-wider text-zinc-500">No. of Branch</th>
                  <th className="px-4 py-3 text-right text-[10px] font-black uppercase tracking-wider text-zinc-500">Total Branch Monthly</th>
                  <th className="px-4 py-3 text-right text-[10px] font-black uppercase tracking-wider text-zinc-500">Total Price Sub</th>
                  <th className="px-4 py-3 text-left text-[10px] font-black uppercase tracking-wider text-zinc-500">Dates</th>
                  <th className="px-4 py-3 text-center text-[10px] font-black uppercase tracking-wider text-zinc-500">Status / Payment</th>
                  <th className="px-4 py-3 text-center text-[10px] font-black uppercase tracking-wider text-zinc-500">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredSubs.map((sub) => {
                  const isPaid = sub.payment_status === 'paid';
                  const isDue = isDueOrOverdue(sub);
                  const diffDays = getDiffDays(sub.due_date, todayIso);
                  const telHref = getTelHref(sub.phone_number);

                  const rowBg = isPaid
                    ? 'bg-emerald-50/80 hover:bg-emerald-100/70'
                    : isDue
                    ? 'bg-red-50/85 hover:bg-red-100/70'
                    : 'hover:bg-zinc-50';

                  return (
                    <tr
                      key={sub.id}
                      className={`border-b border-zinc-100 transition-colors ${rowBg}`}
                    >
                      <td className="px-4 py-3">
                        <p className="font-black text-black text-xs leading-tight">{sub.business_name}</p>
                        <p className="text-[11px] font-semibold text-zinc-600 mt-0.5">{sub.client_name}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs text-zinc-700 font-medium truncate max-w-[180px]">{sub.email}</p>
                        {telHref ? (
                          <a href={telHref} className="text-[11px] font-bold text-zinc-600 hover:underline">
                            {sub.phone_number}
                          </a>
                        ) : (
                          <p className="text-[11px] text-zinc-500">{sub.phone_number}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-bold text-black">{sub.package_name}</td>
                      <td className="px-4 py-3 text-right text-xs font-bold text-zinc-700 whitespace-nowrap">
                        {peso(sub.package_price)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-black text-[#E8191A] whitespace-nowrap">
                        {peso(sub.monthly_price)}
                      </td>
                      <td className="px-4 py-3 text-center text-xs font-bold text-black whitespace-nowrap">
                        {Number(sub.number_of_branch || 0)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-black text-[#E8191A] whitespace-nowrap">
                        {peso(sub.total_branch_monthly_price || 0)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-black text-black whitespace-nowrap">
                        {peso(sub.total_price_subscription ?? ((Number(sub.monthly_price) || 0) + (Number(sub.total_branch_monthly_price) || 0)))}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="text-[10px] font-bold text-zinc-500">
                          Start: {formatReadableDate(sub.start_date)}
                        </p>
                        <p
                          className={`text-xs font-black mt-0.5 ${
                            isPaid ? 'text-emerald-700' : isDue ? 'text-red-600' : 'text-black'
                          }`}
                        >
                          Due: {formatReadableDate(sub.due_date)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {isPaid ? (
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black uppercase tracking-wider">
                              <CheckCircle2 className="w-3 h-3" />
                              Fully Paid
                            </span>
                            <span className="text-[10px] font-bold text-emerald-900">
                              {sub.payment_method} · #{sub.reference_number}
                            </span>
                          </div>
                        ) : isDue ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-600 text-white text-[10px] font-black uppercase tracking-wider">
                            <AlertCircle className="w-3 h-3" />
                            {diffDays === 0 ? 'Due Today' : `Overdue ${Math.abs(diffDays)}d`}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black uppercase tracking-wider">
                            <Clock className="w-3 h-3" />
                            Due in {diffDays}d
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={notifyingId === sub.id}
                            onClick={() => handleSendInvoiceEmail(sub)}
                            title={isPaid ? 'Send Payment Confirmation' : 'Send Email Invoice'}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer ${
                              isDue
                                ? 'bg-red-600 hover:bg-red-700 text-white'
                                : 'bg-zinc-900 hover:bg-black text-white'
                            }`}
                          >
                            <Mail className="w-3 h-3" />
                            Email
                          </button>

                          {!isPaid ? (
                            <button
                              type="button"
                              onClick={() => openConfirmPayModal(sub)}
                              title="Confirm Payment"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase tracking-wider cursor-pointer"
                            >
                              <CreditCard className="w-3 h-3" />
                              Pay
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleRenewNextMonth(sub)}
                              title="Advance to Next Month"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-emerald-400 hover:bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase tracking-wider cursor-pointer"
                            >
                              <RotateCw className="w-3 h-3" />
                              Next
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => openEditModal(sub)}
                            className="p-1.5 rounded-lg bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-600 cursor-pointer"
                            title="Edit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(sub)}
                            className="p-1.5 rounded-lg bg-white border border-zinc-200 hover:bg-red-50 hover:border-red-200 text-red-500 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─── Add / Edit Client — full next-page slide-in ─────────────────── */}
      {/* ─── Add / Edit Client — full next-page slide-in ─────────────────── */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showFormModal && (
              <motion.div
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', damping: 30, stiffness: 320 }}
                className="fixed inset-0 z-[9999] bg-white flex flex-col"
              >
                {/* Header */}
                <div
                  className="flex items-center gap-3 px-4 shrink-0 border-b border-zinc-100 bg-white"
                  style={{ paddingTop: 'calc(0.75rem + env(safe-area-inset-top))', paddingBottom: '0.75rem' }}
                >
                  <button
                    type="button"
                    onClick={() => setShowFormModal(false)}
                    className="w-9 h-9 rounded-xl border border-zinc-200 flex items-center justify-center text-zinc-600 hover:text-black active:scale-95 transition-all shrink-0"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-sm font-black tracking-tighter uppercase text-black truncate">
                      {editingSub ? 'Edit Subscription' : 'Add Subscription'}
                    </h2>
                    <p className="text-[9px] text-zinc-400 font-bold uppercase tracking-widest truncate">
                      SmartMenu Monthly Client
                    </p>
                  </div>
                </div>

                {/* Scrollable Form Body */}
                <form
                  id="subscription-client-form"
                  onSubmit={handleSaveClient}
                  className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6 py-5 space-y-4"
                >
                  {formError && (
                    <p className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-600">
                      {formError}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className={labelCls}>Client Name <span className="text-zinc-300 font-medium normal-case tracking-normal">(optional)</span></label>
                      <input type="text" value={clientName} onChange={(e) => setClientName(e.target.value)}
                        placeholder="Juan Dela Cruz" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Business Name *</label>
                      <input type="text" value={businessName} onChange={(e) => setBusinessName(e.target.value)}
                        placeholder="Kusina ni Juan" className={inputCls} required />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className={labelCls}>Email <span className="text-zinc-300 font-medium normal-case tracking-normal">(optional)</span></label>
                      <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                        placeholder="client@email.com" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Phone Number <span className="text-zinc-300 font-medium normal-case tracking-normal">(optional)</span></label>
                      <input type="tel" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)}
                        placeholder="0917 123 4567" className={inputCls} />
                    </div>
                  </div>

                  <div>
                    <label className={labelCls}>Package Availed *</label>
                    <input type="text" value={packageName} onChange={(e) => setPackageName(e.target.value)}
                      placeholder="Ilagay ang package na in-avail" className={inputCls} required />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className={labelCls}>Package Price (PHP) *</label>
                      <input type="number" min="0" step="0.01" value={packagePrice}
                        onChange={(e) => setPackagePrice(e.target.value)} placeholder="5499" className={inputCls} required />
                    </div>
                    <div>
                      <label className={labelCls}>Monthly Price (PHP) *</label>
                      <input type="number" min="0" step="0.01" value={monthlyPrice}
                        onChange={(e) => setMonthlyPrice(e.target.value)} placeholder="999" className={inputCls} required />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className={labelCls}>Number of Branch</label>
                      <input type="number" min="0" step="1" value={numberOfBranch}
                        onChange={(e) => setNumberOfBranch(e.target.value)} placeholder="0" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Total Branch Monthly Price (PHP)</label>
                      <input type="number" min="0" step="0.01" value={totalBranchMonthlyPrice}
                        onChange={(e) => setTotalBranchMonthlyPrice(e.target.value)} placeholder="0" className={inputCls} />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className={`${labelCls} mb-0`}>Total Price Subscription (PHP)</label>
                      {totalPriceSubscription !== null && (
                        <button
                          type="button"
                          onClick={() => setTotalPriceSubscription(null)}
                          className="text-[10px] font-black text-[#E8191A] hover:underline uppercase tracking-wider cursor-pointer"
                        >
                          Auto ({peso((Number(monthlyPrice) || 0) + (Number(totalBranchMonthlyPrice) || 0))})
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={
                        totalPriceSubscription !== null
                          ? totalPriceSubscription
                          : String((Number(monthlyPrice) || 0) + (Number(totalBranchMonthlyPrice) || 0))
                      }
                      onChange={(e) => setTotalPriceSubscription(e.target.value)}
                      placeholder="0"
                      className={`${inputCls} font-black`}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className={labelCls}>Starting Date *</label>
                      <input type="date" value={startDate}
                        onChange={(e) => {
                          const val = e.target.value;
                          setStartDate(val);
                          if (val) {
                            const opt = PLAN_OPTIONS.find(p => p.value === plan)!;
                            setDueDate(addMonthsISO(val, opt.months));
                          }
                        }}
                        className={inputCls} required />
                    </div>
                    <div>
                      <label className={labelCls}>Subscription Plan *</label>
                      <div className="grid grid-cols-1 gap-2">
                        {PLAN_OPTIONS.map(opt => (
                          <button key={opt.value} type="button"
                            onClick={() => { setPlan(opt.value); if (startDate) setDueDate(addMonthsISO(startDate, opt.months)); }}
                            className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-bold transition-all ${
                              plan === opt.value ? 'bg-black text-white border-black shadow-sm' : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-zinc-400'
                            }`}
                          >
                            <span>{opt.label}</span>
                            {plan === opt.value && (
                              <span className="text-[9px] font-black text-zinc-300 uppercase tracking-widest">
                                Due: {formatReadableDate(dueDate)}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className={labelCls}>Notes (Optional)</label>
                    <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)}
                      placeholder="Additional notes..." className={inputCls} />
                  </div>
                </form>

                {/* Sticky footer */}
                <div className="flex items-center gap-3 px-4 sm:px-6 py-3 border-t border-zinc-100 bg-white shrink-0"
                  style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}>
                  <button type="button" onClick={() => setShowFormModal(false)}
                    className="flex-1 py-3 rounded-2xl border border-zinc-200 bg-white text-sm font-bold text-zinc-600 hover:bg-zinc-50 cursor-pointer active:scale-95 transition-all">
                    Cancel
                  </button>
                  <button type="submit" form="subscription-client-form" disabled={isSaving}
                    className="flex-[2] py-3 rounded-2xl bg-black hover:bg-zinc-800 disabled:opacity-50 text-white text-sm font-black uppercase tracking-wider cursor-pointer shadow-sm active:scale-95 transition-all">
                    {isSaving ? 'Saving...' : editingSub ? 'Save Changes' : 'Save Client'}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}

      {/* ─── Confirm Payment Modal ───────────────────────────────────────── */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {payTarget && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
                onClick={() => setPayTarget(null)}
              >
                <motion.div
                  initial={{ y: 24, scale: 0.98, opacity: 0 }}
                  animate={{ y: 0, scale: 1, opacity: 1 }}
                  exit={{ y: 24, scale: 0.98, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  onClick={(e) => e.stopPropagation()}
                  className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-md max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl border border-zinc-200"
                >
                  {/* Mobile drag indicator */}
                  <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
                    <div className="w-10 h-1 rounded-full bg-zinc-300" />
                  </div>

                  {/* Sticky Modal Header */}
                  <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-3.5 sm:py-4 border-b border-zinc-100 shrink-0 bg-white">
                    <div className="min-w-0">
                      <h2 className="text-base sm:text-lg font-black text-black uppercase tracking-tight">
                        Confirm Payment
                      </h2>
                      <p className="text-xs text-zinc-500 font-semibold truncate">
                        {payTarget.business_name} · {peso(payTarget.monthly_price)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPayTarget(null)}
                      className="p-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-600 transition-colors cursor-pointer shrink-0"
                      aria-label="Close modal"
                    >
                      <X className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                  </div>

                  {/* Scrollable Body */}
                  <form
                    id="subscription-pay-form"
                    onSubmit={handleConfirmPayment}
                    className="flex-1 overflow-y-auto overscroll-contain px-5 sm:px-6 py-4 space-y-4"
                  >
                    {payError && (
                      <p className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-600">
                        {payError}
                      </p>
                    )}

                    <div>
                      <label className={labelCls}>Payment Method *</label>
                      <div className="flex flex-wrap gap-1.5 mb-2.5">
                        {PAYMENT_METHODS.map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setPaymentMethod(m)}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                              paymentMethod === m
                                ? 'bg-emerald-600 text-white'
                                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        placeholder="e.g., GCash, Maya, BDO, BPI..."
                        className={inputCls}
                        required
                      />
                    </div>

                    <div>
                      <label className={labelCls}>Reference Number *</label>
                      <input
                        type="text"
                        value={referenceNumber}
                        onChange={(e) => setReferenceNumber(e.target.value)}
                        placeholder="Ilagay ang Reference / Transaction #"
                        className={inputCls}
                        required
                        autoFocus
                      />
                    </div>
                  </form>

                  {/* Sticky Footer */}
                  <div className="flex items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-zinc-100 bg-zinc-50/90 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
                    <button
                      type="button"
                      onClick={() => setPayTarget(null)}
                      className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-zinc-200 bg-white text-xs font-bold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      form="subscription-pay-form"
                      disabled={isConfirmingPay}
                      className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider cursor-pointer shadow-sm"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {isConfirmingPay ? 'Confirming...' : 'Confirm Fully Paid'}
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
};

