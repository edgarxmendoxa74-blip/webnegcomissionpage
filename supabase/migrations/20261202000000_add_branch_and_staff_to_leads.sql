-- =========================================================================
-- ADD BRANCH MONTHLY SUBSCRIPTION, NUMBER OF BRANCH, AND ADDED STAFF ACCOUNTS
-- TO LEADS TABLE
-- =========================================================================

ALTER TABLE public.leads
    ADD COLUMN IF NOT EXISTS branch_monthly_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS number_of_branch INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS added_staff_accounts INTEGER NOT NULL DEFAULT 0;
