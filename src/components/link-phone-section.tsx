import { useEffect, useRef, useState } from "react";
import { Scanner } from "@yudiel/react-qr-scanner";
import { Smartphone } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  cancelHandover,
  finishHandover,
  isHandoverClaimed,
  parsePairingCode,
  startHandover,
  type PairingCode,
} from "@/lib/device-link";

const WAIT_MS = 5 * 60 * 1000;

export function LinkPhoneSection({ userId }: { userId: string }) {
  const [input, setInput] = useState("");
  const [scanning, setScanning] = useState(false);
  const [pending, setPending] = useState<PairingCode | null>(null);
  const [waitingId, setWaitingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const startedAt = useRef(0);

  async function review(text: string) {
    const code = await parsePairingCode(text);
    if (!code) {
      toast.error("Dit is geen koppelcode van de valvora-app");
      return;
    }
    setScanning(false);
    setPending(code);
  }

  async function confirm() {
    if (!pending) return;
    setBusy(true);
    try {
      await startHandover(userId, pending);
      startedAt.current = Date.now();
      setWaitingId(pending.id);
      setInput("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Koppelen mislukt");
    } finally {
      setPending(null);
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!waitingId) return;
    let stopped = false;
    const done = async () => {
      stopped = true;
      await finishHandover();
      window.location.assign("/auth");
    };
    const timer = setInterval(() => {
      void (async () => {
        if (stopped) return;
        if (await isHandoverClaimed(waitingId)) return done();
        if (Date.now() - startedAt.current > WAIT_MS) {
          if (await cancelHandover(waitingId)) {
            stopped = true;
            setWaitingId(null);
            toast.error("De telefoon heeft de koppeling niet opgehaald. Er is niets veranderd.");
          } else {
            await done();
          }
        }
      })();
    }, 2000);
    return () => clearInterval(timer);
  }, [waitingId]);

  async function cancel() {
    if (!waitingId) return;
    if (await cancelHandover(waitingId)) {
      setWaitingId(null);
      toast.success("Koppelen geannuleerd");
    } else {
      await finishHandover();
      window.location.assign("/auth");
    }
  }

  return (
    <section className="bg-card border rounded-xl p-4 space-y-3">
      <div className="flex items-center gap-2 text-sm font-medium">
        <Smartphone className="w-4 h-4 text-primary" /> Telefoon koppelen
      </div>
      {waitingId ? (
        <>
          <p className="text-sm">Wachten tot de telefoon de koppeling ophaalt…</p>
          <p className="text-xs text-muted-foreground">
            Houd de valvora-app open op het scherm met de koppelcode. Dit duurt meestal een paar seconden.
          </p>
          <Button variant="outline" size="sm" onClick={() => void cancel()}>
            Annuleren
          </Button>
        </>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Verhuis dit account naar de valvora-app op je telefoon. Open de app, en scan of plak hier de koppelcode
            die de app toont. Je sleutel gaat versleuteld naar de telefoon; de server kan hem niet lezen.
          </p>
          <p className="text-xs text-amber-700 dark:text-amber-300">
            Let op: na het koppelen ben je op dit apparaat uitgelogd. Het account staat dan op de telefoon.
          </p>
          {scanning ? (
            <div className="space-y-2">
              <div className="rounded-lg overflow-hidden">
                <Scanner
                  onScan={(codes) => {
                    const value = codes[0]?.rawValue;
                    if (value) void review(value);
                  }}
                  onError={() => toast.error("Camera niet beschikbaar")}
                />
              </div>
              <Button variant="outline" size="sm" onClick={() => setScanning(false)}>
                Stop met scannen
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="valvora-link:… of valvora-relink:…"
                aria-label="Koppelcode"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="font-mono text-xs"
              />
              <div className="flex gap-2">
                <Button size="sm" disabled={!input.trim()} onClick={() => void review(input)}>
                  Koppelen
                </Button>
                <Button variant="outline" size="sm" onClick={() => setScanning(true)}>
                  Scan QR-code
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <AlertDialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.relinkUserId ? "Aanmelding naar de telefoon verhuizen?" : "Account naar de telefoon verhuizen?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.relinkUserId
                ? "Alleen je aanmelding gaat versleuteld naar de telefoon die deze code toont; je sleutel staat daar al. Daarna ben je op dit apparaat uitgelogd. Koppel alleen een code van je eigen telefoon."
                : "Je sleutel en je aanmelding gaan versleuteld naar de telefoon die deze code toont. Daarna ben je op dit apparaat uitgelogd. Koppel alleen een code van je eigen telefoon."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Annuleren</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={(e) => { e.preventDefault(); void confirm(); }}>
              Verhuizen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
