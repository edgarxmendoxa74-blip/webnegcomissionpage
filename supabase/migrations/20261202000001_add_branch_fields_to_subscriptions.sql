-- =========================================================================
-- ADD NUMBER OF BRANCH AND TOTAL BRANCH MONTHLY PRICE TO SMARTMENU SUBSCRIPTIONS
-- =========================================================================

ALTER TABLE public.smartmenu_subscriptions
    ADD COLUMN IF NOT EXISTS number_of_branch INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS total_branch_monthly_price NUMERIC(12, 2) NOT NULL DEFAULT 0;
