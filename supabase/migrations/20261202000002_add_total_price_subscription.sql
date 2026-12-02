-- =========================================================================
-- ADD TOTAL PRICE SUBSCRIPTION TO SMARTMENU SUBSCRIPTIONS
-- =========================================================================

ALTER TABLE public.smartmenu_subscriptions
    ADD COLUMN IF NOT EXISTS total_price_subscription NUMERIC(12, 2) NOT NULL DEFAULT 0;
