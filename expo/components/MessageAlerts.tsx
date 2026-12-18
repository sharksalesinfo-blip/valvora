import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";

import { NotificationPrimer } from "@/components/os/NotificationPrimer";
import { supabase } from "@/integrations/supabase/client";
import { alerts, getOpenConversation, ringDoorbell, showMessageAlert } from "@/lib/alerts";
import { listConversations } from "@/lib/api.gen";
import { alertText, arrivals, type Seen, snapshot } from "@/lib/chat-store";
import { useNotificationPermission } from "@/lib/os/notifications";
import { getAccessToken, useSessionState } from "@/lib/session";
import { alertsEnabled } from "@/lib/settings";

/**
 * Listens to this account's private doorbell while the app runs. The signal is empty: on each ring the phone
 * asks the server what changed and raises a neutral alert itself. Works while the app is open or was just put
 * away; a closed app hears nothing.
 */
export function MessageAlerts() {
  const session = useSessionState();
  if (session.status !== "linked") return null;
  return <Linked userId={session.account.userId} />;
}

function Linked({ userId }: { userId: string }) {
  const router = useRouter();
  const { allowed } = useNotificationPermission();
  const allowedRef = useRef(allowed);
  allowedRef.current = allowed;
  const seen = useRef<Seen | null>(null);

  alerts.useAction("message", (e) => {
    if (e.action === "open") router.push({ pathname: "/chat/[id]", params: { id: e.id } });
  });

  useEffect(() => {
    let alive = true;
    let busy = false;
    let again = false;
    seen.current = null;

    const check = async () => {
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      try {
        const { conversations } = await listConversations();
        if (!alive) return;
        const inView = AppState.currentState === "active" ? getOpenConversation() : null;
        const fresh = arrivals(seen.current, conversations, userId, inView);
        seen.current = snapshot(conversations);
        ringDoorbell();
        if (allowedRef.current && alertsEnabled()) {
          for (const c of fresh) await showMessageAlert(c.id, alertText(c)).catch(() => undefined);
        }
      } catch {
        // Offline or a refused call: the next ring or return to the app looks again.
      } finally {
        busy = false;
        if (again && alive) {
          again = false;
          void check();
        }
      }
    };

    // The live connection signs in with this phone's own session, renewed whenever it reconnects.
    supabase.realtime.accessToken = () => getAccessToken().catch(() => null);
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void supabase.realtime
      .setAuth()
      .then(() => {
        if (!alive) return;
        channel = supabase
          .channel(`user:${userId}`, { config: { private: true } })
          .on("broadcast", { event: "messages_changed" }, () => void check())
          .subscribe((status) => {
            // Missed rings are never replayed, so every (re)connect looks once.
            if (status === "SUBSCRIBED") void check();
          });
      })
      .catch(() => undefined);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void check();
    });

    return () => {
      alive = false;
      sub.remove();
      if (channel) void supabase.removeChannel(channel);
    };
  }, [userId]);

  return (
    <NotificationPrimer
      when
      symbol="bell.badge"
      title="Meldingen bij nieuwe berichten"
      body="Je krijgt een melding zodra er een bericht binnenkomt terwijl de app openstaat of net is weggelegd. In de melding staat nooit wie het stuurde of wat erin staat."
      continueLabel="Doorgaan"
    />
  );
}
