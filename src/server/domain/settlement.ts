import { addDays, maxDate } from "./dates";
import { sumPaise, type Paise } from "./money";

export interface SettlementInput {
  depositHeldPaise: Paise;
  deductions: readonly { description: string; amountPaise: Paise }[];
  outstandingDuesPaise: Paise;
  applyDepositToDues: boolean;
}

export interface SettlementResult {
  deductionsPaise: Paise;
  appliedToDuesPaise: Paise;
  refundPaise: Paise;
}

export class SettlementRuleError extends Error {}

/**
 * Deposit settlement at checkout (PRD FR-10):
 *   refund = deposit held − authorised deductions − deposit applied to unpaid dues
 * The refund can never be negative; deductions larger than the deposit must be
 * billed as an invoice instead of silently netting the deposit below zero.
 */
export function computeSettlement(input: SettlementInput): SettlementResult {
  const { depositHeldPaise, deductions, outstandingDuesPaise, applyDepositToDues } = input;
  for (const item of deductions) {
    if (!Number.isInteger(item.amountPaise) || item.amountPaise <= 0) {
      throw new SettlementRuleError(`Deduction "${item.description}" must be a positive amount`);
    }
  }
  const deductionsPaise = sumPaise(deductions.map((item) => item.amountPaise));
  if (deductionsPaise > depositHeldPaise) {
    throw new SettlementRuleError(
      "Deductions exceed the deposit held. Raise an invoice for the difference instead.",
    );
  }
  const afterDeductions = depositHeldPaise - deductionsPaise;
  const appliedToDuesPaise = applyDepositToDues
    ? Math.min(afterDeductions, Math.max(outstandingDuesPaise, 0))
    : 0;
  return {
    deductionsPaise,
    appliedToDuesPaise,
    refundPaise: afterDeductions - appliedToDuesPaise,
  };
}

/**
 * Earliest permitted exit date for a notice: the notice date plus the
 * property's notice period, or the resident's requested date if later.
 */
export function computeExitDate(noticeDate: Date, noticePeriodDays: number, requestedExit?: Date | null): Date {
  const earliest = addDays(noticeDate, noticePeriodDays);
  return requestedExit ? maxDate(earliest, requestedExit) : earliest;
}

/** Balance of a resident's deposit account from its ledger entries. */
export function depositHeld(entries: readonly { type: string; amountPaise: Paise }[]): Paise {
  return entries.reduce(
    (held, entry) => (entry.type === "COLLECTED" ? held + entry.amountPaise : held - entry.amountPaise),
    0,
  );
}
