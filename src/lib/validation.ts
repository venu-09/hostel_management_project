import { z } from "zod";
import { parseDateOnly, isValidPeriod } from "@/server/domain/dates";
import { parseRupees } from "@/server/domain/money";

/* ---------- reusable field schemas ---------- */

const text = (label: string, max = 120) =>
  z.string({ error: `${label} is required` }).trim().min(1, `${label} is required`).max(max, `${label} is too long`);

const optionalText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max, "Too long")
    .optional()
    .transform((value) => (value ? value : undefined));

/** Rupee amount entered by a user, converted to integer paise. */
export const rupees = (label: string, { allowZero = false } = {}) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
    .transform((value, ctx) => {
      const paise = parseRupees(value);
      if (paise === null) {
        ctx.addIssue({ code: "custom", message: `${label} must be a valid amount, e.g. 8500 or 8500.50` });
        return z.NEVER;
      }
      if (!allowZero && paise === 0) {
        ctx.addIssue({ code: "custom", message: `${label} must be greater than zero` });
        return z.NEVER;
      }
      return paise;
    });

export const dateOnly = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .transform((value, ctx) => {
      const date = parseDateOnly(value);
      if (!date) {
        ctx.addIssue({ code: "custom", message: `${label} must be a valid date` });
        return z.NEVER;
      }
      return date;
    });

const optionalDate = (label: string) =>
  z
    .string()
    .trim()
    .optional()
    .transform((value, ctx) => {
      if (!value) return undefined;
      const date = parseDateOnly(value);
      if (!date) {
        ctx.addIssue({ code: "custom", message: `${label} must be a valid date` });
        return z.NEVER;
      }
      return date;
    });

/** Indian mobile numbers: accepts "+91 98765 43210", "098765-43210", stores "9876543210". */
export const phone = (label = "Phone") =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .transform((value, ctx) => {
      let digits = value.replace(/\D/g, "");
      if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
      if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
      if (!/^[6-9]\d{9}$/.test(digits)) {
        ctx.addIssue({ code: "custom", message: `${label} must be a valid 10-digit Indian mobile number` });
        return z.NEVER;
      }
      return digits;
    });

const optionalPhone = (label: string) =>
  z
    .string()
    .trim()
    .optional()
    .pipe(z.union([z.literal("").transform(() => undefined), z.undefined(), phone(label)]));

const email = z.string().trim().toLowerCase().email("Enter a valid email address").max(160);
const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .optional()
  .pipe(z.union([z.literal("").transform(() => undefined), z.undefined(), email]));

const password = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password is too long")
  .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), "Password must contain letters and numbers");

const id = z.string().trim().min(1, "Missing identifier").max(64);
const idempotencyKey = z.string().trim().min(8, "Missing submission key").max(64);
const intInRange = (label: string, min: number, max: number) =>
  z.coerce
    .number({ error: `${label} must be a number` })
    .int(`${label} must be a whole number`)
    .min(min, `${label} must be at least ${min}`)
    .max(max, `${label} must be at most ${max}`);

const checkbox = z
  .union([z.literal("on"), z.literal("true"), z.literal("false"), z.literal("")])
  .optional()
  .transform((value) => value === "on" || value === "true");

/* ---------- auth ---------- */

export const registerSchema = z.object({
  organizationName: text("Organization name", 80),
  name: text("Your name", 80),
  email,
  password,
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Password is required"),
});

export const acceptInviteSchema = z
  .object({ token: z.string().min(10), password, confirmPassword: z.string() })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

/* ---------- properties ---------- */

export const PROPERTY_TYPES = ["PG", "HOSTEL", "COLIVING"] as const;

export const propertySchema = z.object({
  name: text("Property name", 80),
  type: z.enum(PROPERTY_TYPES, { error: "Choose a property type" }),
  address: text("Address", 200),
  city: text("City", 60),
  noticePeriodDays: intInRange("Notice period", 0, 180),
  dueDay: intInRange("Rent due day", 1, 28),
  lateFeePaise: rupees("Late fee", { allowZero: true }),
});

