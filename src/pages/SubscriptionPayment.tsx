import React from 'react';
import { motion } from 'framer-motion';
import { Upload, CheckCircle2, Loader2, ImageIcon, X } from 'lucide-react';
import { LogoMark } from '../components/Logo';
import { compressImageFile } from '../lib/storageUtils';
import { uploadImage } from '../lib/cloudinary';
import {
  BRANCH_MONTHLY_RATE,
  PAYMENT_METHODS,
  createSubscriptionPayment,
} from '../lib/subscriptionPayments';

function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const inputCls =
  'w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 bg-white text-zinc-900 placeholder-zinc-400 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#E8191A]/20 focus:border-[#E8191A] transition-colors';
const labelCls = 'block text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-1.5';

const pesoFmt = (n: number): string =>
  `₱${(Number(n) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const SubscriptionPayment: React.FC = () => {
  const params = React.useMemo(() => new URLSearchParams(window.location.search), []);
  const subscriptionId = params.get('sub') || null;

  const [clientName, setClientName] = React.useState(params.get('name') || '');
  const [businessName, setBusinessName] = React.useState(params.get('biz') || '');
  // Email, package at amount ay nanggagaling na sa link — hindi na ipinapa-fill up sa client.
  const email = params.get('email') || '';
  const packageName = params.get('pkg') || '';
  const amount = params.get('amt') || '';
  const amountValue = Number(String(amount).replace(/[^\d.]/g, '')) || 0;
  const monthlyValue = Number(String(params.get('monthly') || '').replace(/[^\d.]/g, '')) || 0;
  const branchCount = Number(String(params.get('branches') || '').replace(/[^\d]/g, '')) || 0;
  const branchMonthlyValue = branchCount * BRANCH_MONTHLY_RATE;
  const [paymentMethod, setPaymentMethod] = React.useState(PAYMENT_METHODS[0]);
  const [referenceNumber, setReferenceNumber] = React.useState('');
  const [paymentDate, setPaymentDate] = React.useState(() => toISODate(new Date()));
  const [dueDate] = React.useState(params.get('due') || '');
  const [notes, setNotes] = React.useState('');

  const [proofFile, setProofFile] = React.useState<File | null>(null);
  const [proofPreview, setProofPreview] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [submitted, setSubmitted] = React.useState(false);

  const handleFile = (file: File | null) => {
    setError(null);
    if (!file) {
      setProofFile(null);
      setProofPreview(null);
      return;
    }
    if (!file.type.startsWith('image/')) {
      setError('Dapat image (screenshot) ang i-upload.');
      return;
    }
    setProofFile(file);
    const reader = new FileReader();
    reader.onload = () => setProofPreview(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!clientName.trim() || !businessName.trim()) {
      setError('Pakisuyo pong punan ang pangalan at business name.');
      return;
    }
    if (!proofFile) {
      setError('Pakisuyo pong i-upload ang screenshot ng inyong bayad.');
      return;
    }

    setIsSubmitting(true);
    try {
      const compressed = await compressImageFile(proofFile);
      const uploaded = await uploadImage(compressed, 'webnegosyo/subscription_payments');

      await createSubscriptionPayment({
        subscription_id: subscriptionId,
        client_name: clientName.trim(),
        business_name: businessName.trim(),
        email: email.trim(),
        package_name: packageName.trim() || null,
        amount: amountValue,
        payment_method: paymentMethod || null,
        reference_number: referenceNumber.trim() || null,
        payment_date: paymentDate || null,
        proof_url: uploaded.url,
        notes: notes.trim() || null,
      });

      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'May nangyaring error. Subukan ulit.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-zinc-50 text-zinc-900">
      <header className="bg-white border-b border-zinc-100">
        <div className="max-w-2xl mx-auto px-5 py-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <LogoMark className="h-9 w-auto text-ink" />
            <div>
              <p className="text-sm font-black tracking-tight leading-none">WebNegosyo / SmartMenu</p>
              <p className="text-[11px] text-zinc-500 font-semibold">Subscription Payment</p>
            </div>
          </div>
          <img
            src={`${import.meta.env.BASE_URL}smartmenu-logo.jpg`}
            alt="SmartMenu"
            className="h-14 w-auto object-contain shrink-0"
          />
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-5 py-8">
        {submitted ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-2xl border border-zinc-200 p-8 text-center shadow-sm"
          >
            <div className="w-16 h-16 rounded-full bg-emerald-50 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-9 h-9 text-emerald-500" />
            </div>
            <h1 className="text-xl font-black tracking-tight">Salamat, natanggap na namin!</h1>
            <p className="text-sm text-zinc-500 mt-2 max-w-md mx-auto">
              Your payment details and screenshot were submitted successfully. Our team will verify it
              and send you a confirmation email once approved.
            </p>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-2xl border border-zinc-200 p-6 sm:p-8 shadow-sm"
          >
            <h1 className="text-xl font-black tracking-tight">Settle Your Payment</h1>
            <p className="text-sm text-zinc-500 mt-1">
              Punan ang form at i-upload ang screenshot ng inyong bayad para ma-verify agad ng aming team.
            </p>

            {(businessName || dueDate || amountValue > 0) && (
              <div className="mt-5 rounded-xl bg-zinc-50 border border-zinc-100 p-4 text-sm space-y-2">
                <div>
                  {businessName && <p className="font-bold">{businessName}</p>}
                  {packageName && (
                    <p className="text-zinc-500 text-xs mt-0.5">
                      Package: <span className="font-bold text-zinc-700">{packageName}</span>
                    </p>
                  )}
                  {dueDate && (
                    <p className="text-zinc-500 text-xs mt-0.5">Due date: {dueDate}</p>
                  )}
                </div>
                <div className="pt-2 mt-1 border-t border-zinc-200 space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-zinc-500 font-semibold">Monthly Subscription Fee</span>
                    <span className="font-black tabular-nums text-zinc-900">{pesoFmt(monthlyValue)}/mo</span>
                  </div>
                  {branchCount > 0 && (
                    <>
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="text-zinc-500 font-semibold">No. of Branches</span>
                        <span className="font-black tabular-nums text-zinc-900">{branchCount}</span>
                      </div>
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="text-zinc-500 font-semibold">Branch Monthly Fee ({pesoFmt(BRANCH_MONTHLY_RATE)} × {branchCount})</span>
                        <span className="font-black tabular-nums text-zinc-900">{pesoFmt(BRANCH_MONTHLY_RATE)}/branch</span>
                      </div>
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="text-zinc-500 font-semibold">Total Branch Monthly</span>
                        <span className="font-black tabular-nums text-zinc-900">{pesoFmt(branchMonthlyValue)}/mo</span>
                      </div>
                    </>
                  )}
                  <div className="flex items-center justify-between gap-3 text-xs pt-1.5 border-t border-zinc-200">
                    <span className="text-zinc-500 font-semibold">Total Price Subscription</span>
                    <span className="font-black tabular-nums text-[#E8191A]">{pesoFmt(amountValue)}/mo</span>
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Client Name *</label>
                  <input className={inputCls} value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Juan Dela Cruz" />
                </div>
                <div>
                  <label className={labelCls}>Business Name *</label>
                  <input className={inputCls} value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Kainan ni Juan" />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Amount Due (PHP)</label>
                  <div className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 bg-zinc-100 text-zinc-900 text-sm font-black tabular-nums">
                    {pesoFmt(amountValue)}
                  </div>
                  <p className="text-[10px] text-zinc-400 font-semibold mt-1">
                    Awtomatikong naka-set base sa inyong total subscription (monthly + branches).
                  </p>
                </div>
                <div>
                  <label className={labelCls}>Payment Method</label>
                  <select className={inputCls} value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Reference Number</label>
                  <input className={inputCls} value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} placeholder="e.g. 0012 3456 7890" />
                </div>
                <div>
                  <label className={labelCls}>Payment Date</label>
                  <input type="date" className={inputCls} value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
                </div>
              </div>

              <div>
                <label className={labelCls}>Screenshot ng Bayad *</label>
                {proofPreview ? (
                  <div className="relative inline-block">
                    <img src={proofPreview} alt="Payment proof" className="h-40 rounded-xl border border-zinc-200 object-cover" />
                    <button
                      type="button"
                      onClick={() => handleFile(null)}
                      className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-zinc-900 text-white flex items-center justify-center shadow-lg cursor-pointer"
                      aria-label="Remove screenshot"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center gap-2 w-full py-8 rounded-xl border-2 border-dashed border-zinc-200 hover:border-[#E8191A]/40 cursor-pointer transition-colors">
                    <div className="w-11 h-11 rounded-full bg-zinc-50 flex items-center justify-center">
                      <ImageIcon className="w-5 h-5 text-zinc-400" />
                    </div>
                    <span className="text-xs font-bold text-zinc-500">I-tap para mag-upload ng screenshot</span>
                    <span className="text-[10px] text-zinc-400">PNG / JPG • max 10 MB</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleFile(e.target.files?.[0] || null)}
                    />
                  </label>
                )}
              </div>

              <div>
                <label className={labelCls}>Notes (optional)</label>
                <textarea
                  rows={3}
                  className={inputCls}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Karagdagang detalye..."
                />
              </div>

              {error && (
                <div className="rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-xs font-bold text-red-600">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-[#E8191A] text-white font-black tracking-tight hover:brightness-110 transition-all disabled:opacity-60 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Isinusumite...
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    Isumite ang Bayad
                  </>
                )}
              </button>
            </form>
          </motion.div>
        )}

        <p className="text-center text-[11px] text-zinc-400 mt-6">
          WebNegosyo / SmartMenu — Lucena City, Quezon
        </p>
      </main>
    </div>
  );
};
