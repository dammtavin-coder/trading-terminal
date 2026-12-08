"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { PanelLeftClose, PanelLeftOpen, Settings, LogOut, X } from "lucide-react";
import { NAV } from "@/lib/nav";
import { useSettings } from "@/lib/settings";
import { useEffect, useState } from "react";
import { useLive } from "@/lib/live";
import { LogoMark } from "./Logo";
import { ThemeSwitcher } from "./ThemeSwitcher";

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[1][0]).toUpperCase();
}

export function Sidebar({ mobileOpen, onClose }: { mobileOpen: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const [s, update] = useSettings();
  // On phones the sidebar is a slide-in drawer and is never "collapsed".
  const collapsed = s.sidebarCollapsed && !mobileOpen;
  const { versions } = useLive();
  const [me, setMe] = useState<{ name: string; email: string | null }>({ name: "", email: null });
  useEffect(() => {
    Promise.all([fetch("/api/me").then((r) => r.json()), fetch("/api/session").then((r) => r.json())])
      .then(([a, b]) => setMe({ name: a.displayName || "", email: b.email }))
      .catch(() => {});
  }, [versions.user]);
  const name = me.name || s.displayName || "Trader";

  const item = (href: string, label: string, Icon: React.ComponentType<{ size?: number }>) => {
    const active = pathname.startsWith(href);
    return (
      <Link
        key={href}
        href={href}
        onClick={onClose}
        title={collapsed ? label : undefined}
        className={clsx(
          "relative flex items-center rounded-lg text-[13px] transition-colors",
          collapsed ? "mx-auto h-10 w-10 justify-center" : "gap-3 px-3 py-2.5",
          active
            ? "bg-raised text-fg font-semibold before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[2px] before:rounded-full before:bg-accent"
            : "text-muted hover:bg-raised/50 hover:text-fg"
        )}
      >
        <Icon size={17} />
        {!collapsed && <span>{label}</span>}
      </Link>
    );
  };

  return (
    <>
      {/* dark backdrop behind the drawer on phones */}
      <div
        onClick={onClose}
        className={clsx("fixed inset-0 z-30 bg-black/50 lg:hidden", mobileOpen ? "block" : "hidden")}
      />
      <aside
        className={clsx(
          "z-40 flex shrink-0 flex-col rounded-2xl border border-line bg-panel py-4 transition-[width]",
          "fixed inset-y-3 left-3 lg:static lg:inset-auto",
          mobileOpen ? "flex w-[230px]" : "hidden lg:flex",
          collapsed ? "lg:w-[64px] px-2" : "lg:w-[200px] px-3"
        )}
      >
        {/* logo row */}
        <div className={clsx("mb-5 flex items-center", collapsed ? "flex-col gap-3" : "justify-between px-1")}>
          <Link href="/dashboard" className="flex items-center gap-2.5" onClick={onClose}>
            <LogoMark />
            {!collapsed && <span className="text-[15px] font-semibold tracking-tight">Tavin Terminal</span>}
          </Link>
          <button
            className="hidden text-muted hover:text-fg lg:block"
            onClick={() => update({ sidebarCollapsed: !s.sidebarCollapsed })}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
          <button className="text-muted lg:hidden" onClick={onClose} aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto">
          {NAV.map((g, gi) => (
            <div key={g.heading} className="flex flex-col gap-1">
              {collapsed ? (
                gi > 0 && <div className="mx-3 my-2 border-t border-line" />
              ) : (
                <div className={clsx("mb-1 px-3 text-2xs font-semibold uppercase tracking-wider text-faint", gi > 0 && "mt-4")}>
                  {g.heading}
                </div>
              )}
              {g.items.map((i) => item(i.href, i.label, i.icon))}
            </div>
          ))}
        </nav>

        <div className="mt-3 flex flex-col gap-3">
          {item("/settings", "Settings", Settings)}
          {!collapsed && <ThemeSwitcher />}
          <div className={clsx("flex items-center", collapsed ? "justify-center" : "gap-2.5 px-1")}>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-bold text-white">
              {initials(name)}
            </div>
            {!collapsed && (
              <>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium">{name}</div>
                  <div className="truncate text-2xs text-faint">{me.email || "login off on this PC"}</div>
                </div>
                <a href="/api/logout" className="text-muted hover:text-fg" aria-label="Log out" title="Log out">
                  <LogOut size={16} />
                </a>
              </>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
