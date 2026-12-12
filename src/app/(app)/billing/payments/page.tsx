import type { Metadata } from "next";
import Link from "next/link";
import { IndianRupeeIcon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, Money, PageHeader } from "@/components/display";
import { NativeSelect } from "@/components/forms";
import { FilterBar } from "@/components/property-filter";
import { PAYMENT_METHOD_LABELS, StatusBadge } from "@/components/status";
import type { PaymentMethod } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { requirePage } from "@/server/auth/session";
import { formatDate } from "@/server/domain/dates";
import { param } from "@/server/page-helpers";
import { listPayments } from "@/server/services/payments";
import { propertyOptions } from "@/server/services/properties";
import { BillingTabs } from "../billing-tabs";

export const metadata: Metadata = { title: "Payments" };

export default async function PaymentsPage({ searchParams }: PageProps<"/billing/payments">) {
  const ctx = await requirePage("billing.view");
  const params = await searchParams;
  const q = param(params.q);
  const methodParam = param(params.method);
  const method = methodParam && methodParam in PAYMENT_METHOD_LABELS ? (methodParam as PaymentMethod) : undefined;
  const properties = await propertyOptions(ctx);
  const propertyId = properties.find((p) => p.id === param(params.property))?.id;
  const payments = await listPayments(ctx, { q, method, propertyId });
  const filtered = Boolean(q || method || propertyId);

  return (
    <>
      <PageHeader title="Billing & payments" description="Every receipt, credit and reversal. Record new payments from a resident's page." />
      <BillingTabs active="payments" />
      <FilterBar>
        <div className="relative w-full sm:w-64">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder="Receipt, UTR or resident" aria-label="Search payments" className="pl-8" />
        </div>
        <NativeSelect name="method" defaultValue={method ?? ""} aria-label="Method" className="w-44">
          <option value="">All methods</option>
          {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
        {properties.length > 1 ? (
          <NativeSelect name="property" defaultValue={propertyId ?? ""} aria-label="Property" className="w-52">
            <option value="">All properties</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        ) : null}
        <Button type="submit" variant="secondary">
          Apply
        </Button>
        {filtered ? (
          <Button variant="ghost" asChild>
            <Link href="/billing/payments">Clear</Link>
          </Button>
        ) : null}
      </FilterBar>

      {payments.length === 0 ? (
        <EmptyState icon={IndianRupeeIcon} title={filtered ? "No payments match" : "No payments yet"} />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Receipt</TableHead>
                <TableHead>Resident</TableHead>
                <TableHead className="hidden md:table-cell">Method · reference</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.map((payment) => (
                <TableRow key={payment.id} className={cn(payment.status === "REVERSED" && "text-muted-foreground")}>
                  <TableCell>
                    <Link href={`/documents/receipt/${payment.id}`} className="font-medium hover:text-primary">
                      {payment.receiptNumber}
                    </Link>
                    <div className="text-xs text-muted-foreground">{formatDate(payment.receivedOn)}</div>
                  </TableCell>
                  <TableCell>
                    <Link href={`/residents/${payment.resident.id}`} className="hover:text-primary">
                      {payment.resident.fullName}
                    </Link>
                    <div className="text-xs text-muted-foreground">{payment.property.name}</div>
                  </TableCell>
                  <TableCell className="hidden text-sm md:table-cell">
                    {PAYMENT_METHOD_LABELS[payment.method]}
                    {payment.reference ? <div className="max-w-56 truncate text-xs text-muted-foreground">{payment.reference}</div> : null}
                  </TableCell>
                  <TableCell>
                    <StatusBadge kind="payment" value={payment.status} />
                  </TableCell>
                  <TableCell className={cn("text-right font-medium", payment.status === "REVERSED" && "line-through")}>
                    <Money paise={payment.amountPaise} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
