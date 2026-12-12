import { db } from "@/lib/db";
import { assertCan, type Ctx, scopeTo } from "@/server/auth/context";
import { deriveBedState, summarizeOccupancy } from "@/server/domain/beds";
import { addDays, periodBounds, periodOf, shiftPeriod, todayDateOnly } from "@/server/domain/dates";
import { depositHeld } from "@/server/domain/settlement";

/** Methods that represent money actually received (credits/adjustments excluded). */
export const CASH_METHODS = ["CASH", "UPI", "BANK_TRANSFER", "CARD"] as const;

/**
 * Command-centre numbers (FR-16). Every figure is computed from the same
 * records the detail pages list, so dashboard counts match drill-downs.
 */
export async function dashboard(ctx: Ctx, propertyId?: string) {
  assertCan(ctx, "dashboard.view");
  const base = scopeTo(ctx, propertyId);
  const today = todayDateOnly();
  const period = periodOf(today);
  const { start, end } = periodBounds(period);

  const [beds, openInvoices, monthPayments, monthExpenses, arrivals, departures, tickets, recentPayments, deposits] =
    await Promise.all([
      db.bed.findMany({
        where: { ...base, property: { archivedAt: null } },
        select: { block: true, stays: { where: { status: { in: ["RESERVED", "ACTIVE"] } }, select: { status: true } } },
      }),
      db.invoice.findMany({
        where: { ...base, status: { in: ["ISSUED", "PARTIAL"] } },
        select: { totalPaise: true, paidPaise: true, dueDate: true },
      }),
      db.payment.aggregate({
        where: { ...base, status: "CONFIRMED", method: { in: [...CASH_METHODS] }, receivedOn: { gte: start, lte: end } },
        _sum: { amountPaise: true },
        _count: true,
      }),
      db.expense.aggregate({ where: { ...base, spentOn: { gte: start, lte: end } }, _sum: { amountPaise: true } }),
      db.stay.findMany({
        where: { ...base, status: "RESERVED", startDate: { lte: addDays(today, 7) } },
        orderBy: { startDate: "asc" },
        take: 8,
        include: { resident: { select: { id: true, fullName: true } }, bed: { include: { room: true } } },
      }),
      db.stay.findMany({
        where: { ...base, status: "ACTIVE", expectedExitDate: { not: null, lte: addDays(today, 30) } },
        orderBy: { expectedExitDate: "asc" },
        take: 8,
        include: { resident: { select: { id: true, fullName: true } }, bed: { include: { room: true } }, settlement: true },
      }),
      db.ticket.findMany({
        where: { ...base, status: { in: ["OPEN", "IN_PROGRESS"] } },
        select: { id: true, number: true, title: true, priority: true, status: true, createdAt: true },
        orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
      }),
      db.payment.findMany({
        where: { ...base, method: { in: [...CASH_METHODS] } },
        orderBy: { createdAt: "desc" },
        take: 6,
        include: { resident: { select: { id: true, fullName: true } } },
      }),
      db.depositEntry.findMany({
        where: { organizationId: ctx.organizationId, resident: base },
        select: { type: true, amountPaise: true },
      }),
    ]);

  const occupancy = summarizeOccupancy(
    beds.map((bed) => deriveBedState(bed.block, bed.stays[0]?.status as "RESERVED" | "ACTIVE" | undefined)),
  );
  const outstanding = openInvoices.reduce((sum, i) => sum + i.totalPaise - i.paidPaise, 0);
  const overdue = openInvoices.filter((i) => i.dueDate < today);

  return {
    period,
    occupancy,
    outstandingPaise: outstanding,
    overduePaise: overdue.reduce((sum, i) => sum + i.totalPaise - i.paidPaise, 0),
    overdueCount: overdue.length,
    collectedThisMonthPaise: monthPayments._sum.amountPaise ?? 0,
    paymentsThisMonth: monthPayments._count,
    expensesThisMonthPaise: monthExpenses._sum.amountPaise ?? 0,
    depositsHeldPaise: depositHeld(deposits),
    arrivals,
    departures,
    openTickets: tickets,
    urgentTickets: tickets.filter((t) => t.priority === "URGENT" || t.priority === "HIGH"),
    recentPayments,
  };
}

