import { diffDays, dueDateForPeriod, maxDate, minDate, periodBounds } from "./dates";
import { roundToRupee, type Paise } from "./money";

export interface ProrationInput {
  monthlyRentPaise: Paise;
  /** First night of the stay. */
  stayStart: Date;
  /** Last night of the stay (inclusive); null while the stay is open-ended. */
  stayEnd: Date | null;
  /** Billing period, "YYYY-MM". */
  period: string;
}

export interface ProrationResult {
  billableDays: number;
  daysInPeriod: number;
  amountPaise: Paise;
  isFullPeriod: boolean;
}

/**
 * Rent for one billing period. A stay covering the whole month pays the
 * monthly rent exactly; a partial month pays rent × days / days-in-month,
 * rounded to the nearest rupee.
 */
export function prorateRent({ monthlyRentPaise, stayStart, stayEnd, period }: ProrationInput): ProrationResult {
  const bounds = periodBounds(period);
  const from = maxDate(stayStart, bounds.start);
  const to = stayEnd ? minDate(stayEnd, bounds.end) : bounds.end;
  const billableDays = Math.max(0, diffDays(from, to) + 1);
  const isFullPeriod = billableDays === bounds.days;
  const amountPaise = isFullPeriod
    ? monthlyRentPaise
    : roundToRupee((monthlyRentPaise * billableDays) / bounds.days);
  return { billableDays, daysInPeriod: bounds.days, amountPaise, isFullPeriod };
}

/**
 * When a resident moves beds mid-period after that period was already billed
 * on the old bed, only the rent difference for the remaining days is charged
 * (positive) or credited (negative).
 */
export function transferRentDifference(params: {
  oldRentPaise: Paise;
  newRentPaise: Paise;
  effectiveDate: Date;
  period: string;
}): { remainingDays: number; amountPaise: Paise } {
  const bounds = periodBounds(params.period);
  const remainingDays = Math.max(0, diffDays(maxDate(params.effectiveDate, bounds.start), bounds.end) + 1);
  const amountPaise = roundToRupee(
    ((params.newRentPaise - params.oldRentPaise) * remainingDays) / bounds.days,
  );
  return { remainingDays, amountPaise };
}

export type InvoiceStatusValue = "ISSUED" | "PARTIAL" | "PAID" | "VOID";

/** Derives an invoice status from its total and the amount allocated to it. */
export function invoiceStatusFor(totalPaise: Paise, paidPaise: Paise, isVoid = false): InvoiceStatusValue {
  if (isVoid) return "VOID";
  if (paidPaise >= totalPaise) return "PAID";
  if (paidPaise > 0) return "PARTIAL";
  return "ISSUED";
}

/**
 * Issue and due dates of a cycle invoice. Rent is due on the property's due
 * day, but never before the resident moved in; an invoice generated late is
 * dated no later than its due date so ageing stays truthful.
 */
export function cycleInvoiceDates(params: { period: string; dueDay: number; stayStart: Date; today: Date }): {
  issueDate: Date;
  dueDate: Date;
} {
  const dueDate = maxDate(dueDateForPeriod(params.period, params.dueDay), params.stayStart);
  return { dueDate, issueDate: minDate(params.today, dueDate) };
}
