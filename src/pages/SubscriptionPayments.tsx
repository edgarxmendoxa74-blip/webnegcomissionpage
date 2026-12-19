import React from 'react';
import {
  RefreshCw,
  CheckCircle2,
  XCircle,
  Mail,
  Loader2,
  ImageIcon,
  Copy,
  Check,
  Clock,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getEmailHref } from '../lib/contactLinks';
import {
  type SubscriptionPayment,
  type SubscriptionPaymentStatus,
  SUBSCRIPTION_PAYMENTS_SETUP_SQL,
  fetchSubscriptionPayments,
  approveSubscriptionPayment,
  rejectSubscriptionPayment,
  buildPaymentApprovedEmailContent,
  markCompletionNotified,
} from '../lib/subscriptionPayments';

type Filter = 'all' | SubscriptionPaymentStatus;

const peso = (n: number | string | null | undefined): string =>
  `₱${(Number(n) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const readableDate = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
};

const STATUS_STYLES: Record<SubscriptionPaymentStatus, { label: string; cls: string }> = {
  pending: { label: 'Pending', cls: 'bg-amber-50 text-amber-600 border-amber-100' },
  approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-600 border-emerald-100' },
  rejected: { label: 'Rejected', cls: 'bg-red-50 text-red-600 border-red-100' },
};

export const SubscriptionPayments: React.FC = () => {
  const { profile } = useAuth();
  const approverName = profile?.full_name || profile?.name || profile?.email || 'Owner';

  const [payments, setPayments] = React.useState<SubscriptionPayment[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<Filter>('all');
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [copiedSql, setCopiedSql] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setPayments(await fetchSubscriptionPayments());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load payments.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const counts = React.useMemo(() => ({
    all: payments.length,
    pending: payments.filter((p) => p.status === 'pending').length,
    approved: payments.filter((p) => p.status === 'approved').length,
    rejected: payments.filter((p) => p.status === 'rejected').length,
  }), [payments]);

  const visible = React.useMemo(() => {
    const list = filter === 'all' ? payments : payments.filter((p) => p.status === filter);
    const rank: Record<SubscriptionPaymentStatus, number> = { pending: 0, approved: 1, rejected: 2 };
    return [...list].sort((a, b) => rank[a.status] - rank[b.status]);
  }, [payments, filter]);

  const handleApprove = async (p: SubscriptionPayment) => {
    if (!window.confirm(`I-confirm ang bayad ni ${p.client_name} (${peso(p.amount)})? Mamarkahan itong PAID.`)) return;
    setBusyId(p.id);
    try {
      await approveSubscriptionPayment(p, approverName);
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Hindi na-approve. Subukan ulit.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (p: SubscriptionPayment) => {
    if (!window.confirm(`I-reject ang bayad ni ${p.client_name}?`)) return;
    setBusyId(p.id);
    try {
      await rejectSubscriptionPayment(p, approverName);
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Hindi na-reject. Subukan ulit.');
    } finally {
      setBusyId(null);
    }
  };

  const handleEmailAgain = async (p: SubscriptionPayment) => {
    const { subject, body } = buildPaymentApprovedEmailContent(p);
    const href = getEmailHref(p.email, subject, body);
    if (!href) {
      alert(`Invalid email address: "${p.email}"`);
      return;
    }
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobile) window.location.href = href;
    else window.open(href, '_blank', 'noopener,noreferrer');
    await markCompletionNotified(p.id);
    await load();
  };

  const copySql = async () => {
    try {
      await navigator.clipboard.writeText(SUBSCRIPTION_PAYMENTS_SETUP_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2000);
    } catch { /* ignore */ }
  };

  if (loadError && /does not exist|relation|schema cache/i.test(loadError)) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-sm">
          <h2 className="text-lg font-black tracking-tight">One-time setup needed</h2>
          <p className="text-sm text-zinc-500 mt-1">
            Hindi pa umiiral ang <code className="font-mono text-[#E8191A]">subscription_payments</code> table.
            I-run ito sa Supabase SQL Editor:
          </p>
          <div className="relative mt-4">
            <pre className="bg-zinc-900 text-zinc-100 text-[11px] leading-relaxed rounded-xl p-4 overflow-x-auto">
              {SUBSCRIPTION_PAYMENTS_SETUP_SQL}
            </pre>
            <button
              onClick={copySql}
              className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 text-white text-[11px] font-bold hover:bg-white/20 cursor-pointer"
            >
              {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedSql ? 'Copied' : 'Copy SQL'}
            </button>
          </div>
          <button
            onClick={load}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-black text-white text-xs font-bold cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">Pay Subscription</h1>
          <p className="text-xs text-zinc-500 font-semibold mt-0.5">
            Mga bayad na isinumite ng clients sa /subscription page. I-confirm para ma-approve.
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-zinc-200 text-xs font-bold hover:bg-zinc-50 disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['all', 'pending', 'approved', 'rejected'] as Filter[]).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer capitalize ${
              filter === f
                ? 'bg-black text-white border-black'
                : 'bg-white text-zinc-500 border-zinc-200 hover:border-zinc-300'
            }`}
          >
            {f} ({counts[f]})
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-zinc-400">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : visible.length === 0 ? (
        <div className="text-center py-20">
          <div className="w-16 h-16 rounded-full bg-zinc-100 flex items-center justify-center mx-auto mb-4">
            <Wallet className="w-7 h-7 text-zinc-400" />
          </div>
          <p className="text-sm font-bold text-zinc-500">Wala pang bayad na isinumite.</p>
          <p className="text-xs text-zinc-400 mt-1">
            Lalabas dito ang mga mag-su-submit sa /subscription link.
          </p>
        </div>
      ) : (
        /* ── SHEET VIEW ── */
        <div className="bg-white rounded-2xl border border-zinc-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[1120px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200">
                  <th className="px-4 py-3 text-left text-[10px] font-black uppercase tracking-wider text-zinc-500">Business / Client</th>
                  <th className="px-4 py-3 text-left text-[10px] font-black uppercase tracking-wider text-zinc-500">Contact</th>
                  <th className="px-4 py-3 text-left text-[10px] font-black uppercase tracking-wider text-zinc-500">Package</th>
                  <th className="px-4 py-3 text-right text-[10px] font-black uppercase tracking-wider text-zinc-500">Amount</th>
                  <th className="px-4 py-3 text-left text-[10px] font-black uppercase tracking-wider text-zinc-500">Method</th>
                  <th className="px-4 py-3 text-left text-[10px] font-black uppercase tracking-wider text-zinc-500">Ref #</th>
                  <th className="px-4 py-3 text-left text-[10px] font-black uppercase tracking-wider text-zinc-500">Payment Date</th>
                  <th className="px-4 py-3 text-left text-[10px] font-black uppercase tracking-wider text-zinc-500">Submitted</th>
                  <th className="px-4 py-3 text-center text-[10px] font-black uppercase tracking-wider text-zinc-500">Proof</th>
                  <th className="px-4 py-3 text-center text-[10px] font-black uppercase tracking-wider text-zinc-500">Status</th>
                  <th className="px-4 py-3 text-center text-[10px] font-black uppercase tracking-wider text-zinc-500">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((p) => {
                  const s = STATUS_STYLES[p.status];
                  const rowBg =
                    p.status === 'approved'
                      ? 'bg-emerald-50/70 hover:bg-emerald-100/70'
                      : p.status === 'rejected'
                      ? 'bg-red-50/60 hover:bg-red-100/60'
                      : 'hover:bg-zinc-50';
                  return (
                    <tr key={p.id} className={`border-b border-zinc-100 transition-colors ${rowBg}`}>
                      <td className="px-4 py-3">
                        <p className="font-black text-black text-xs leading-tight">{p.business_name}</p>
                        <p className="text-[11px] font-semibold text-zinc-600 mt-0.5">{p.client_name}</p>
                        {p.notes && (
                          <p className="text-[10px] text-zinc-400 mt-0.5 max-w-[200px] truncate" title={p.notes}>
                            {p.notes}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs text-zinc-700 font-medium truncate max-w-[200px]" title={p.email}>{p.email}</p>
                      </td>
                      <td className="px-4 py-3 text-xs font-bold text-black">{p.package_name || '—'}</td>
                      <td className="px-4 py-3 text-right text-xs font-black text-[#E8191A] whitespace-nowrap">{peso(p.amount)}</td>
                      <td className="px-4 py-3 text-xs font-bold text-zinc-700 whitespace-nowrap">{p.payment_method || '—'}</td>
                      <td className="px-4 py-3 text-xs font-medium text-zinc-600 whitespace-nowrap">{p.reference_number || '—'}</td>
                      <td className="px-4 py-3 text-xs font-bold text-zinc-700 whitespace-nowrap">{readableDate(p.payment_date)}</td>
                      <td className="px-4 py-3 text-xs font-medium text-zinc-500 whitespace-nowrap">{readableDate(p.created_at)}</td>
                      <td className="px-4 py-3 text-center">
                        {p.proof_url ? (
                          <a href={p.proof_url} target="_blank" rel="noopener noreferrer" className="inline-block" title="View screenshot">
                            <img
                              src={p.proof_url}
                              alt="Payment proof"
                              className="w-14 h-14 object-cover rounded-lg border border-zinc-200 mx-auto"
                            />
                          </a>
                        ) : (
                          <span className="text-[11px] text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${s.cls}`}>
                          {s.label}
                        </span>
                        {p.status === 'approved' && (
                          <p className="text-[10px] font-bold text-emerald-900 mt-1 whitespace-nowrap">
                            {p.confirmed_by || '—'}
                          </p>
                        )}
                        {p.completion_notified_at && (
                          <p className="text-[10px] font-semibold text-zinc-400 whitespace-nowrap">
                            emailed {readableDate(p.completion_notified_at)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1.5 whitespace-nowrap">
                          {p.status === 'pending' ? (
                            <>
                              <button
                                onClick={() => handleApprove(p)}
                                disabled={busyId === p.id}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500 text-white text-[10px] font-black uppercase tracking-wider hover:brightness-110 disabled:opacity-60 cursor-pointer"
                              >
                                {busyId === p.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                                Confirm
                              </button>
                              <button
                                onClick={() => handleReject(p)}
                                disabled={busyId === p.id}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 text-zinc-500 text-[10px] font-black uppercase tracking-wider hover:bg-zinc-50 disabled:opacity-60 cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Reject
                              </button>
                            </>
                          ) : p.status === 'approved' ? (
                            <button
                              onClick={() => handleEmailAgain(p)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black text-white text-[10px] font-black uppercase tracking-wider hover:brightness-125 cursor-pointer"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              Email Again
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-zinc-400">
                              <Clock className="w-3.5 h-3.5" />
                              Rejected
                            </span>
                          )}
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

      <p className="text-[11px] text-zinc-400 flex items-center gap-1.5">
        <ImageIcon className="w-3.5 h-3.5" />
        I-tap ang screenshot para palakihin sa bagong tab.
      </p>
    </div>
  );
};
