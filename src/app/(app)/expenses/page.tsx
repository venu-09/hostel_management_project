import type { Metadata } from "next";
import Link from "next/link";
import { DownloadIcon, WalletIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, Money, PageHeader } from "@/components/display";
import { NativeSelect } from "@/components/forms";
import { FilterBar } from "@/components/property-filter";
import { EXPENSE_CATEGORIES } from "@/lib/validation";
import { can } from "@/server/auth/permissions";
import { requirePage } from "@/server/auth/session";
import { formatDate, parseDateOnly, toDateKey, todayDateOnly } from "@/server/domain/dates";
import { sumPaise } from "@/server/domain/money";
import { param } from "@/server/page-helpers";
import { listExpenses } from "@/server/services/operations";
import { propertyOptions } from "@/server/services/properties";
import { ExpenseDialog } from "./expense-dialog";

export const metadata: Metadata = { title: "Expenses" };

export default async function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  const ctx = await requirePage("expense.view");
  const params = await searchParams;
  const properties = await propertyOptions(ctx);
  const propertyId = properties.find((p) => p.id === param(params.property))?.id;
  const from = parseDateOnly(param(params.from) ?? "") ?? undefined;
  const to = parseDateOnly(param(params.to) ?? "") ?? undefined;
  const expenses = await listExpenses(ctx, { propertyId, from, to });
  const filtered = Boolean(propertyId || from || to);
  const query = new URLSearchParams({
    ...(propertyId ? { property: propertyId } : {}),
    ...(from ? { from: toDateKey(from) } : {}),
    ...(to ? { to: toDateKey(to) } : {}),
  });

  return (
    <>
      <PageHeader
        title="Expenses"
        description="Operating costs per property. Deposits and refunds are not expenses and never appear here."
        actions={
          <>
            <Button variant="outline" asChild>
              <a href={`/api/export/expenses?${query}`} download>
                <DownloadIcon /> CSV
              </a>
            </Button>
            {can(ctx.role, "expense.manage") && properties.length > 0 ? (
              <ExpenseDialog properties={properties} categories={EXPENSE_CATEGORIES} today={toDateKey(todayDateOnly())} />
            ) : null}
          </>
        }
      />
      <FilterBar>
        <label className="grid gap-1 text-xs text-muted-foreground">
          From
          <Input type="date" name="from" defaultValue={from ? toDateKey(from) : ""} className="w-40" />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          To
          <Input type="date" name="to" defaultValue={to ? toDateKey(to) : ""} className="w-40" />
        </label>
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
            <Link href="/expenses">Clear</Link>
          </Button>
        ) : null}
      </FilterBar>
      {expenses.length === 0 ? (
        <EmptyState icon={WalletIcon} title={filtered ? "No expenses in this range" : "No expenses recorded"} />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="hidden md:table-cell">Vendor · details</TableHead>
                <TableHead className="hidden sm:table-cell">Property</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {expenses.map((expense) => (
                <TableRow key={expense.id}>
                  <TableCell className="whitespace-nowrap">{formatDate(expense.spentOn)}</TableCell>
                  <TableCell>{expense.category}</TableCell>
                  <TableCell className="hidden max-w-72 md:table-cell">
                    {expense.vendor ?? "—"}
                    {expense.description ? <div className="truncate text-xs text-muted-foreground">{expense.description}</div> : null}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{expense.property.name}</TableCell>
                  <TableCell className="text-right font-medium">
                    <Money paise={expense.amountPaise} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={4}>{expenses.length} expense(s)</TableCell>
                <TableCell className="text-right">
                  <Money paise={sumPaise(expenses.map((e) => e.amountPaise))} />
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      )}
    </>
  );
}
