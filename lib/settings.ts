"use client";
// Small "saved on this device" settings store (localStorage).
// Step 6 (login) will sync display name, watchlist etc. to your account.
import { useCallback, useEffect, useState } from "react";

export type Theme = "dark" | "smoke" | "mist" | "light";
export const THEMES: Theme[] = ["dark", "smoke", "mist", "light"];

type Settings = {
  theme: Theme;
  sidebarCollapsed: boolean;
  displayName: string;
  candleStyle: "classic" | "alt";
  askBeforeRemoving: boolean;
  tagHelp: boolean;
};

const DEFAULTS: Settings = { theme: "smoke", sidebarCollapsed: false, displayName: "", candleStyle: "classic", askBeforeRemoving: true, tagHelp: true };
const KEY = "tavin-settings";
const EVENT = "tavin-settings-change";

function read(): Settings {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return DEFAULTS;
  }
}

export function useSettings() {
  const [s, setS] = useState<Settings>(DEFAULTS);
  useEffect(() => {
    setS(read());
    const sync = () => setS(read());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    const next = { ...read(), ...patch };
    localStorage.setItem(KEY, JSON.stringify(next));
    if (patch.theme) document.documentElement.dataset.theme = patch.theme;
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return [s, update] as const;
}

/** Runs before the page paints so the saved theme never "flashes". */
export const THEME_BOOT_SCRIPT = `try{var s=JSON.parse(localStorage.getItem("${KEY}")||"{}");document.documentElement.dataset.theme=s.theme||"smoke"}catch(e){}`;
