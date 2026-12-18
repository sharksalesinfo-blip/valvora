import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import { blockUser, listBlocks, type ListBlocksOutput } from "./api.gen";
import { confirm } from "./confirm";
import { withDeadline } from "./deadline";

export type Blocked = ListBlocksOutput["blocks"][number];

/** The people I blocked, fresh every time the screen comes into view. `null` while the first load runs. */
export function useBlocks() {
  const [blocks, setBlocks] = useState<Blocked[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      setFailed(false);
      setBlocks((await withDeadline(listBlocks())).blocks);
    } catch {
      setFailed(true);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  return { blocks, failed, reload: load };
}

/** Asks first, then blocks. Resolves true when the person is blocked; throws when the server refuses. */
export async function blockAfterConfirm(userId: string, name: string): Promise<boolean> {
  const ok = await confirm(
    `${name} blokkeren`,
    `Je ziet geen berichten meer van ${name} en jullie gesprek verdwijnt uit je lijst. ${name} krijgt daar geen bericht van. Je kunt dit terugdraaien bij Profiel, onder Geblokkeerde personen.`,
    "Blokkeren",
  );
  if (!ok) return false;
  await blockUser({ userId });
  return true;
}
