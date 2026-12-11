"use client";

import { useCallback, useEffect } from "react";
import { create } from "zustand";
import { revealAliases } from "@/lib/privacy/reveal.ts";

type EmailByAlias = Record<string, string>;

type PeopleStore = {
  emailByAlias: EmailByAlias;
  status: "idle" | "loading" | "loaded";
  load: () => Promise<void>;
};

const usePeopleStore = create<PeopleStore>((set, get) => ({
  emailByAlias: {},
  status: "idle",
  load: async () => {
    if (get().status !== "idle") return;
    set({ status: "loading" });
    try {
      const response = await fetch("/api/people");
      if (!response.ok) throw new Error(response.statusText);
      set({
        emailByAlias: (await response.json()) as EmailByAlias,
        status: "loaded",
      });
    } catch {
      set({ status: "idle" });
    }
  },
}));

export const useReveal = () => {
  const emailByAlias = usePeopleStore((state) => state.emailByAlias);
  const load = usePeopleStore((state) => state.load);
  useEffect(() => {
    void load();
  }, [load]);
  return useCallback(
    (text: string) => revealAliases(text, emailByAlias),
    [emailByAlias],
  );
};
