import { db, type Tx } from "@/lib/db";
import { allocateFifo } from "@/server/domain/allocation";
import { invoiceStatusFor } from "@/server/domain/billing";
import { depositHeld } from "@/server/domain/settlement";

const OPEN_STATUSES = ["ISSUED", "PARTIAL"] as const;

/** Re-derives an invoice's paid amount and status from its allocations. */
export async function recomputeInvoice(tx: Tx, invoiceId: string): Promise<void> {
  const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  if (invoice.status === "VOID") return;
  const { _sum } = await tx.paymentAllocation.aggregate({ where: { invoiceId }, _sum: { amountPaise: true } });
  const paidPaise = _sum.amountPaise ?? 0;
  await tx.invoice.update({
    where: { id: invoiceId },
    data: { paidPaise, status: invoiceStatusFor(invoice.totalPaise, paidPaise) },
  });
}

/**
 * Applies every unallocated confirmed credit of a resident (payments,
 * adjustments, deposit applications) to their open invoices, oldest first.
 * Idempotent: running it twice changes nothing. Callers must hold the
 * resident lock (see lockResident).
 */
export async function applyCredit(tx: Tx, residentId: string): Promise<void> {
  const payments = await tx.payment.findMany({
    where: { residentId, status: "CONFIRMED" },
    orderBy: [{ receivedOn: "asc" }, { createdAt: "asc" }],
    include: { allocations: { select: { amountPaise: true } } },
  });
  const credits = payments
    .map((payment) => ({
      id: payment.id,
      unallocated: payment.amountPaise - payment.allocations.reduce((sum, a) => sum + a.amountPaise, 0),
    }))
    .filter((credit) => credit.unallocated > 0);
  if (credits.length === 0) return;

  const invoices = await tx.invoice.findMany({
    where: { residentId, status: { in: [...OPEN_STATUSES] } },
    select: { id: true, number: true, dueDate: true, totalPaise: true, paidPaise: true },
  });
  const open = invoices.map((invoice) => ({
    id: invoice.id,
    number: invoice.number,
    dueDate: invoice.dueDate,
    outstandingPaise: invoice.totalPaise - invoice.paidPaise,
  }));
  const touched = new Set<string>();

  for (const credit of credits) {
    const { allocations } = allocateFifo(credit.unallocated, open);
    for (const allocation of allocations) {
      await tx.paymentAllocation.upsert({
        where: { paymentId_invoiceId: { paymentId: credit.id, invoiceId: allocation.invoiceId } },
        create: { paymentId: credit.id, invoiceId: allocation.invoiceId, amountPaise: allocation.amountPaise },
        update: { amountPaise: { increment: allocation.amountPaise } },
      });
      const target = open.find((invoice) => invoice.id === allocation.invoiceId)!;
      target.outstandingPaise -= allocation.amountPaise;
      touched.add(allocation.invoiceId);
    }
  }
  for (const invoiceId of touched) await recomputeInvoice(tx, invoiceId);
}

export interface BalanceSummary {
  /** Unpaid amount on open invoices. */
  outstandingPaise: number;
  /** Confirmed credit not yet applied to any invoice (advance payment). */
  advanceCreditPaise: number;
  /** outstanding − advance credit. Positive means the resident owes money. */
  netBalancePaise: number;
  overdueCount: number;
  depositHeldPaise: number;
}

export async function balanceFor(residentId: string, client: Tx = db, today = new Date()): Promise<BalanceSummary> {
  const [invoices, payments, deposits] = await Promise.all([
    client.invoice.findMany({
      where: { residentId, status: { in: [...OPEN_STATUSES] } },
      select: { totalPaise: true, paidPaise: true, dueDate: true },
    }),
    client.payment.findMany({
      where: { residentId, status: "CONFIRMED" },
      select: { amountPaise: true, allocations: { select: { amountPaise: true } } },
    }),
    client.depositEntry.findMany({ where: { residentId }, select: { type: true, amountPaise: true } }),
  ]);
  const outstandingPaise = invoices.reduce((sum, invoice) => sum + invoice.totalPaise - invoice.paidPaise, 0);
  const advanceCreditPaise = payments.reduce(
    (sum, payment) => sum + payment.amountPaise - payment.allocations.reduce((s, a) => s + a.amountPaise, 0),
    0,
  );
  return {
    outstandingPaise,
    advanceCreditPaise,
    netBalancePaise: outstandingPaise - advanceCreditPaise,
    overdueCount: invoices.filter((invoice) => invoice.dueDate < today).length,
    depositHeldPaise: depositHeld(deposits),
  };
}

export type LedgerEntry = {
  id: string;
  date: Date;
  kind: "invoice" | "payment" | "adjustment" | "deposit-applied" | "reversed" | "void";
  reference: string;
  description: string;
  debitPaise: number;
  creditPaise: number;
  balancePaise: number;
  href: string | null;
};

/**
 * Chronological statement of charges and credits with a running balance.
 * Voided invoices and reversed payments are listed for transparency but do
 * not move the balance (corrections are appended, never edited away).
 */
export async function statementFor(residentId: string): Promise<LedgerEntry[]> {
  const [invoices, payments] = await Promise.all([
    db.invoice.findMany({ where: { residentId }, include: { lines: true } }),
    db.payment.findMany({ where: { residentId } }),
  ]);
  type Row = Omit<LedgerEntry, "balancePaise"> & { sortAt: number };
  const rows: Row[] = [
    ...invoices.map((invoice) => ({
      id: invoice.id,
      date: invoice.issueDate,
      sortAt: invoice.createdAt.getTime(),
      kind: (invoice.status === "VOID" ? "void" : "invoice") as LedgerEntry["kind"],
      reference: invoice.number,
      description:
        invoice.status === "VOID"
          ? `Voided — ${invoice.voidReason ?? ""}`.trim()
          : invoice.lines.map((line) => line.description).join(", "),
      debitPaise: invoice.status === "VOID" ? 0 : invoice.totalPaise,
      creditPaise: 0,
      href: `/documents/invoice/${invoice.id}`,
    })),
    ...payments.map((payment) => {
      const reversed = payment.status === "REVERSED";
      const kind: LedgerEntry["kind"] = reversed
        ? "reversed"
        : payment.method === "ADJUSTMENT"
          ? "adjustment"
          : payment.method === "DEPOSIT_ADJUSTMENT"
            ? "deposit-applied"
            : "payment";
      const label =
        kind === "adjustment"
          ? `Adjustment credit — ${payment.reference ?? ""}`
          : kind === "deposit-applied"
            ? "Deposit applied to dues"
            : `Payment (${payment.method.replace("_", " ").toLowerCase()})${payment.reference ? ` · ${payment.reference}` : ""}`;
      return {
        id: payment.id,
        date: payment.receivedOn,
        sortAt: payment.createdAt.getTime(),
        kind,
        reference: payment.receiptNumber,
        description: reversed ? `Reversed — ${payment.reversedReason ?? ""}` : label,
        debitPaise: 0,
        creditPaise: reversed ? 0 : payment.amountPaise,
        href: `/documents/receipt/${payment.id}`,
      };
    }),
  ];
  rows.sort((a, b) => a.date.getTime() - b.date.getTime() || a.sortAt - b.sortAt);
  let balance = 0;
  return rows.map(({ sortAt: _sortAt, ...row }) => {
    balance += row.debitPaise - row.creditPaise;
    return { ...row, balancePaise: balance };
  });
}
