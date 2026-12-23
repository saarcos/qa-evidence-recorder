import { useState } from "react";
import type { ScriptSource } from "@/core/model/script";

export interface ScriptDraft {
  code: string;
  name: string;
}

export interface ScriptEditorState {
  draft: ScriptDraft;
  running: boolean;
  problem: string | null;
  isOpen: boolean;
  change: (changes: Partial<ScriptDraft>) => void;
  toggle: (isOpen: boolean) => void;
  run: () => Promise<void>;
}

export function useScriptEditor(
  send: (source: ScriptSource) => Promise<string | null>,
): ScriptEditorState {
  const [draft, setDraft] = useState<ScriptDraft>({ code: "", name: "" });
  const [running, setRunning] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  return {
    draft,
    running,
    problem,
    isOpen,
    change: (changes) => {
      setDraft((current) => ({ ...current, ...changes }));
    },
    toggle: setIsOpen,
    async run() {
      const name = draft.name.trim();
      setRunning(true);
      setProblem(null);
      setProblem(await send({ code: draft.code, ...(name !== "" && { name }) }));
      setRunning(false);
    },
  };
}
