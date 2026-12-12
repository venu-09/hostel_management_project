import type { Metadata } from "next";
import Link from "next/link";
import { DownloadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, Money, PageHeader, Section } from "@/components/display";
import { PropertyFilter } from "@/components/property-filter";
import { PAYMENT_METHOD_LABELS } from "@/components/status";
import { cn } from "@/lib/utils";
import { requirePage } from "@/server/auth/session";
import { formatDate, formatPeriod } from "@/server/domain/dates";
import { sumPaise } from "@/server/domain/money";
import { param } from "@/server/page-helpers";
import { propertyOptions } from "@/server/services/properties";
import { duesAgeing, monthlyFinance } from "@/server/services/reports";

export const metadata: Metadata = { title: "Reports" };

function Bar({ value, max, className }: { value: number; max: number; className: string }) {
  const width = max > 0 ? Math.max((value / max) * 100, value > 0 ? 2 : 0) : 0;
  return (
    <div className="h-2 w-full rounded-full bg-muted" aria-hidden>
      <div className={cn("h-2 rounded-full", className)} style={{ width: `${width}%` }} />
    </div>
  );
}

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const ctx = await requirePage("report.view");
  const params = await searchParams;
  const properties = await propertyOptions(ctx);
  const propertyId = properties.find((p) => p.id === param(params.property))?.id;
  const [finance, ageing] = await Promise.all([monthlyFinance(ctx, { months: 6, propertyId }), duesAgeing(ctx, propertyId)]);
  const query = propertyId ? `?property=${propertyId}` : "";
  const max = Math.max(...finance.rows.flatMap((r) => [r.billedPaise, r.collectedPaise, r.expensesPaise]), 0);
  const totalOutstanding = sumPaise(ageing.buckets.map((b) => b.amountPaise));

  return (
    <>
      <PageHeader
        title="Reports"
        description="Cash view: money actually received and spent in each month. Deposits are a liability and are excluded."
        actions={<PropertyFilter properties={properties} />}
      />
      <div className="grid gap-6 xl:grid-cols-3">
        <Section
          className="xl:col-span-2"
          title="Last 6 months"
          actions={
            <Button variant="outline" size="sm" asChild>
              <a href={`/api/export/finance${query}`} download>
                <DownloadIcon /> CSV
              </a>
            </Button>
          }
        >
          <div className="-mx-4 -my-4 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead className="text-right">Billed</TableHead>
                  <TableHead className="text-right">Collected</TableHead>
                  <TableHead className="text-right">Expenses</TableHead>
                  <TableHead className="text-right">Net cash</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {finance.rows.map((row) => (
                  <TableRow key={row.period}>
                    <TableCell>
                      <div className="font-medium">{formatPeriod(row.period)}</div>
                      <div className="mt-1 hidden w-40 space-y-1 sm:block">
                        <Bar value={row.collectedPaise} max={max} className="bg-success" />
                        <Bar value={row.expensesPaise} max={max} className="bg-warning" />
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <Money paise={row.billedPaise} />
                    </TableCell>
                    <TableCell className="text-right text-success">
                      <Money paise={row.collectedPaise} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Money paise={row.expensesPaise} />
                    </TableCell>
                    <TableCell className={cn("text-right font-medium", row.netPaise < 0 && "text-destructive")}>
                      <Money paise={row.netPaise} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="mt-6 flex gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-success" /> Collected
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-warning" /> Expenses
            </span>
          </p>
        </Section>

        <div className="min-w-0 space-y-6">
          <Section title="Collections by method" description="Last 6 months">
            <ul className="space-y-2 text-sm">
              {finance.byMethod.map((m) => (
                <li key={m.method} className="flex justify-between">
                  <span>{PAYMENT_METHOD_LABELS[m.method]}</span>
                  <Money paise={m.amountPaise} className="font-medium" />
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Expenses by category" description="Last 6 months">
            {finance.byCategory.length === 0 ? (
              <p className="text-sm text-muted-foreground">No expenses recorded.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {finance.byCategory.map((c) => (
                  <li key={c.category} className="flex justify-between">
                    <span>{c.category}</span>
                    <Money paise={c.amountPaise} className="font-medium" />
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <Section
          className="xl:col-span-3"
          title="Dues ageing"
          description={`Unpaid invoices by days past due · ${ageing.rows.length} invoice(s)`}
          actions={
            <Button variant="outline" size="sm" asChild>
              <a href={`/api/export/dues${query}`} download>
                <DownloadIcon /> CSV
              </a>
            </Button>
          }
        >
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            {ageing.buckets.map((bucket, index) => (
              <div key={bucket.label} className={cn("rounded-lg border p-3", index >= 2 && bucket.amountPaise > 0 && "border-destructive/40 bg-destructive/5")}>
                <p className="text-xs text-muted-foreground">{bucket.label}</p>
                <Money paise={bucket.amountPaise} className="text-lg font-semibold" />
                <p className="text-xs text-muted-foreground">
                  {bucket.count} invoice(s) · {totalOutstanding ? Math.round((bucket.amountPaise / totalOutstanding) * 100) : 0}%
                </p>
              </div>
            ))}
          </div>
          {ageing.rows.length === 0 ? (
            <EmptyState title="Nothing outstanding" className="border-none p-4" />
          ) : (
            <div className="-mx-4 -mb-4 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Resident</TableHead>
                    <TableHead>Invoice</TableHead>
                    <TableHead className="hidden sm:table-cell">Due</TableHead>
                    <TableHead className="text-right">Days overdue</TableHead>
                    <TableHead className="text-right">Outstanding</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ageing.rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>
                        <Link href={`/residents/${row.resident.id}`} className="font-medium hover:text-primary">
                          {row.resident.fullName}
                        </Link>
                        <div className="text-xs text-muted-foreground">{row.resident.phone}</div>
                      </TableCell>
                      <TableCell>
                        <Link href={`/documents/invoice/${row.id}`} className="hover:text-primary">
                          {row.number}
                        </Link>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">{formatDate(row.dueDate)}</TableCell>
                      <TableCell className={cn("text-right tabular-nums", row.daysOverdue > 30 && "font-medium text-destructive")}>
                        {row.daysOverdue > 0 ? row.daysOverdue : "—"}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        <Money paise={row.outstandingPaise} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Section>
      </div>
    </>
  );
}
