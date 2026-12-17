CREATE OR REPLACE FUNCTION public.ring_message_doorbell()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.recipient_id IS NOT NULL AND NEW.recipient_id <> NEW.sender_id THEN
    BEGIN
      PERFORM realtime.send('{}'::jsonb, 'messages_changed', 'user:' || NEW.recipient_id::text, true);
    EXCEPTION WHEN OTHERS THEN
      -- A failed signal must never block storing the message.
      NULL;
    END;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.ring_message_doorbell() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER messages_ring_doorbell
AFTER INSERT ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.ring_message_doorbell();

CREATE POLICY "users read own doorbell topic"
ON realtime.messages
FOR SELECT
TO authenticated
USING (realtime.topic() = 'user:' || (SELECT auth.uid())::text);