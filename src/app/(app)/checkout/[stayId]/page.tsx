import type { Metadata } from "next";
import { CheckCircle2Icon } from "lucide-react";
import { DescriptionList, Money, PageHeader, Section } from "@/components/display";
import { Pill, StatusBadge } from "@/components/status";
import { can } from "@/server/auth/permissions";
import { requirePage } from "@/server/auth/session";
import { formatDate, formatDateTime, toDateKey, todayDateOnly } from "@/server/domain/dates";
import { formatINR } from "@/server/domain/money";
import { loadOr404 } from "@/server/page-helpers";
import { getCheckout } from "@/server/services/settlements";
import { ApproveSettlement, CompleteCheckoutForm } from "./checkout-actions";
import { SettlementEditor } from "./settlement-editor";

export const metadata: Metadata = { title: "Checkout" };

const STEPS = ["Notice", "Settlement", "Approval", "Exit & refund"] as const;

export default async function CheckoutPage({ params }: PageProps<"/checkout/[stayId]">) {
  const ctx = await requirePage("settlement.prepare");
  const { stayId } = await params;
  const { stay, balance } = await loadOr404(getCheckout(ctx, stayId));
  const settlement = stay.settlement;
  const completed = settlement?.status === "COMPLETED";
  const step = !stay.noticeGivenAt ? 0 : !settlement ? 1 : settlement.status === "DRAFT" ? 2 : settlement.status === "APPROVED" ? 3 : 4;
  const canApprove = can(ctx.role, "settlement.approve");
  const selfApprovalBlocked = settlement?.preparedById === ctx.userId && ctx.role !== "OWNER";
  const today = toDateKey(todayDateOnly());

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        back={{ href: `/residents/${stay.residentId}`, label: stay.resident.fullName }}
        title={`Checkout · ${stay.resident.fullName}`}
        description={`${stay.property.name} · Room ${stay.bed.room.number} · Bed ${stay.bed.label}`}
      />

      <ol className="mb-6 grid grid-cols-4 gap-2" aria-label="Checkout progress">
        {STEPS.map((label, index) => {
          const done = index < step;
          const current = index === step;
          return (
            <li
              key={label}
              aria-current={current ? "step" : undefined}
              className={`rounded-lg border p-2.5 text-center text-xs sm:text-sm ${done ? "border-success/40 bg-success/10" : current ? "border-primary bg-primary/5 font-medium" : "text-muted-foreground"}`}
            >
              {done ? <CheckCircle2Icon className="mx-auto mb-1 size-4 text-success" /> : <span className="mx-auto mb-1 block text-xs">Step {index + 1}</span>}
              {label}
            </li>
          );
        })}
      </ol>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="min-w-0 space-y-6 lg:col-span-3">
          {!stay.noticeGivenAt ? (
            <Section title="Notice required">
              <p className="text-sm text-muted-foreground">Record the resident&apos;s notice on their profile before preparing a settlement.</p>
            </Section>
          ) : completed ? (
            <Section title="Checkout completed">
              <DescriptionList
                items={[
                  { label: "Exit date", value: formatDate(stay.endDate) },
                  { label: "Completed", value: formatDateTime(settlement.completedAt) },
                  { label: "Refund", value: formatINR(settlement.refundPaise) },
                  { label: "Refund method", value: settlement.refundMethod ?? "—" },
                  { label: "Reference", value: settlement.refundReference ?? "—" },
                ]}
              />
            </Section>
          ) : (
            <>
              <Section
                title={settlement ? "Settlement" : "Prepare settlement"}
                description="Itemise any deductions. Editing an approved settlement sends it back for approval."
                actions={settlement ? <StatusBadge kind="settlement" value={settlement.status} /> : null}
              >
                <SettlementEditor
                  stayId={stay.id}
                  depositHeldPaise={balance.depositHeldPaise}
                  outstandingPaise={Math.max(balance.netBalancePaise, 0)}
                  initialItems={settlement?.items.map((item) => ({ description: item.description, amountPaise: item.amountPaise })) ?? []}
                  initialApplyToDues={(settlement?.appliedToDuesPaise ?? 0) > 0}
                  hasExisting={Boolean(settlement)}
                />
              </Section>

              {settlement?.status === "DRAFT" ? (
                <Section title="Approval" description="A second person checks the deductions before any money moves.">
                  {!canApprove ? (
                    <p className="text-sm text-muted-foreground">Waiting for the owner or accountant to approve.</p>
                  ) : selfApprovalBlocked ? (
                    <p className="text-sm text-muted-foreground">You prepared this settlement, so a different person must approve it.</p>
                  ) : (
                    <ApproveSettlement settlementId={settlement.id} refund={formatINR(settlement.refundPaise)} />
                  )}
                </Section>
              ) : null}

              {settlement?.status === "APPROVED" ? (
                <Section title="Confirm exit and refund" description="Do this when the resident has physically left and keys are returned.">
                  <CompleteCheckoutForm
                    settlementId={settlement.id}
                    refundPaise={settlement.refundPaise}
                    defaultExit={toDateKey(stay.expectedExitDate && stay.expectedExitDate < todayDateOnly() ? stay.expectedExitDate : todayDateOnly())}
                    today={today}
                  />
                </Section>
              ) : null}
            </>
          )}
        </div>

        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Section title="Stay summary">
            <DescriptionList
              className="sm:grid-cols-1"
              items={[
                { label: "Checked in", value: formatDate(stay.startDate) },
                { label: "Notice given", value: stay.noticeGivenAt ? formatDate(stay.noticeGivenAt) : <Pill tone="warning">Not yet</Pill> },
                { label: "Earliest exit", value: formatDate(stay.expectedExitDate) },
                { label: "Monthly rent", value: formatINR(stay.monthlyRentPaise) },
              ]}
            />
          </Section>
          <Section title="Money position">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Deposit held</dt>
                <dd className="font-medium">
                  <Money paise={completed ? settlement.depositHeldPaise : balance.depositHeldPaise} />
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Outstanding dues</dt>
                <dd className={balance.outstandingPaise > 0 ? "font-medium text-destructive" : "font-medium"}>
                  <Money paise={balance.outstandingPaise} />
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Advance credit</dt>
                <dd className="font-medium">
                  <Money paise={balance.advanceCreditPaise} />
                </dd>
              </div>
            </dl>
            {completed ? null : (
            <p className="mt-3 text-xs text-muted-foreground">
              Raise any final charges (e.g. last electricity reading) from the resident&apos;s ledger before approval — if dues change after approval, the checkout is blocked until the settlement is re-approved.
            </p>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
