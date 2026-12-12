/**
 * Money helpers. All amounts are integer paise (1 INR = 100 paise) so that
 * arithmetic is exact; floats only appear at the edges (parsing / display).
 */

export type Paise = number;

const RUPEE_PATTERN = /^\d{1,9}(\.\d{1,2})?$/;

/** Parses a user-entered rupee amount ("1500", "1,500.50") into paise. Returns null when invalid. */
export function parseRupees(input: string | number | null | undefined): Paise | null {
  if (input === null || input === undefined) return null;
  const text = String(input).replace(/[,\s₹]/g, "");
  if (!RUPEE_PATTERN.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

/** Converts paise to a plain rupee string suitable for form inputs ("1500" or "1500.50"). */
export function paiseToRupeeInput(paise: Paise): string {
  const rupees = Math.trunc(paise / 100);
  const rest = Math.abs(paise % 100);
  return rest === 0 ? String(rupees) : `${rupees}.${String(rest).padStart(2, "0")}`;
}

const inrWhole = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const inrFraction = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Formats paise as Indian rupees, e.g. 150000 -> "₹1,500", 150050 -> "₹1,500.50". */
export function formatINR(paise: Paise): string {
  const formatter = paise % 100 === 0 ? inrWhole : inrFraction;
  return formatter.format(paise / 100);
}

/** Rounds to the nearest whole rupee (half away from zero) — the billing rounding policy. */
export function roundToRupee(paise: number): Paise {
  const sign = paise < 0 ? -1 : 1;
  return sign * Math.round(Math.abs(paise) / 100) * 100;
}

export function sumPaise(values: readonly Paise[]): Paise {
  return values.reduce((total, value) => total + value, 0);
}
