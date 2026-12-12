import type { Metadata } from "next";
import Link from "next/link";
import { BedDoubleIcon, ClipboardCheckIcon, PencilIcon, ReceiptTextIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DescriptionList, EmptyState, Money, PageHeader, Section } from "@/components/display";
import { Pill, StatusBadge } from "@/components/status";
import { cn } from "@/lib/utils";
import { can } from "@/server/auth/permissions";
import { requirePage } from "@/server/auth/session";
import { formatDate, formatDateTime, toDateKey, todayDateOnly } from "@/server/domain/dates";
import { formatINR } from "@/server/domain/money";
import { loadOr404 } from "@/server/page-helpers";
import { availableBeds } from "@/server/services/properties";
import { getResidentProfile } from "@/server/services/residents";
import {
  AdjustmentDialog,
  AllocateDialog,
  CancelReservationDialog,
  ChargeDialog,
  CheckInDialog,
  DepositDialog,
  InviteDialog,
  NoticeDialog,
  PaymentDialog,
  TransferDialog,
  WithdrawNoticeDialog,
} from "./resident-dialogs";

export const metadata: Metadata = { title: "Resident" };

export default async function ResidentPage({ params }: PageProps<"/residents/[id]">) {
  const ctx = await requirePage("resident.view");
  const { id } = await params;
  const resident = await loadOr404(getResidentProfile(ctx, id));
  const canStay = can(ctx.role, "stay.manage");
  const canPay = can(ctx.role, "payment.record");
  const canCharge = can(ctx.role, "billing.manage");
  const canAdjust = can(ctx.role, "ledger.adjust");
  const canManage = can(ctx.role, "resident.manage");
  const canSettle = can(ctx.role, "settlement.prepare");
  // The resident's own property first; other properties remain available for moves.
  const beds = canStay
    ? (await availableBeds(ctx)).sort((a, b) => Number(b.propertyId === resident.propertyId) - Number(a.propertyId === resident.propertyId))
    : [];
  const today = toDateKey(todayDateOnly());
  const stay = resident.liveStay;
  const { balance } = resident;

  return (
    <>
      <PageHeader
        back={{ href: "/residents", label: "Residents" }}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {resident.fullName} <StatusBadge kind="resident" value={resident.status} />
          </span>
        }
        description={`${resident.phone}${resident.email ? ` · ${resident.email}` : ""} · ${resident.property.name}`}
        actions={
          <>
            {canManage ? (
              <Button variant="outline" asChild>
                <Link href={`/residents/${resident.id}/edit`}>
                  <PencilIcon /> Edit
                </Link>
              </Button>
            ) : null}
            {canPay ? <PaymentDialog residentId={resident.id} outstandingPaise={balance.netBalancePaise} today={today} /> : null}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          {/* ---------- current stay ---------- */}
          <Section
            title="Current stay"
            actions={
              canStay ? (
                !stay ? (
                  <AllocateDialog residentId={resident.id} beds={beds} today={today} />
                ) : stay.status === "RESERVED" ? (
                  <>
                    <CancelReservationDialog stayId={stay.id} />
                    <CheckInDialog stayId={stay.id} today={today} />
                  </>
                ) : !stay.noticeGivenAt ? (
                  <>
                    <TransferDialog stayId={stay.id} beds={beds} today={today} currentRentPaise={stay.monthlyRentPaise} />
                    <NoticeDialog stayId={stay.id} today={today} noticePeriodDays={stay.property.noticePeriodDays} />
                  </>
                ) : (
                  <WithdrawNoticeDialog stayId={stay.id} />
                )
              ) : null
            }
          >
            {stay ? (
              <div className="space-y-4">
                <DescriptionList
                  items={[
                    { label: "Bed", value: `${stay.property.name} · Room ${stay.bed.room.number} · Bed ${stay.bed.label}` },
                    { label: "Status", value: <StatusBadge kind="stay" value={stay.status} /> },
                    { label: stay.status === "RESERVED" ? "Arrival" : "Checked in", value: formatDate(stay.startDate) },
                    { label: "Monthly rent", value: formatINR(stay.monthlyRentPaise) },
                    { label: "Deposit agreed", value: formatINR(stay.depositPaise) },
                    { label: "Deposit held", value: formatINR(balance.depositHeldPaise) },
                  ]}
                />
                {stay.noticeGivenAt ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3">
                    <div className="text-sm">
                      <p className="font-medium">On notice since {formatDate(stay.noticeGivenAt)}</p>
                      <p className="text-muted-foreground">
                        Earliest exit {formatDate(stay.expectedExitDate)}
                        {stay.settlement ? <> · settlement <StatusBadge kind="settlement" value={stay.settlement.status} /></> : null}
                      </p>
                    </div>
                    {canSettle ? (
                      <Button asChild>
                        <Link href={`/checkout/${stay.id}`}>
                          <ClipboardCheckIcon /> {stay.settlement ? "Continue checkout" : "Start checkout"}
                        </Link>
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                {stay.depositPaise > balance.depositHeldPaise && canPay ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/60 p-3 text-sm">
                    <span>
                      {formatINR(stay.depositPaise - balance.depositHeldPaise)} of the agreed deposit is still to be collected.
                    </span>
                    <DepositDialog residentId={resident.id} suggestedPaise={stay.depositPaise - balance.depositHeldPaise} />
                  </div>
                ) : null}
              </div>
            ) : (
              <EmptyState
                icon={BedDoubleIcon}
                title={resident.status === "CHECKED_OUT" ? "Checked out" : "No bed allocated"}
                description={
                  resident.status === "CHECKED_OUT"
                    ? "This resident has left. Their history, invoices and receipts remain available."
                    : "Allocate a vacant bed to check the resident in or reserve it for their arrival."
                }
                className="border-none p-4"
              />
            )}
          </Section>

          {/* ---------- ledger ---------- */}
          <Section
            title="Ledger"
            description="Every charge and credit with a running balance. Corrections are added, never edited."
            actions={
              <>
                {canCharge ? <ChargeDialog residentId={resident.id} today={today} /> : null}
                {canAdjust ? <AdjustmentDialog residentId={resident.id} /> : null}
              </>
            }
          >
            {resident.statement.length === 0 ? (
              <EmptyState icon={ReceiptTextIcon} title="No transactions yet" className="border-none p-4" />
            ) : (
              <div className="-mx-4 -my-4 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Details</TableHead>
                      <TableHead className="text-right">Charge</TableHead>
                      <TableHead className="text-right">Credit</TableHead>
                      <TableHead className="text-right">Balance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {resident.statement.map((entry) => {
                      const muted = entry.kind === "void" || entry.kind === "reversed";
                      return (
                        <TableRow key={`${entry.kind}-${entry.id}`} className={cn(muted && "text-muted-foreground")}>
                          <TableCell className="whitespace-nowrap">{formatDate(entry.date)}</TableCell>
                          <TableCell className="max-w-72">
                            {entry.href ? (
                              <Link href={entry.href} className={cn("font-medium hover:text-primary", muted && "line-through")}>
                                {entry.reference}
                              </Link>
                            ) : (
                              entry.reference
                            )}
                            <div className="truncate text-xs text-muted-foreground" title={entry.description}>
                              {entry.description}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">{entry.debitPaise ? <Money paise={entry.debitPaise} /> : ""}</TableCell>
                          <TableCell className="text-right text-success">
                            {entry.creditPaise ? <Money paise={entry.creditPaise} /> : ""}
                          </TableCell>
                          <TableCell className={cn("text-right font-medium", entry.balancePaise > 0 && "text-destructive")}>
                            <Money paise={entry.balancePaise} />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </Section>

          {/* ---------- stay history ---------- */}
          {resident.stays.length > 0 ? (
            <Section title="Stay history">
              <ol className="space-y-3">
                {resident.stays.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-start justify-between gap-2 border-b pb-3 last:border-none last:pb-0">
                    <div className="text-sm">
                      <p className="font-medium">
                        {s.property.name} · Room {s.bed.room.number}-{s.bed.label}
                      </p>
                      <p className="text-muted-foreground">
                        {formatDate(s.startDate)} – {s.endDate ? formatDate(s.endDate) : "present"} · {formatINR(s.monthlyRentPaise)}/mo
                      </p>
                      {s.endReason ? <p className="text-xs text-muted-foreground">{s.endReason}</p> : null}
                      {s.settlement?.status === "COMPLETED" ? (
                        <p className="text-xs text-muted-foreground">
                          Deposit {formatINR(s.settlement.depositHeldPaise)} − deductions {formatINR(s.settlement.deductionsPaise)}
                          {s.settlement.appliedToDuesPaise ? ` − applied to dues ${formatINR(s.settlement.appliedToDuesPaise)}` : ""} = refunded{" "}
                          {formatINR(s.settlement.refundPaise)}
                        </p>
                      ) : null}
                    </div>
                    <StatusBadge kind="stay" value={s.status} />
                  </li>
                ))}
              </ol>
            </Section>
          ) : null}
        </div>

        {/* ---------- sidebar ---------- */}
        <div className="min-w-0 space-y-6">
          <Section title="Balance">
            <dl className="space-y-3">
              <div className="flex items-center justify-between">
                <dt className="text-sm text-muted-foreground">Outstanding</dt>
                <dd className={cn("text-lg font-semibold", balance.outstandingPaise > 0 && "text-destructive")}>
                  <Money paise={balance.outstandingPaise} />
                </dd>
              </div>
              {balance.overdueCount > 0 ? (
                <Pill tone="danger">{balance.overdueCount} overdue invoice(s)</Pill>
              ) : null}
              <div className="flex items-center justify-between">
                <dt className="text-sm text-muted-foreground">Advance credit</dt>
                <dd className="font-medium text-success">
                  <Money paise={balance.advanceCreditPaise} />
                </dd>
              </div>
              <div className="flex items-center justify-between border-t pt-3">
                <dt className="text-sm text-muted-foreground">Deposit held</dt>
                <dd className="font-medium">
                  <Money paise={balance.depositHeldPaise} />
                </dd>
              </div>
            </dl>
          </Section>

          <Section title="Profile">
            <DescriptionList
              className="sm:grid-cols-1"
              items={[
                { label: "Occupation", value: resident.occupation },
                { label: "Emergency contact", value: resident.emergencyContactName ? `${resident.emergencyContactName} · ${resident.emergencyContactPhone ?? "no phone"}` : null },
                {
                  label: "ID verification",
                  value: resident.idType ? `${resident.idType} ending ${resident.idLast4 ?? "????"}` : <Pill tone="warning">Not verified</Pill>,
                },
                { label: "Registered", value: formatDate(resident.createdAt) },
                ...(resident.notes ? [{ label: "Notes", value: <span className="whitespace-pre-wrap">{resident.notes}</span> }] : []),
              ]}
            />
          </Section>

          <Section title="Portal access">
            <div className="space-y-3 text-sm">
              {resident.portal ? (
                <p>
                  {resident.portal.activated ? (
                    <>
                      <Pill tone="success">Active</Pill> Last sign-in {formatDateTime(resident.portal.lastLoginAt)}
                    </>
                  ) : (
                    <>
                      <Pill tone="info">Invited</Pill> Waiting for the resident to set a password.
                    </>
                  )}
                </p>
              ) : (
                <p className="text-muted-foreground">Not invited yet.</p>
              )}
              {canManage ? (
                <InviteDialog residentId={resident.id} hasEmail={Boolean(resident.email)} activated={Boolean(resident.portal?.activated)} />
              ) : null}
            </div>
          </Section>

          {resident.tickets.length > 0 ? (
            <Section title="Complaints">
              <ul className="space-y-2">
                {resident.tickets.map((ticket) => (
                  <li key={ticket.id} className="flex items-center justify-between gap-2 text-sm">
                    <Link href={`/tickets/${ticket.id}`} className="truncate hover:text-primary">
                      {ticket.title}
                    </Link>
                    <StatusBadge kind="ticket" value={ticket.status} />
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </div>
      </div>
    </>
  );
}
