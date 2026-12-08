"use client";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { LiveProvider } from "@/lib/live";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { TickerDrawer } from "./TickerDrawer";
import { Toasts } from "./Toasts";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  if (pathname.startsWith("/login")) return <>{children}</>;
  return (
    <LiveProvider>
      <div className="flex h-dvh gap-3 p-2 sm:p-3">
        <Sidebar mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <TopBar onMenu={() => setMobileOpen(true)} />
          <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
        </div>
      </div>
      <TickerDrawer />
      <Toasts />
    </LiveProvider>
  );
}
