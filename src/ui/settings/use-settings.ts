import { useEffect, useState } from "react";
import type { SettingsStore } from "@/application/ports";
import type { Settings } from "@/core/model/settings";

export interface EditableSettings {
  settings: Settings | null;
  problem: string | null;
  save: (changes: Partial<Settings>) => Promise<void>;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function useSettings(store: SettingsStore): EditableSettings {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let shown = true;
    store.read().then(
      (read) => {
        if (shown) setSettings(read);
      },
      (error: unknown) => {
        if (shown) setProblem(`The settings could not be read: ${messageOf(error)}`);
      },
    );
    return () => {
      shown = false;
    };
  }, [store]);

  async function save(changes: Partial<Settings>): Promise<void> {
    setProblem(null);
    try {
      await store.save(changes);
      setSettings(await store.read());
    } catch (error) {
      setProblem(`The settings could not be saved: ${messageOf(error)}`);
    }
  }

  return { settings, problem, save };
}
