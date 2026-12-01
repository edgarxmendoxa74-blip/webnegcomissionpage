-- =========================================================================
-- CREATE SMARTMENU MONTHLY SUBSCRIPTIONS TABLE
-- Run this in your Supabase SQL Editor if not yet applied.
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.smartmenu_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_name TEXT NOT NULL,
    business_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone_number TEXT NOT NULL,
    package_name TEXT NOT NULL,
    package_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
    monthly_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
    start_date DATE NOT NULL,
    due_date DATE NOT NULL,
    payment_status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'paid'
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

CREATE INDEX IF NOT EXISTS idx_smartmenu_subs_due_date ON public.smartmenu_subscriptions(due_date);
CREATE INDEX IF NOT EXISTS idx_smartmenu_subs_status ON public.smartmenu_subscriptions(payment_status);
CREATE INDEX IF NOT EXISTS idx_smartmenu_subs_business ON public.smartmenu_subscriptions(business_name);

ALTER TABLE public.smartmenu_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can manage smartmenu subscriptions" ON public.smartmenu_subscriptions;
CREATE POLICY "Authenticated users can manage smartmenu subscriptions"
    ON public.smartmenu_subscriptions
    FOR ALL
    USING (auth.role() = 'authenticated')
    WITH CHECK (auth.role() = 'authenticated');

-- Enable realtime updates
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'smartmenu_subscriptions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.smartmenu_subscriptions;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    NULL;
END $$;
