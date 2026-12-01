-- Group chat messages between owner and all employees
CREATE TABLE IF NOT EXISTS public.chat_messages (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    sender_id   uuid NOT NULL REFERENCES public.workers(id) ON DELETE CASCADE,
    content     text,
    file_url    text,
    file_name   text,
    file_type   text,
    created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- All authenticated workers can read messages
CREATE POLICY "Workers read chat" ON public.chat_messages
    FOR SELECT USING (
        EXISTS (SELECT 1 FROM public.workers WHERE user_id = auth.uid())
    );

-- Workers can only insert their own messages
CREATE POLICY "Workers insert own chat" ON public.chat_messages
    FOR INSERT WITH CHECK (
        EXISTS (SELECT 1 FROM public.workers WHERE id = sender_id AND user_id = auth.uid())
    );

-- Workers can delete their own messages; owner can delete any
CREATE POLICY "Workers delete own chat" ON public.chat_messages
    FOR DELETE USING (
        EXISTS (SELECT 1 FROM public.workers WHERE id = sender_id AND user_id = auth.uid())
        OR
        EXISTS (SELECT 1 FROM public.workers WHERE user_id = auth.uid() AND is_owner = true)
    );

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
