"use client";
import { Moon, CloudFog, CloudSun, Sun } from "lucide-react";
import clsx from "clsx";
import { useSettings, type Theme } from "@/lib/settings";

const OPTIONS: { id: Theme; label: string; icon: typeof Moon }[] = [
  { id: "dark", label: "Dark", icon: Moon },
  { id: "smoke", label: "Smoke", icon: CloudFog },
  { id: "mist", label: "Mist", icon: CloudSun },
  { id: "light", label: "Light", icon: Sun },
];

/** variant "sidebar" = small stacked icons; "wide" = Settings page segmented control */
export function ThemeSwitcher({ variant = "sidebar" }: { variant?: "sidebar" | "wide" }) {
  const [s, update] = useSettings();
  const wide = variant === "wide";
  return (
    <div
      className={clsx(
        "flex rounded-xl border border-line p-1",
        wide ? "w-full max-w-md gap-1" : "w-full gap-0.5"
      )}
      role="radiogroup"
      aria-label="Theme"
    >
      {OPTIONS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          role="radio"
          aria-checked={s.theme === id}
          onClick={() => update({ theme: id })}
          className={clsx(
            "flex flex-1 items-center justify-center rounded-lg transition-colors",
            wide ? "gap-2 py-2.5 text-[13px]" : "flex-col gap-0.5 py-1.5 text-2xs",
            s.theme === id ? "bg-raised text-fg font-semibold" : "text-muted hover:text-fg"
          )}
        >
          <Icon size={wide ? 15 : 13} />
          {label}
        </button>
      ))}
    </div>
  );
}
