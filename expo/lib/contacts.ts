import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import { withDeadline } from "./deadline";
import { listContacts, type ListContactsOutput } from "./api.gen";

export type Contact = ListContactsOutput["contacts"][number];

/** My contacts, fresh every time the screen comes into view. `null` while the first load runs. */
export function useContacts() {
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      setFailed(false);
      setContacts((await withDeadline(listContacts())).contacts);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  return { contacts, failed, reload: load };
}

export function contactLine(c: Contact): string | undefined {
  if (c.blocked) return "Geblokkeerd";
  if (c.verification === "changed") return "Sleutel gewijzigd sinds je verificatie";
  if (!c.publicKey) return "Heeft nog geen sleutel";
  if (c.verification === "verified") return c.handle ? `@${c.handle} · geverifieerd` : "Geverifieerd";
  return c.handle ? `@${c.handle}` : undefined;
}
