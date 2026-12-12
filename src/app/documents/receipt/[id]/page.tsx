import type { Metadata } from "next";
import { PAYMENT_METHOD_LABELS, StatusBadge } from "@/components/status";
import { can } from "@/server/auth/permissions";
import { requirePage } from "@/server/auth/session";
import { formatDate, formatDateTime, formatPeriod } from "@/server/domain/dates";
import { formatINR, sumPaise } from "@/server/domain/money";
import { loadOr404 } from "@/server/page-helpers";
import { getPayment } from "@/server/services/payments";
import { ReversePaymentButton } from "../../document-actions";
import { DocumentToolbar, Sheet } from "../../document-toolbar";

export const metadata: Metadata = { title: "Receipt" };

export default async function ReceiptDocument({ params }: PageProps<"/documents/receipt/[id]">) {
  const ctx = await requirePage();
  const { id } = await params;
  const payment = await loadOr404(getPayment(ctx, id));
  const isResident = ctx.role === "RESIDENT";
  const allocatedPaise = sumPaise(payment.allocations.map((a) => a.amountPaise));
  const isCredit = payment.method === "ADJUSTMENT" || payment.method === "DEPOSIT_ADJUSTMENT";
  const reversible =
    !isResident &&
    can(ctx.role, "payment.reverse") &&
    payment.status === "CONFIRMED" &&
    payment.method !== "DEPOSIT_ADJUSTMENT";

  return (
    <>
      <DocumentToolbar
        backHref={isResident ? "/portal" : `/residents/${payment.residentId}`}
        backLabel={isResident ? "My account" : payment.resident.fullName}
      >
        {reversible ? <ReversePaymentButton paymentId={payment.id} /> : null}
      </DocumentToolbar>
      <Sheet>
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-6">
          <div>
            <p className="text-lg font-semibold">{payment.organization.name}</p>
            <p className="text-sm text-muted-foreground">{payment.property.name}</p>
          </div>
          <div className="text-right">
            <h1 className="text-2xl font-semibold tracking-tight">{isCredit ? "Credit note" : "Payment receipt"}</h1>
            <p className="font-mono text-sm">{payment.receiptNumber}</p>
            <div className="mt-2">
              <StatusBadge kind="payment" value={payment.status} />
            </div>
          </div>
        </header>

        <section className="py-6">
          <p className="text-sm text-muted-foreground">{isCredit ? "Credited to" : "Received from"}</p>
          <p className="text-lg font-medium">{payment.resident.fullName}</p>
          <p className="mt-4 text-4xl font-semibold tabular-nums">{formatINR(payment.amountPaise)}</p>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Date</dt>
            <dd>{formatDate(payment.receivedOn)}</dd>
            <dt className="text-muted-foreground">Method</dt>
            <dd>{PAYMENT_METHOD_LABELS[payment.method]}</dd>
            {payment.reference ? (
              <>
                <dt className="text-muted-foreground">Reference</dt>
                <dd className="break-all">{payment.reference}</dd>
              </>
            ) : null}
            {payment.note ? (
              <>
                <dt className="text-muted-foreground">Note</dt>
                <dd>{payment.note}</dd>
              </>
            ) : null}
            <dt className="text-muted-foreground">Recorded</dt>
            <dd>{formatDateTime(payment.createdAt)}</dd>
          </dl>
        </section>

        <h2 className="mb-2 text-sm font-medium">Applied to</h2>
        <table className="w-full text-sm">
          <tbody>
            {payment.allocations.map((allocation) => (
              <tr key={allocation.id} className="border-b">
                <td className="py-2">
                  {allocation.invoice.number}
                  {allocation.invoice.period ? ` · ${formatPeriod(allocation.invoice.period)}` : ""}
                </td>
                <td className="py-2 text-right tabular-nums">{formatINR(allocation.amountPaise)}</td>
              </tr>
            ))}
            {payment.status === "CONFIRMED" && payment.amountPaise > allocatedPaise ? (
              <tr className="border-b">
                <td className="py-2">Held as advance credit</td>
                <td className="py-2 text-right tabular-nums">{formatINR(payment.amountPaise - allocatedPaise)}</td>
              </tr>
            ) : null}
            {payment.allocations.length === 0 && payment.status !== "CONFIRMED" ? (
              <tr>
                <td className="py-2 text-muted-foreground" colSpan={2}>
                  Nothing — this payment was reversed.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>

        {payment.status === "REVERSED" ? (
          <p className="mt-6 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
            This payment was reversed: {payment.reversedReason}
          </p>
        ) : null}
        <p className="mt-10 text-xs text-muted-foreground">Computer-generated receipt. Amounts in Indian rupees.</p>
      </Sheet>
    </>
  );
}
