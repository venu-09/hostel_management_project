import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { homePathFor } from "@/server/auth/permissions";
import { getSession } from "@/server/auth/session";

async function Shell({ children }: { children: React.ReactNode }) {
  const ctx = await getSession();
  if (!ctx) redirect("/login");
  if (ctx.role !== "RESIDENT") redirect(homePathFor(ctx.role));
  return (
    <AppShell items={["portal", "portal-tickets"]} organizationName={ctx.organizationName} userName={ctx.name} roleLabel="Resident">
      {children}
    </AppShell>
  );
}

export default function PortalLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 p-8">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-40 w-full" />
        </div>
      }
    >
      <Shell>{children}</Shell>
    </Suspense>
  );
}