export const roomSchema = z.object({
  propertyId: id,
  number: text("Room number", 20),
  floor: intInRange("Floor", -2, 200),
  roomType: text("Room type", 40),
  bedCount: intInRange("Number of beds", 1, 20),
  monthlyRentPaise: rupees("Rent per bed"),
});

export const bedSchema = z.object({
  roomId: id,
  label: text("Bed label", 20),
  monthlyRentPaise: rupees("Rent"),
});

export const bedUpdateSchema = z
  .object({
    bedId: id,
    monthlyRentPaise: rupees("Rent"),
    block: z.enum(["NONE", "MAINTENANCE"]),
    blockReason: optionalText(200),
  })
  .refine((data) => data.block === "NONE" || data.blockReason, {
    message: "Give a reason for taking the bed out of service",
    path: ["blockReason"],
  });

/* ---------- residents & stays ---------- */

export const ID_TYPES = ["Aadhaar", "PAN", "Passport", "Driving licence", "Voter ID", "College ID", "Other"] as const;

export const residentSchema = z.object({
  propertyId: id,
  fullName: text("Full name", 100),
  phone: phone(),
  email: optionalEmail,
  idType: z
    .union([z.enum(ID_TYPES), z.literal("")])
    .optional()
    .transform((value) => value || undefined),
  idLast4: z
    .string()
    .trim()
    .optional()
    .transform((value) => value?.toUpperCase() || undefined)
    .refine((value) => !value || /^[A-Z0-9]{4}$/.test(value), "Enter exactly the last 4 characters"),
  emergencyContactName: optionalText(100),
  emergencyContactPhone: optionalPhone("Emergency contact phone"),
  occupation: optionalText(100),
  notes: optionalText(1000),
});

export const allocationSchema = z.object({
  residentId: id,
  bedId: id,
  startDate: dateOnly("Start date"),
  monthlyRentPaise: rupees("Monthly rent"),
  depositPaise: rupees("Deposit", { allowZero: true }),
  mode: z.enum(["RESERVE", "CHECK_IN"]),
});

export const transferSchema = z.object({
  stayId: id,
  bedId: id,
  effectiveDate: dateOnly("Effective date"),
  monthlyRentPaise: rupees("New monthly rent"),
  reason: text("Reason", 300),
});

export const noticeSchema = z.object({
  stayId: id,
  noticeDate: dateOnly("Notice date"),
  requestedExitDate: optionalDate("Requested exit date"),
});

/* ---------- billing & payments ---------- */

export const cycleSchema = z.object({
  propertyId: id,
  period: z.string().trim().refine(isValidPeriod, "Choose a billing month"),
});

export const adhocInvoiceSchema = z.object({
  residentId: id,
  kind: z.enum(["EXTRA", "LATE_FEE"]),
  description: text("Description", 200),
  amountPaise: rupees("Amount"),
  dueDate: dateOnly("Due date"),
});

export const PAYMENT_METHODS = ["CASH", "UPI", "BANK_TRANSFER", "CARD"] as const;

export const paymentSchema = z
  .object({
    residentId: id,
    amountPaise: rupees("Amount"),
    method: z.enum(PAYMENT_METHODS, { error: "Choose a payment method" }),
    reference: optionalText(100),
    receivedOn: dateOnly("Received date"),
    note: optionalText(300),
    idempotencyKey,
  })
  .refine((data) => data.method === "CASH" || data.reference, {
    message: "A transaction reference is required for non-cash payments",
    path: ["reference"],
  });

export const adjustmentSchema = z.object({
  residentId: id,
  amountPaise: rupees("Amount"),
  reason: text("Reason", 300),
  idempotencyKey,
});

