CREATE TABLE public.user_blocks (
  blocker_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT user_blocks_not_self CHECK (blocker_id <> blocked_id)
);
CREATE INDEX user_blocks_blocked_id_idx ON public.user_blocks (blocked_id);
GRANT SELECT, INSERT, DELETE ON public.user_blocks TO authenticated;
GRANT ALL ON public.user_blocks TO service_role;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "users read own blocks" ON public.user_blocks FOR SELECT TO authenticated
  USING (blocker_id = (SELECT auth.uid()));
CREATE POLICY "users add own blocks" ON public.user_blocks FOR INSERT TO authenticated
  WITH CHECK (
    blocker_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = blocked_id)
  );
CREATE POLICY "users remove own blocks" ON public.user_blocks FOR DELETE TO authenticated
  USING (blocker_id = (SELECT auth.uid()));

CREATE TABLE public.content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reported_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  message_group_id uuid,
  reason text NOT NULL CONSTRAINT content_reports_reason CHECK (reason IN ('spam', 'harassment', 'illegal', 'other')),
  note text CONSTRAINT content_reports_note_length CHECK (note IS NULL OR char_length(note) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  handled_at timestamptz,
  handled_note text
);
CREATE INDEX content_reports_reporter_id_idx ON public.content_reports (reporter_id);
CREATE INDEX content_reports_reported_user_id_idx ON public.content_reports (reported_user_id);
CREATE INDEX content_reports_conversation_id_idx ON public.content_reports (conversation_id);
CREATE INDEX content_reports_open_idx ON public.content_reports (created_at) WHERE handled_at IS NULL;
-- Insert only: reports are not readable, editable or removable from the app.
GRANT INSERT ON public.content_reports TO authenticated;
GRANT ALL ON public.content_reports TO service_role;
ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "users file own reports" ON public.content_reports FOR INSERT TO authenticated
  WITH CHECK (
    reporter_id = (SELECT auth.uid())
    AND reported_user_id IS NOT NULL
    AND reported_user_id <> (SELECT auth.uid())
    AND handled_at IS NULL
    AND handled_note IS NULL
    -- Read under the reporter's own rights: only people the reporter can already see.
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = reported_user_id)
  );