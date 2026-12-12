import type { Metadata } from "next";
import Link from "next/link";
import { ReceiptTextIcon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, Money, PageHeader } from "@/components/display";
import { NativeSelect } from "@/components/forms";
import { FilterBar } from "@/components/property-filter";
import { StatusBadge } from "@/components/status";
import type { InvoiceStatus } from "@/generated/prisma/enums";
import { can } from "@/server/auth/permissions";
import { requirePage } from "@/server/auth/session";
import { formatPeriod, isValidPeriod, periodOf, todayDateOnly } from "@/server/domain/dates";
import { sumPaise } from "@/server/domain/money";
import { param } from "@/server/page-helpers";
import { describeDue, listInvoices } from "@/server/services/billing";
import { propertyOptions } from "@/server/services/properties";
import { BillingTabs } from "./billing-tabs";
import { GenerateCycleDialog } from "./generate-cycle";

export const metadata: Metadata = { title: "Billing" };

const STATUSES: { value: InvoiceStatus | "OVERDUE"; label: string }[] = [
  { value: "OVERDUE", label: "Overdue" },
  { value: "ISSUED", label: "Unpaid" },
  { value: "PARTIAL", label: "Partly paid" },
  { value: "PAID", label: "Paid" },
  { value: "VOID", label: "Void" },
];

export default async function BillingPage({ searchParams }: PageProps<"/billing">) {
  const ctx = await requirePage("billing.view");
  const params = await searchParams;
  const q = param(params.q);
  const status = STATUSES.find((s) => s.value === param(params.status))?.value;
  const periodParam = param(params.period);
  const period = periodParam && isValidPeriod(periodParam) ? periodParam : undefined;
  const properties = await propertyOptions(ctx);
  const propertyId = properties.find((p) => p.id === param(params.property))?.id;
  const invoices = await listInvoices(ctx, { q, status, period, propertyId });
  const filtered = Boolean(q || status || period || propertyId);
  const live = invoices.filter((invoice) => invoice.status !== "VOID");

  return (
    <>
      <PageHeader
        title="Billing & payments"
        description="Rent cycles, one-off charges and what each resident owes."
        actions={
          can(ctx.role, "billing.manage") && properties.length > 0 ? (
            <GenerateCycleDialog properties={properties} defaultPeriod={periodOf(todayDateOnly())} />
          ) : null
        }
      />
      <BillingTabs active="invoices" />

      <FilterBar>
        <div className="relative w-full sm:w-64">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder="Invoice no. or resident" aria-label="Search invoices" className="pl-8" />
        </div>
        <NativeSelect name="status" defaultValue={status ?? ""} aria-label="Status" className="w-36">
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </NativeSelect>
        <Input name="period" type="month" defaultValue={period} aria-label="Billing month" className="w-40" />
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
            <Link href="/billing">Clear</Link>
          </Button>
        ) : null}
      </FilterBar>

      {invoices.length === 0 ? (
        <EmptyState
          icon={ReceiptTextIcon}
          title={filtered ? "No invoices match" : "No invoices yet"}
          description={filtered ? "Try different filters." : "Generate a rent cycle to invoice everyone staying this month."}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice</TableHead>
                <TableHead>Resident</TableHead>
                <TableHead className="hidden lg:table-cell">Due</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((invoice) => (
                <TableRow key={invoice.id}>
                  <TableCell>
                    <Link href={`/documents/invoice/${invoice.id}`} className="font-medium hover:text-primary">
                      {invoice.number}
                    </Link>
                    <div className="text-xs text-muted-foreground">{invoice.period ? formatPeriod(invoice.period) : "One-off"}</div>
                  </TableCell>
                  <TableCell>
                    <Link href={`/residents/${invoice.resident.id}`} className="hover:text-primary">
                      {invoice.resident.fullName}
                    </Link>
                    <div className="text-xs text-muted-foreground">{invoice.property.name}</div>
                  </TableCell>
                  <TableCell className="hidden text-sm lg:table-cell">{describeDue(invoice.dueDate, invoice.status)}</TableCell>
                  <TableCell>
                    <StatusBadge
                      kind="invoice"
                      value={invoice.status !== "PAID" && invoice.status !== "VOID" && invoice.dueDate < todayDateOnly() ? "OVERDUE" : invoice.status}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money paise={invoice.totalPaise} />
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {invoice.status === "VOID" ? "—" : <Money paise={invoice.totalPaise - invoice.paidPaise} />}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={4}>
                  {invoices.length} invoice(s){invoices.length === 200 ? " — showing the latest 200; narrow the filters" : ""}. Void invoices excluded from totals.
                </TableCell>
                <TableCell className="text-right">
                  <Money paise={sumPaise(live.map((i) => i.totalPaise))} />
                </TableCell>
                <TableCell className="text-right">
                  <Money paise={sumPaise(live.map((i) => i.totalPaise - i.paidPaise))} />
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      )}
    </>
  );
}