export const depositSchema = z.object({
  residentId: id,
  amountPaise: rupees("Amount"),
  method: z.enum(PAYMENT_METHODS),
  reference: optionalText(100),
  idempotencyKey,
});

export const reversePaymentSchema = z.object({ paymentId: id, reason: text("Reason", 300) });
export const voidInvoiceSchema = z.object({ invoiceId: id, reason: text("Reason", 300) });

/* ---------- checkout ---------- */

const deductionItem = z.object({ description: text("Deduction description", 120), amountPaise: z.number().int().positive() });

export const settlementSchema = z.object({
  stayId: id,
  items: z
    .string()
    .default("[]")
    .transform((value, ctx) => {
      try {
        return JSON.parse(value) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "Deductions could not be read" });
        return z.NEVER;
      }
    })
    .pipe(z.array(deductionItem).max(20, "At most 20 deductions")),
  applyDepositToDues: checkbox,
});

export const completeCheckoutSchema = z.object({
  settlementId: id,
  exitDate: dateOnly("Exit date"),
  refundMethod: z.enum(PAYMENT_METHODS),
  refundReference: optionalText(100),
});

/* ---------- operations ---------- */

export const EXPENSE_CATEGORIES = [
  "Electricity",
  "Water",
  "Internet",
  "Groceries & food",
  "Repairs & maintenance",
  "Housekeeping",
  "Salaries",
  "Rent / lease",
  "Supplies",
  "Other",
] as const;

export const expenseSchema = z.object({
  propertyId: id,
  category: z.enum(EXPENSE_CATEGORIES, { error: "Choose a category" }),
  vendor: optionalText(100),
  description: optionalText(300),
  amountPaise: rupees("Amount"),
  spentOn: dateOnly("Date"),
});

export const TICKET_CATEGORIES = ["Plumbing", "Electrical", "Furniture", "Cleaning", "Internet", "Appliance", "Security", "Other"] as const;
export const TICKET_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export const TICKET_STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const;

export const ticketSchema = z.object({
  propertyId: id.optional(),
  roomId: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined),
  category: z.enum(TICKET_CATEGORIES, { error: "Choose a category" }),
  priority: z.enum(TICKET_PRIORITIES).default("MEDIUM"),
  title: text("Title", 120),
  description: text("Description", 2000),
});

export const ticketUpdateSchema = z.object({
  ticketId: id,
  status: z.enum(TICKET_STATUSES).optional(),
  assigneeId: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
  note: optionalText(1000),
});

export const announcementSchema = z.object({
  propertyId: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value && value !== "ALL" ? value : undefined)),
  title: text("Title", 120),
  body: text("Message", 3000),
  audience: z.enum(["EVERYONE", "RESIDENTS", "STAFF"]),
  pinned: checkbox,
});

export const staffInviteSchema = z.object({
  name: text("Name", 80),
  email,
  role: z.enum(["MANAGER", "ACCOUNTANT", "MAINTENANCE"], { error: "Choose a role" }),
  propertyIds: z.array(id).min(1, "Assign at least one property"),
});

export const staffUpdateSchema = z.object({
  userId: id,
  role: z.enum(["MANAGER", "ACCOUNTANT", "MAINTENANCE"]),
  propertyIds: z.array(id).min(1, "Assign at least one property"),
});

/* ---------- helpers ---------- */

/** Converts FormData to a plain object; keys ending in [] become arrays. */
export function formToObject(formData: FormData): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of formData.entries()) {
    if (key.startsWith("$ACTION")) continue;
    if (typeof value !== "string") continue;
    if (key.endsWith("[]")) {
      const name = key.slice(0, -2);
      result[name] = [...((result[name] as string[]) ?? []), value];
    } else {
      result[key] = value;
    }
  }
  return result;
}

export type FieldErrors = Record<string, string>;

export function flattenErrors(error: z.ZodError): FieldErrors {
  const fields: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    fields[key] ??= issue.message;
  }
  return fields;
}
