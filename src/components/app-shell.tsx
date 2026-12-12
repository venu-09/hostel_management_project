"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  BedDoubleIcon,
  BuildingIcon,
  ClipboardListIcon,
  HomeIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MegaphoneIcon,
  MenuIcon,
  ReceiptIndianRupeeIcon,
  ScrollTextIcon,
  ShieldCheckIcon,
  UsersIcon,
  WalletIcon,
  WrenchIcon,
  BarChart3Icon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { logoutAction } from "@/app/actions/auth";

export type NavKey =
  | "dashboard"
  | "properties"
  | "residents"
  | "billing"
  | "expenses"
  | "reports"
  | "tickets"
  | "announcements"
  | "staff"
  | "audit"
  | "portal"
  | "portal-tickets";

const NAV: Record<NavKey, { href: string; label: string; icon: typeof HomeIcon }> = {
  dashboard: { href: "/dashboard", label: "Dashboard", icon: LayoutDashboardIcon },
  properties: { href: "/properties", label: "Properties & beds", icon: BuildingIcon },
  residents: { href: "/residents", label: "Residents", icon: UsersIcon },
  billing: { href: "/billing", label: "Billing & payments", icon: ReceiptIndianRupeeIcon },
  expenses: { href: "/expenses", label: "Expenses", icon: WalletIcon },
  reports: { href: "/reports", label: "Reports", icon: BarChart3Icon },
  tickets: { href: "/tickets", label: "Maintenance", icon: WrenchIcon },
  announcements: { href: "/announcements", label: "Announcements", icon: MegaphoneIcon },
  staff: { href: "/staff", label: "Staff & access", icon: ShieldCheckIcon },
  audit: { href: "/audit", label: "Audit log", icon: ScrollTextIcon },
  portal: { href: "/portal", label: "My home", icon: HomeIcon },
  "portal-tickets": { href: "/portal/complaints", label: "Complaints", icon: ClipboardListIcon },
};

function NavLinks({ items, onNavigate }: { items: NavKey[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="grid gap-0.5">
      {items.map((key) => {
        const item = NAV[key];
        const active =
          item.href === "/portal" ? pathname === "/portal" : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={key}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
            )}
          >
            <item.icon className={cn("size-4", active ? "text-sidebar-primary" : "text-muted-foreground")} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand({ organizationName }: { organizationName: string }) {
  return (
    <div className="flex items-center gap-2.5 px-2.5">
      <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <BedDoubleIcon className="size-4" />
      </div>
      <div className="min-w-0 leading-tight">
        <p className="text-sm font-semibold">HostelHub</p>
        <p className="truncate text-xs text-muted-foreground">{organizationName}</p>
      </div>
    </div>
  );
}

function UserBox({ name, roleLabel }: { name: string; roleLabel: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border bg-background/60 p-2">
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
          {name
            .split(" ")
            .map((part) => part[0])
            .slice(0, 2)
            .join("")
            .toUpperCase()}
        </div>
        <div className="min-w-0 leading-tight">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="text-xs text-muted-foreground">{roleLabel}</p>
        </div>
      </div>
      <form action={logoutAction}>
        <Button variant="ghost" size="icon-sm" type="submit" aria-label="Sign out" title="Sign out">
          <LogOutIcon />
        </Button>
      </form>
    </div>
  );
}

export function AppShell({
  items,
  organizationName,
  userName,
  roleLabel,
  children,
}: {
  items: NavKey[];
  organizationName: string;
  userName: string;
  roleLabel: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-svh w-full">
      <a href="#main" className="sr-only z-50 rounded bg-background p-2 focus:not-sr-only focus:absolute focus:left-2 focus:top-2">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col gap-6 border-r bg-sidebar p-3 lg:flex">
        <div className="pt-2">
          <Brand organizationName={organizationName} />
        </div>
        <div className="flex-1 overflow-y-auto">
          <NavLinks items={items} />
        </div>
        <UserBox name={userName} roleLabel={roleLabel} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/90 px-4 backdrop-blur lg:hidden">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon" aria-label="Open menu">
                <MenuIcon />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-72 flex-col gap-4 bg-sidebar p-3">
              <SheetHeader className="p-0 pt-2">
                <SheetTitle className="sr-only">Navigation</SheetTitle>
                <Brand organizationName={organizationName} />
              </SheetHeader>
              <div className="flex-1 overflow-y-auto">
                <NavLinks items={items} onNavigate={() => setOpen(false)} />
              </div>
              <UserBox name={userName} roleLabel={roleLabel} />
            </SheetContent>
          </Sheet>
          <span className="font-semibold">HostelHub</span>
        </header>
        <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
