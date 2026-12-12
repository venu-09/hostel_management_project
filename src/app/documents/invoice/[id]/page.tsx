import type { Metadata } from "next";
import { StatusBadge } from "@/components/status";
import { can } from "@/server/auth/permissions";
import { requirePage } from "@/server/auth/session";
import { formatDate, formatPeriod, todayDateOnly } from "@/server/domain/dates";
import { formatINR } from "@/server/domain/money";
import { loadOr404 } from "@/server/page-helpers";
import { getInvoice } from "@/server/services/billing";
import { VoidInvoiceButton } from "../../document-actions";
import { DocumentToolbar, Sheet } from "../../document-toolbar";

export const metadata: Metadata = { title: "Invoice" };

export default async function InvoiceDocument({ params }: PageProps<"/documents/invoice/[id]">) {
  const ctx = await requirePage();
  const { id } = await params;
  const invoice = await loadOr404(getInvoice(ctx, id));
  const isResident = ctx.role === "RESIDENT";
  const overdue = invoice.status !== "PAID" && invoice.status !== "VOID" && invoice.dueDate < todayDateOnly();
  const payments = invoice.allocations.filter((a) => a.payment.status === "CONFIRMED");

  return (
    <>
      <DocumentToolbar
        backHref={isResident ? "/portal" : `/residents/${invoice.residentId}`}
        backLabel={isResident ? "My account" : invoice.resident.fullName}
      >
        {!isResident && can(ctx.role, "billing.manage") && invoice.status === "ISSUED" && invoice.paidPaise === 0 ? (
          <VoidInvoiceButton invoiceId={invoice.id} />
        ) : null}
      </DocumentToolbar>
      <Sheet>
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-6">
          <div>
            <p className="text-lg font-semibold">{invoice.organization.name}</p>
            <p className="text-sm text-muted-foreground">{invoice.property.name}</p>
            <p className="text-sm text-muted-foreground">
              {invoice.property.address}, {invoice.property.city}
            </p>
          </div>
          <div className="text-right">
            <h1 className="text-2xl font-semibold tracking-tight">Invoice</h1>
            <p className="font-mono text-sm">{invoice.number}</p>
            <div className="mt-2">
              <StatusBadge kind="invoice" value={overdue ? "OVERDUE" : invoice.status} />
            </div>
          </div>
        </header>

        <section className="grid gap-4 py-6 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Billed to</p>
            <p className="font-medium">{invoice.resident.fullName}</p>
            <p className="text-muted-foreground">{invoice.resident.phone}</p>
          </div>
          <dl className="grid grid-cols-2 gap-1 sm:text-right">
            <dt className="text-muted-foreground">Issued</dt>
            <dd>{formatDate(invoice.issueDate)}</dd>
            <dt className="text-muted-foreground">Due</dt>
            <dd className={overdue ? "font-medium text-destructive" : undefined}>{formatDate(invoice.dueDate)}</dd>
            {invoice.period ? (
              <>
                <dt className="text-muted-foreground">Period</dt>
                <dd>{formatPeriod(invoice.period)}</dd>
              </>
            ) : null}
          </dl>
        </section>

        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="py-2 font-medium">Description</th>
              <th className="py-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((line) => (
              <tr key={line.id} className="border-b">
                <td className="py-3">{line.description}</td>
                <td className="py-3 text-right tabular-nums">{formatINR(line.amountPaise)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="tabular-nums">
            <tr>
              <td className="pt-4 text-right font-medium">Total</td>
              <td className="pt-4 text-right font-semibold">{formatINR(invoice.totalPaise)}</td>
            </tr>
            {payments.map((allocation) => (
              <tr key={allocation.id} className="text-muted-foreground">
                <td className="pt-1 text-right">
                  Paid · {allocation.payment.receiptNumber} · {formatDate(allocation.payment.receivedOn)}
                </td>
                <td className="pt-1 text-right">− {formatINR(allocation.amountPaise)}</td>
              </tr>
            ))}
            <tr>
              <td className="pt-2 text-right font-medium">Balance due</td>
              <td className="pt-2 text-right text-lg font-semibold">
                {invoice.status === "VOID" ? formatINR(0) : formatINR(invoice.totalPaise - invoice.paidPaise)}
              </td>
            </tr>
          </tfoot>
        </table>

        {invoice.status === "VOID" ? (
          <p className="mt-6 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
            This invoice was voided: {invoice.voidReason}
          </p>
        ) : null}
        <p className="mt-10 text-xs text-muted-foreground">
          Computer-generated document. Amounts in Indian rupees. Please quote {invoice.number} with your payment.
        </p>
      </Sheet>
    </>
  );
}
