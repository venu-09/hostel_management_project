import Link from "next/link";
import { cn } from "@/lib/utils";

/** Server-rendered tab links between the two billing views. */
export function BillingTabs({ active }: { active: "invoices" | "payments" }) {
  const tabs = [
    { key: "invoices", href: "/billing", label: "Invoices" },
    { key: "payments", href: "/billing/payments", label: "Payments & receipts" },
  ] as const;
  return (
    <nav aria-label="Billing" className="mb-4 inline-flex rounded-lg bg-muted p-1">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={active === tab.key ? "page" : undefined}
          className={cn(
            "rounded-md px-3 py-1.5 text-sm transition-colors",
            active === tab.key ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
