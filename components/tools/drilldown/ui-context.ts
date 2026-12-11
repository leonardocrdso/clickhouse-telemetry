"use client";

import { create } from "zustand";
import type { UiContextEntry } from "../../../lib/agent/ui-context.ts";

const MAX_ENTRIES = 5;
export const useUiContext = create<{
  entries: UiContextEntry[];
  push: (entry: UiContextEntry) => void;
}>((set) => ({
  entries: [],
  push: (entry) =>
    set((state) => ({
      entries: [
        ...state.entries.filter(
          (e) => !(e.messageId === entry.messageId && e.label === entry.label),
        ),
        entry,
      ].slice(-MAX_ENTRIES),
    })),
}));
