import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell, type NavKey } from "@/components/app-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { can, ROLE_LABELS, type Permission } from "@/server/auth/permissions";
import { getSession } from "@/server/auth/session";

const NAV_PERMISSIONS: [NavKey, Permission][] = [
  ["dashboard", "dashboard.view"],
  ["properties", "property.view"],
  ["residents", "resident.view"],
  ["billing", "billing.view"],
  ["expenses", "expense.view"],
  ["reports", "report.view"],
  ["tickets", "ticket.view"],
  ["announcements", "announcement.view"],
  ["staff", "staff.manage"],
  ["audit", "audit.view"],
];

async function Shell({ children }: { children: React.ReactNode }) {
  const ctx = await getSession();
  if (!ctx) redirect("/login");
  if (ctx.role === "RESIDENT") redirect("/portal");
  const items = NAV_PERMISSIONS.filter(([, permission]) => can(ctx.role, permission)).map(([key]) => key);
  return (
    <AppShell items={items} organizationName={ctx.organizationName} userName={ctx.name} roleLabel={ROLE_LABELS[ctx.role]}>
      {children}
    </AppShell>
  );
}

function ShellFallback() {
  return (
    <div className="flex min-h-svh">
      <div className="hidden w-64 border-r bg-sidebar lg:block" />
      <div className="flex-1 space-y-4 p-8">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-32 w-full" />
      </div>
    </div>
  );
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
