import { NextResponse, type NextRequest } from "next/server";
import { toCsv } from "@/lib/csv";
import { getSession } from "@/server/auth/session";
import { can } from "@/server/auth/permissions";
import { formatPeriod, parseDateOnly, toDateKey, todayDateOnly } from "@/server/domain/dates";
import { DomainError } from "@/server/errors";
import { listExpenses } from "@/server/services/operations";
import { duesAgeing, monthlyFinance } from "@/server/services/reports";
import { listResidents } from "@/server/services/residents";

const rupees = (paise: number) => (paise / 100).toFixed(2);

/** CSV exports (FR-16). Same services, same permission and scope checks as the pages. */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/export/[report]">) {
  const ctx = await getSession();
  if (!ctx) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const { report } = await params;
  const search = request.nextUrl.searchParams;
  const propertyId = search.get("property") || undefined;

  try {
    let rows: (string | number | null)[][];
    switch (report) {
      case "dues": {
        if (!can(ctx.role, "report.view")) return forbidden();
        const ageing = await duesAgeing(ctx, propertyId);
        rows = [
          ["invoice", "resident", "phone", "property", "due_date", "days_overdue", "outstanding_inr"],
          ...ageing.rows.map((r) => [r.number, r.resident.fullName, r.resident.phone, r.property.name, toDateKey(r.dueDate), Math.max(r.daysOverdue, 0), rupees(r.outstandingPaise)]),
        ];
        break;
      }
      case "finance": {
        if (!can(ctx.role, "report.view")) return forbidden();
        const finance = await monthlyFinance(ctx, { months: 12, propertyId });
        rows = [
          ["month", "billed_inr", "collected_inr", "expenses_inr", "net_cash_inr"],
          ...finance.rows.map((r) => [formatPeriod(r.period), rupees(r.billedPaise), rupees(r.collectedPaise), rupees(r.expensesPaise), rupees(r.netPaise)]),
        ];
        break;
      }
      case "expenses": {
        if (!can(ctx.role, "expense.view")) return forbidden();
        const expenses = await listExpenses(ctx, {
          propertyId,
          from: parseDateOnly(search.get("from") ?? "") ?? undefined,
          to: parseDateOnly(search.get("to") ?? "") ?? undefined,
        });
        rows = [
          ["date", "property", "category", "vendor", "description", "amount_inr"],
          ...expenses.map((e) => [toDateKey(e.spentOn), e.property.name, e.category, e.vendor, e.description, rupees(e.amountPaise)]),
        ];
        break;
      }
      case "residents": {
        if (!can(ctx.role, "resident.view")) return forbidden();
        const residents = await listResidents(ctx, { propertyId });
        rows = [
          ["name", "phone", "email", "status", "property", "room", "bed", "outstanding_inr"],
          ...residents.map((r) => [r.fullName, r.phone, r.email, r.status, r.property.name, r.stay?.bed.room.number ?? null, r.stay?.bed.label ?? null, rupees(r.outstandingPaise)]),
        ];
        break;
      }
      default:
        return NextResponse.json({ error: "Unknown report" }, { status: 404 });
    }
    return new NextResponse(`﻿${toCsv(rows)}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${report}-${toDateKey(todayDateOnly())}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof DomainError && (error.code === "FORBIDDEN" || error.code === "NOT_FOUND")) return forbidden();
    throw error;
  }
}

function forbidden() {
  return NextResponse.json({ error: "Not permitted" }, { status: 403 });
}
