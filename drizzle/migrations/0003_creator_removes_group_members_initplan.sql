ALTER POLICY "creator removes group members" ON public.conversation_members
USING (EXISTS (
  SELECT 1 FROM public.conversations c
  WHERE c.id = conversation_members.conversation_id
    AND c.created_by = (select auth.uid())
    AND c.type = 'group'
));