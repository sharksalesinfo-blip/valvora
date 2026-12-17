CREATE TABLE public.device_links (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{22}$'),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ciphertext text NOT NULL CHECK (length(ciphertext) <= 16384),
  nonce text NOT NULL CHECK (length(nonce) <= 64),
  sender_public_key text NOT NULL CHECK (length(sender_public_key) <= 64),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '5 minutes'),
  claimed_at timestamptz
);
CREATE INDEX device_links_owner_idx ON public.device_links (owner_id);

ALTER TABLE public.device_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.device_links FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, owner_id, created_at, expires_at, claimed_at), INSERT (id, owner_id, ciphertext, nonce, sender_public_key), DELETE ON public.device_links TO authenticated;
GRANT ALL ON public.device_links TO service_role;

CREATE POLICY "owner reads own device links" ON public.device_links
  FOR SELECT TO authenticated USING (owner_id = (select auth.uid()));
CREATE POLICY "owner creates own device links" ON public.device_links
  FOR INSERT TO authenticated WITH CHECK (owner_id = (select auth.uid()));
CREATE POLICY "owner deletes own device links" ON public.device_links
  FOR DELETE TO authenticated USING (owner_id = (select auth.uid()));

-- The expiry is always server-set, whatever the client sends.
CREATE OR REPLACE FUNCTION public.device_links_set_expiry()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.created_at := now();
  NEW.expires_at := now() + interval '5 minutes';
  NEW.claimed_at := NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER device_links_set_expiry BEFORE INSERT ON public.device_links
  FOR EACH ROW EXECUTE FUNCTION public.device_links_set_expiry();

-- Atomic, single-use claim. Server only: the phone reaches it through the API route.
CREATE OR REPLACE FUNCTION public.claim_device_link(_id text)
RETURNS TABLE (ciphertext text, nonce text, sender_public_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (select auth.role()) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.device_links d WHERE d.expires_at < now() - interval '1 hour';
  RETURN QUERY
  WITH old AS (
    SELECT d.id, d.ciphertext, d.nonce, d.sender_public_key
    FROM public.device_links d
    WHERE d.id = _id AND d.claimed_at IS NULL AND d.expires_at > now()
    FOR UPDATE
  ), upd AS (
    UPDATE public.device_links d SET claimed_at = now(), ciphertext = '', nonce = ''
    FROM old WHERE d.id = old.id
    RETURNING d.id
  )
  SELECT old.ciphertext, old.nonce, old.sender_public_key FROM old JOIN upd ON upd.id = old.id;
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_device_link(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_device_link(text) TO service_role;