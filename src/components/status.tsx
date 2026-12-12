import { cn } from "@/lib/utils";

type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "primary";

const TONES: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground border-transparent",
  success: "bg-success/12 text-success border-success/25",
  warning: "bg-warning/15 text-amber-700 dark:text-amber-400 border-warning/35",
  danger: "bg-destructive/10 text-destructive border-destructive/25",
  info: "bg-info/10 text-info border-info/25",
  primary: "bg-primary/10 text-primary border-primary/25",
};

/** Status pill: always text + colour, never colour alone (WCAG). */
export function Pill({ tone = "neutral", children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const MAP = {
  bed: {
    VACANT: ["success", "Vacant"],
    RESERVED: ["info", "Reserved"],
    OCCUPIED: ["primary", "Occupied"],
    MAINTENANCE: ["warning", "Maintenance"],
  },
  resident: {
    PROSPECT: ["info", "Prospect"],
    ACTIVE: ["success", "Active"],
    NOTICE: ["warning", "On notice"],
    CHECKED_OUT: ["neutral", "Checked out"],
  },
  invoice: {
    ISSUED: ["warning", "Unpaid"],
    PARTIAL: ["info", "Partly paid"],
    PAID: ["success", "Paid"],
    VOID: ["neutral", "Void"],
    OVERDUE: ["danger", "Overdue"],
  },
  ticket: {
    OPEN: ["warning", "Open"],
    IN_PROGRESS: ["info", "In progress"],
    RESOLVED: ["success", "Resolved"],
    CLOSED: ["neutral", "Closed"],
  },
  priority: {
    LOW: ["neutral", "Low"],
    MEDIUM: ["info", "Medium"],
    HIGH: ["warning", "High"],
    URGENT: ["danger", "Urgent"],
  },
  stay: {
    RESERVED: ["info", "Reserved"],
    ACTIVE: ["success", "Active"],
    ENDED: ["neutral", "Ended"],
    CANCELLED: ["neutral", "Cancelled"],
  },
  settlement: {
    DRAFT: ["warning", "Awaiting approval"],
    APPROVED: ["info", "Approved"],
    COMPLETED: ["success", "Completed"],
  },
  payment: {
    CONFIRMED: ["success", "Confirmed"],
    REVERSED: ["danger", "Reversed"],
  },
} as const satisfies Record<string, Record<string, readonly [Tone, string]>>;

export function StatusBadge<K extends keyof typeof MAP>({ kind, value }: { kind: K; value: keyof (typeof MAP)[K] & string }) {
  const [tone, label] = (MAP[kind] as Record<string, readonly [Tone, string]>)[value] ?? ["neutral", value];
  return <Pill tone={tone}>{label}</Pill>;
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: "Cash",
  UPI: "UPI",
  BANK_TRANSFER: "Bank transfer",
  CARD: "Card",
  ADJUSTMENT: "Adjustment credit",
  DEPOSIT_ADJUSTMENT: "Deposit applied",
};

export const PROPERTY_TYPE_LABELS: Record<string, string> = { PG: "PG", HOSTEL: "Hostel", COLIVING: "Co-living" };
