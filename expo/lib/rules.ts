import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";

// The house rules a person accepts before using the app. Raise the version when the rules change in substance:
// everyone is then asked again.
export const RULES_VERSION = 1;
export const RULES: string[] = [
  "Stuur niets dat strafbaar is. Materiaal van seksueel misbruik van kinderen is altijd verboden.",
  "Geen bedreiging, intimidatie, haat of het aanzetten tot geweld.",
  "Geen spam, oplichting of je voordoen als iemand anders.",
  "Deel geen privégegevens of beelden van anderen zonder hun toestemming.",
];
const key = (userId: string) => `rules-accepted:${userId}`;

/** null while the stored answer is being read. */
export function useRulesAccepted(userId: string | null) {
  const [accepted, setAccepted] = useState<boolean | null>(null);
  useEffect(() => {
    setAccepted(null);
    if (!userId) return;
    let alive = true;
    AsyncStorage.getItem(key(userId))
      .then((v) => alive && setAccepted(Number(v) >= RULES_VERSION))
      .catch(() => alive && setAccepted(false));
    return () => {
      alive = false;
    };
  }, [userId]);
  const accept = useCallback(() => {
    if (!userId) return;
    setAccepted(true);
    void AsyncStorage.setItem(key(userId), String(RULES_VERSION));
  }, [userId]);
  return { accepted, accept };
}
