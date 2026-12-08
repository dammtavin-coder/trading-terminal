import {
  LayoutGrid, ScanLine, Sunrise, RefreshCw, BarChart3, Newspaper, FilePen, MessagesSquare,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; title: string; icon: LucideIcon };
export type NavGroup = { heading: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    heading: "Main",
    items: [
      { href: "/dashboard", label: "Dashboard", title: "Dashboard", icon: LayoutGrid },
      { href: "/scanner", label: "Live Scanner", title: "Live Scanner", icon: ScanLine },
      { href: "/extended-hours", label: "Extended Hours", title: "Extended Hours", icon: Sunrise },
      { href: "/day2-watch", label: "Day 2/3", title: "Day 2/3 Setups", icon: RefreshCw },
    ],
  },
  {
    heading: "Market",
    items: [
      { href: "/sector-heat-map", label: "Sector Heat Map", title: "Sector Heat Map", icon: BarChart3 },
      { href: "/news", label: "News", title: "News", icon: Newspaper },
      { href: "/form-4", label: "Form 4", title: "Form 4", icon: FilePen },
    ],
  },
  {
    heading: "Social",
    items: [{ href: "/community", label: "Community", title: "Community", icon: MessagesSquare }],
  },
];

export function titleFor(pathname: string): string {
  if (pathname.startsWith("/settings")) return "Settings";
  for (const g of NAV) for (const i of g.items) if (pathname.startsWith(i.href)) return i.title;
  return "Tavin Terminal";
}
