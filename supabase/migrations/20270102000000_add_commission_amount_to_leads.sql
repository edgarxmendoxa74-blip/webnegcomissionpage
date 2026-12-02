-- Manual commission override used by the Master List (Close Deal / Edit Record).
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS commission_amount NUMERIC(12, 2);