/** Collections, billing and expenses per month for the last `months` periods (cash view). */
export async function monthlyFinance(ctx: Ctx, { months = 6, propertyId }: { months?: number; propertyId?: string } = {}) {
  assertCan(ctx, "report.view");
  const base = scopeTo(ctx, propertyId);
  const current = periodOf(todayDateOnly());
  const periods = Array.from({ length: months }, (_, i) => shiftPeriod(current, i - months + 1));
  const from = periodBounds(periods[0]).start;
  const to = periodBounds(periods[periods.length - 1]).end;

  const [payments, invoices, expenses] = await Promise.all([
    db.payment.findMany({
      where: { ...base, status: "CONFIRMED", method: { in: [...CASH_METHODS] }, receivedOn: { gte: from, lte: to } },
      select: { amountPaise: true, receivedOn: true, method: true },
    }),
    db.invoice.findMany({
      where: { ...base, status: { not: "VOID" }, issueDate: { gte: from, lte: to } },
      select: { totalPaise: true, issueDate: true },
    }),
    db.expense.findMany({
      where: { ...base, spentOn: { gte: from, lte: to } },
      select: { amountPaise: true, spentOn: true, category: true },
    }),
  ]);

  const rows = periods.map((period) => {
    const collected = payments.filter((p) => periodOf(p.receivedOn) === period).reduce((s, p) => s + p.amountPaise, 0);
    const billed = invoices.filter((i) => periodOf(i.issueDate) === period).reduce((s, i) => s + i.totalPaise, 0);
    const spent = expenses.filter((e) => periodOf(e.spentOn) === period).reduce((s, e) => s + e.amountPaise, 0);
    return { period, billedPaise: billed, collectedPaise: collected, expensesPaise: spent, netPaise: collected - spent };
  });

  const byMethod = CASH_METHODS.map((method) => ({
    method,
    amountPaise: payments.filter((p) => p.method === method).reduce((s, p) => s + p.amountPaise, 0),
  }));
  const categories = [...new Set(expenses.map((e) => e.category))];
  const byCategory = categories
    .map((category) => ({
      category,
      amountPaise: expenses.filter((e) => e.category === category).reduce((s, e) => s + e.amountPaise, 0),
    }))
    .sort((a, b) => b.amountPaise - a.amountPaise);

  return { rows, byMethod, byCategory };
}

/** Outstanding invoices bucketed by days past due. */
export async function duesAgeing(ctx: Ctx, propertyId?: string) {
  assertCan(ctx, "report.view");
  const today = todayDateOnly();
  const invoices = await db.invoice.findMany({
    where: { ...scopeTo(ctx, propertyId), status: { in: ["ISSUED", "PARTIAL"] } },
    include: { resident: { select: { id: true, fullName: true, phone: true } }, property: { select: { name: true } } },
    orderBy: { dueDate: "asc" },
  });
  const buckets = [
    { label: "Not yet due", min: -Infinity, max: 0 },
    { label: "1–30 days", min: 1, max: 30 },
    { label: "31–60 days", min: 31, max: 60 },
    { label: "Over 60 days", min: 61, max: Infinity },
  ].map((bucket) => ({ ...bucket, amountPaise: 0, count: 0 }));

  const rows = invoices.map((invoice) => {
    const daysOverdue = Math.round((today.getTime() - invoice.dueDate.getTime()) / 86_400_000);
    const outstandingPaise = invoice.totalPaise - invoice.paidPaise;
    const bucket = buckets.find((b) => daysOverdue >= b.min && daysOverdue <= b.max)!;
    bucket.amountPaise += outstandingPaise;
    bucket.count += 1;
    return { ...invoice, daysOverdue, outstandingPaise };
  });
  return { buckets, rows };
}
