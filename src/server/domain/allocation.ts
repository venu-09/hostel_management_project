import type { Paise } from "./money";

export interface OpenInvoice {
  id: string;
  outstandingPaise: Paise;
  dueDate: Date;
  number: string;
}

export interface Allocation {
  invoiceId: string;
  amountPaise: Paise;
}

/**
 * Applies available credit to open invoices, oldest due date first
 * (ties broken by invoice number for determinism). Whatever is left over
 * stays as advance credit for future invoices.
 */
export function allocateFifo(
  availablePaise: Paise,
  invoices: readonly OpenInvoice[],
): { allocations: Allocation[]; remainingPaise: Paise } {
  if (!Number.isInteger(availablePaise) || availablePaise < 0) {
    throw new Error("Available credit must be a non-negative integer amount of paise");
  }
  const ordered = [...invoices]
    .filter((invoice) => invoice.outstandingPaise > 0)
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime() || a.number.localeCompare(b.number));

  const allocations: Allocation[] = [];
  let remainingPaise = availablePaise;
  for (const invoice of ordered) {
    if (remainingPaise === 0) break;
    const amountPaise = Math.min(remainingPaise, invoice.outstandingPaise);
    allocations.push({ invoiceId: invoice.id, amountPaise });
    remainingPaise -= amountPaise;
  }
  return { allocations, remainingPaise };
}
