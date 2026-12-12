import { z } from "zod";
import { db } from "@/lib/db";
import { assertCan, assertPropertyAccess, type Ctx } from "@/server/auth/context";
import { parseCsv } from "@/lib/csv";
import { residentSchema, rupees } from "@/lib/validation";
import { todayDateOnly } from "@/server/domain/dates";
import { formatINR } from "@/server/domain/money";
import { notFound } from "@/server/errors";
import { applyCredit } from "./ledger";
import { audit, lockResident, nextNumber } from "./shared";

export const IMPORT_COLUMNS = [
  "full_name",
  "phone",
  "email",
  "emergency_contact_name",
  "emergency_contact_phone",
  "occupation",
  "opening_balance",
] as const;

export const IMPORT_TEMPLATE = `${IMPORT_COLUMNS.join(",")}
Aarav Sharma,9876543210,aarav@example.com,Rakesh Sharma,9812345678,Student,0
Diya Patel,+91 98765 43211,,Meena Patel,9898989898,Software engineer,2500
`;

const MAX_ROWS = 500;

const rowSchema = residentSchema
  .omit({ propertyId: true, idType: true, idLast4: true, notes: true })
  .extend({ openingBalancePaise: rupees("Opening balance", { allowZero: true }) });

export type ImportRowResult =
  | { line: number; status: "ok"; name: string; phone: string; openingBalancePaise: number }
  | { line: number; status: "duplicate"; name: string; phone: string; reason: string }
  | { line: number; status: "error"; name: string; errors: string[] };

export interface ImportReport {
  dryRun: boolean;
  rows: ImportRowResult[];
  valid: number;
  duplicates: number;
  errors: number;
  created: number;
  openingBalanceTotalPaise: number;
}

/**
 * Bulk resident migration (FR-05). A dry run validates and reports without
 * writing anything. A real run creates only valid, non-duplicate rows, so
 * importing the same file twice never creates duplicates.
 */
export async function importResidents(
  ctx: Ctx,
  input: { propertyId: string; csv: string; dryRun: boolean },
): Promise<ImportReport> {
  assertCan(ctx, "resident.import");
  assertPropertyAccess(ctx, input.propertyId);
  const property = await db.property.findFirst({
    where: { id: input.propertyId, organizationId: ctx.organizationId, archivedAt: null },
  });
  if (!property) throw notFound("Property");

  const { header, rows } = parseCsv(input.csv);
  const missing = ["full_name", "phone"].filter((column) => !header.includes(column));
  if (missing.length > 0) {
    return {
      dryRun: input.dryRun,
      rows: [{ line: 1, status: "error", name: "Header", errors: [`Missing required column(s): ${missing.join(", ")}`] }],
      valid: 0,
      duplicates: 0,
      errors: 1,
      created: 0,
      openingBalanceTotalPaise: 0,
    };
  }
  if (rows.length > MAX_ROWS) {
    return {
      dryRun: input.dryRun,
      rows: [{ line: 1, status: "error", name: "File", errors: [`At most ${MAX_ROWS} rows per import.`] }],
      valid: 0,
      duplicates: 0,
      errors: 1,
      created: 0,
      openingBalanceTotalPaise: 0,
    };
  }

  const existing = new Set(
    (await db.resident.findMany({ where: { organizationId: ctx.organizationId }, select: { phone: true } })).map(
      (r) => r.phone,
    ),
  );
  const seenInFile = new Map<string, number>();
  const results: ImportRowResult[] = [];
  const toCreate: (z.infer<typeof rowSchema> & { line: number })[] = [];

  rows.forEach((cells, index) => {
    const line = index + 2; // header is line 1
    const record = Object.fromEntries(header.map((column, i) => [column, cells[i] ?? ""]));
    const parsed = rowSchema.safeParse({
      fullName: record.full_name,
      phone: record.phone,
      email: record.email,
      emergencyContactName: record.emergency_contact_name,
      emergencyContactPhone: record.emergency_contact_phone,
      occupation: record.occupation,
      openingBalancePaise: record.opening_balance?.trim() || "0",
    });
    const name = record.full_name?.trim() || `Row ${line}`;
    if (!parsed.success) {
      results.push({ line, status: "error", name, errors: parsed.error.issues.map((issue) => issue.message) });
      return;
    }
    const { phone } = parsed.data;
    if (existing.has(phone)) {
      results.push({ line, status: "duplicate", name, phone, reason: "Already registered" });
      return;
    }
    if (seenInFile.has(phone)) {
      results.push({ line, status: "duplicate", name, phone, reason: `Same phone as line ${seenInFile.get(phone)}` });
      return;
    }
    seenInFile.set(phone, line);
    results.push({ line, status: "ok", name, phone, openingBalancePaise: parsed.data.openingBalancePaise });
    toCreate.push({ ...parsed.data, line });
  });

  const report: ImportReport = {
    dryRun: input.dryRun,
    rows: results,
    valid: toCreate.length,
    duplicates: results.filter((r) => r.status === "duplicate").length,
    errors: results.filter((r) => r.status === "error").length,
    created: 0,
    openingBalanceTotalPaise: toCreate.reduce((sum, row) => sum + row.openingBalancePaise, 0),
  };
  if (input.dryRun || toCreate.length === 0) return report;

  await db.$transaction(
    async (tx) => {
      for (const { line: _line, openingBalancePaise, ...data } of toCreate) {
        const resident = await tx.resident.create({
          data: { ...data, organizationId: ctx.organizationId, propertyId: property.id, notes: "Imported" },
        });
        if (openingBalancePaise > 0) {
          await lockResident(tx, resident.id);
          const number = await nextNumber(tx, ctx.organizationId, "INV");
          const today = todayDateOnly();
          await tx.invoice.create({
            data: {
              organizationId: ctx.organizationId,
              propertyId: property.id,
              residentId: resident.id,
              number,
              issueDate: today,
              dueDate: today,
              totalPaise: openingBalancePaise,
              createdById: ctx.userId,
              lines: {
                create: [{ kind: "OPENING_BALANCE", description: "Opening balance (migrated)", amountPaise: openingBalancePaise }],
              },
            },
          });
          await applyCredit(tx, resident.id);
        }
      }
      await audit(tx, ctx, {
        action: "resident.imported",
        entityType: "Property",
        entityId: property.id,
        summary: `Imported ${toCreate.length} resident(s) into ${property.name}; opening balances ${formatINR(report.openingBalanceTotalPaise)}`,
      });
    },
    { maxWait: 10_000, timeout: 60_000 },
  );
  report.created = toCreate.length;
  return report;
}
