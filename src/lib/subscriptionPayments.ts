import { supabase } from './supabase';

/**
 * Subscription payment proofs.
 *
 * Clients open the public `/subscription` page (linked from the invoice email),
 * fill up the form and upload a screenshot of their payment. Submissions land
 * here with status 'pending' and reflect in the owner's "Pay Subscription" tab
 * where the owner can confirm/approve them.
 */
export type SubscriptionPaymentStatus = 'pending' | 'approved' | 'rejected';

export interface SubscriptionPayment {
  id: string;
  subscription_id: string | null;
  client_name: string;
  business_name: string;
  email: string;
  package_name: string | null;
  amount: number;
  payment_method: string | null;
  reference_number: string | null;
  payment_date: string | null; // YYYY-MM-DD
  proof_url: string | null;
  notes: string | null;
  status: SubscriptionPaymentStatus;
  confirmed_by: string | null;
  confirmed_at: string | null;
  completion_notified_at: string | null;
  created_at: string;
  updated_at: string;
}

export const PAYMENT_METHODS = ['GCash', 'Maya', 'BDO', 'BPI', 'Bank Transfer', 'Cash'];

export const SUBSCRIPTION_PAYMENTS_SETUP_SQL = `CREATE TABLE IF NOT EXISTS public.subscription_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subscription_id UUID,
    client_name TEXT NOT NULL,
    business_name TEXT NOT NULL,
    email TEXT NOT NULL,
    package_name TEXT,
    amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    payment_method TEXT,
    reference_number TEXT,
    payment_date DATE,
    proof_url TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    confirmed_by TEXT,
    confirmed_at TIMESTAMPTZ,
    completion_notified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.subscription_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public can submit subscription payments" ON public.subscription_payments;
CREATE POLICY "Public can submit subscription payments"
    ON public.subscription_payments FOR INSERT
    WITH CHECK (true);
DROP POLICY IF EXISTS "Authenticated users can view subscription payments" ON public.subscription_payments;
CREATE POLICY "Authenticated users can view subscription payments"
    ON public.subscription_payments FOR SELECT
    USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Authenticated users can update subscription payments" ON public.subscription_payments;
CREATE POLICY "Authenticated users can update subscription payments"
    ON public.subscription_payments FOR UPDATE
    USING (auth.role() = 'authenticated');`;

/** Public URL of the fill-up page, prefilled with the client's invoice details. */
export const buildSubscriptionPaymentLink = (sub: {
  id: string;
  client_name: string;
  business_name: string;
  email?: string | null;
  package_name?: string | null;
  monthly_price?: number | null;
  number_of_branch?: number | null;
  total_branch_monthly_price?: number | null;
  total_price_subscription?: number | null;
  due_date: string;
}): string => {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const url = `${origin}${import.meta.env.BASE_URL}subscription`;
  const monthly = Number(sub.monthly_price) || 0;
  const branchMonthly = Number(sub.total_branch_monthly_price) || 0;
  const total =
    Number(sub.total_price_subscription) > 0
      ? Number(sub.total_price_subscription)
      : monthly + branchMonthly;
  const params = new URLSearchParams({
    sub: sub.id,
    name: sub.client_name || '',
    biz: sub.business_name || '',
    email: sub.email || '',
    pkg: sub.package_name || '',
    amt: String(total),
    monthly: String(monthly),
    branches: String(Number(sub.number_of_branch) || 0),
    branchMonthly: String(branchMonthly),
    due: sub.due_date || '',
  });
  return `${url}?${params.toString()}`;
};

export const createSubscriptionPayment = async (data: {
  subscription_id: string | null;
  client_name: string;
  business_name: string;
  email: string;
  package_name: string | null;
  amount: number;
  payment_method: string | null;
  reference_number: string | null;
  payment_date: string | null;
  proof_url: string | null;
  notes: string | null;
}): Promise<SubscriptionPayment> => {
  const { data: row, error } = await supabase
    .from('subscription_payments')
    .insert([{ ...data, status: 'pending' }])
    .select()
    .single();

  if (error) {
    console.error('Error saving subscription payment:', error);
    throw new Error(error.message);
  }
  return row as SubscriptionPayment;
};

export const fetchSubscriptionPayments = async (): Promise<SubscriptionPayment[]> => {
  const { data, error } = await supabase
    .from('subscription_payments')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return (data || []) as SubscriptionPayment[];
};

export const approveSubscriptionPayment = async (
  payment: SubscriptionPayment,
  approverName: string,
): Promise<void> => {
  const nowIso = new Date().toISOString();

  const { error } = await supabase
    .from('subscription_payments')
    .update({ status: 'approved', confirmed_by: approverName, confirmed_at: nowIso, updated_at: nowIso })
    .eq('id', payment.id);
  if (error) throw new Error(error.message);

  // Reflect the approved payment on the linked subscription.
  if (payment.subscription_id) {
    await supabase
      .from('smartmenu_subscriptions')
      .update({
        payment_status: 'paid',
        payment_method: payment.payment_method,
        reference_number: payment.reference_number,
        paid_at: nowIso,
        confirmed_by: approverName,
        updated_at: nowIso,
      })
      .eq('id', payment.subscription_id);
  }
};

export const rejectSubscriptionPayment = async (
  payment: SubscriptionPayment,
  approverName: string,
): Promise<void> => {
  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from('subscription_payments')
    .update({ status: 'rejected', confirmed_by: approverName, confirmed_at: nowIso, updated_at: nowIso })
    .eq('id', payment.id);
  if (error) throw new Error(error.message);
};

export const markCompletionNotified = async (id: string): Promise<void> => {
  const nowIso = new Date().toISOString();
  await supabase
    .from('subscription_payments')
    .update({ completion_notified_at: nowIso, updated_at: nowIso })
    .eq('id', id);
};

const peso = (n: number | string | null | undefined): string =>
  `₱${(Number(n) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const readableDate = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
};

/** Approval / completion email — sent back to the client after the owner confirms. */
export const buildPaymentApprovedEmailContent = (payment: SubscriptionPayment) => {
  const subject = `Payment Confirmed — SmartMenu Monthly Subscription (${payment.business_name})`;
  const body = [
    `Magandang araw ${payment.client_name},`,
    '',
    `Kinukumpirma po namin na natanggap at na-approve na ang inyong bayad para sa SmartMenu Monthly Subscription ng ${payment.business_name}.`,
    '',
    '=== PAYMENT CONFIRMATION ===',
    `Client Name: ${payment.client_name}`,
    `Business Name: ${payment.business_name}`,
    `Package Availed: ${payment.package_name || '—'}`,
    `Amount Paid: ${peso(payment.amount)}`,
    `Payment Method: ${payment.payment_method || '—'}`,
    `Reference Number: ${payment.reference_number || '—'}`,
    `Payment Date: ${readableDate(payment.payment_date)}`,
    `Status: PAID / APPROVED`,
    '============================',
    '',
    'Maraming salamat po sa inyong bayad at sa patuloy na pagtitiwala sa WebNegosyo / SmartMenu!',
    '',
    'Lubos na gumagalang,',
    'WebNegosyo / SmartMenu Team',
  ].join('\n');

  return { subject, body };
};
