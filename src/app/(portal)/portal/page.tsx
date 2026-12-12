import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, BedDoubleIcon, ReceiptTextIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AnnouncementList } from "@/components/announcement-list";
import { DescriptionList, EmptyState, Money, PageHeader, Section } from "@/components/display";
import { Pill, StatusBadge } from "@/components/status";
import { cn } from "@/lib/utils";
import { requirePage } from "@/server/auth/session";
import { addDays, formatDate, toDateKey, todayDateOnly } from "@/server/domain/dates";
import { formatINR } from "@/server/domain/money";
import { listAnnouncements } from "@/server/services/operations";
import { portalOverview } from "@/server/services/portal";
import { ResidentNoticeDialog } from "./notice-dialog";

export const metadata: Metadata = { title: "My home" };

export default async function PortalPage() {
  const ctx = await requirePage("portal.use");
  const [overview, announcements] = await Promise.all([portalOverview(ctx), listAnnouncements(ctx, { take: 5 })]);
  const { resident, currentStay: stay, balance, statement, tickets } = overview;
  const today = todayDateOnly();
  const due = balance.outstandingPaise;

  return (
    <>
      <PageHeader title={`Hi, ${resident.fullName.split(" ")[0]}`} description={resident.property.name} />

      <div className="grid gap-4 sm:grid-cols-3">
        <div className={cn("rounded-xl border bg-card p-4 sm:col-span-1", due > 0 && "border-destructive/40")}>
          <p className="text-sm text-muted-foreground">Amount due</p>
          <Money paise={due} className={cn("text-2xl font-semibold", due > 0 && "text-destructive")} />
          <p className="mt-1 text-xs text-muted-foreground">
            {balance.overdueCount > 0 ? `${balance.overdueCount} overdue invoice(s). ` : due === 0 ? "You're all paid up. " : ""}
            Pay the office by UPI, bank transfer or cash and quote the invoice number.
          </p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">Advance credit</p>
          <Money paise={balance.advanceCreditPaise} className="text-2xl font-semibold" />
          <p className="mt-1 text-xs text-muted-foreground">Used automatically against your next invoice.</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">Security deposit held</p>
          <Money paise={balance.depositHeldPaise} className="text-2xl font-semibold" />
          <p className="mt-1 text-xs text-muted-foreground">Refunded at checkout, minus agreed deductions.</p>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Section title="My room">
            {stay ? (
              <div className="space-y-4">
                <DescriptionList
                  items={[
                    { label: "Room", value: `${stay.bed.room.number} · Bed ${stay.bed.label}` },
                    { label: "Status", value: <StatusBadge kind="stay" value={stay.status} /> },
                    { label: stay.status === "RESERVED" ? "Arriving" : "Since", value: formatDate(stay.startDate) },
                    { label: "Monthly rent", value: formatINR(stay.monthlyRentPaise) },
                    { label: "Rent due", value: `Day ${resident.property.dueDay} of each month` },
                    { label: "Notice period", value: `${resident.property.noticePeriodDays} days` },
                  ]}
                />
                {stay.status === "ACTIVE" ? (
                  stay.noticeGivenAt ? (
                    <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
                      <p className="font-medium">Notice given on {formatDate(stay.noticeGivenAt)}</p>
                      <p className="text-muted-foreground">
                        Expected exit {formatDate(stay.expectedExitDate)}.{" "}
                        {stay.settlement ? <>Deposit settlement: <StatusBadge kind="settlement" value={stay.settlement.status} /></> : "The office will inspect the room and prepare your deposit settlement."}
                      </p>
                    </div>
                  ) : (
                    <ResidentNoticeDialog
                      stayId={stay.id}
                      today={toDateKey(today)}
                      noticePeriodDays={resident.property.noticePeriodDays}
                      earliestExit={formatDate(addDays(today, resident.property.noticePeriodDays))}
                    />
                  )
                ) : null}
              </div>
            ) : (
              <EmptyState icon={BedDoubleIcon} title={resident.status === "CHECKED_OUT" ? "You have checked out" : "No room assigned yet"} className="border-none p-4" description="Your invoices and receipts remain available below." />
            )}
          </Section>

          <Section title="My account" description="Every charge and payment, with a running balance.">
            {statement.length === 0 ? (
              <EmptyState icon={ReceiptTextIcon} title="Nothing yet" className="border-none p-4" />
            ) : (
              <div className="-mx-4 -my-4 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Details</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead className="text-right">Balance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[...statement].reverse().slice(0, 24).map((entry) => (
                      <TableRow key={`${entry.kind}-${entry.id}`} className={cn((entry.kind === "void" || entry.kind === "reversed") && "text-muted-foreground")}>
                        <TableCell className="whitespace-nowrap">{formatDate(entry.date)}</TableCell>
                        <TableCell>
                          {entry.href ? (
                            <Link href={entry.href} className="font-medium hover:text-primary">
                              {entry.reference}
                            </Link>
                          ) : (
                            entry.reference
                          )}
                          <div className="max-w-64 truncate text-xs text-muted-foreground">{entry.description}</div>
                        </TableCell>
                        <TableCell className={cn("text-right", entry.creditPaise ? "text-success" : undefined)}>
                          {entry.debitPaise ? <Money paise={entry.debitPaise} /> : entry.creditPaise ? <>− <Money paise={entry.creditPaise} /></> : "—"}
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          <Money paise={entry.balancePaise} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </Section>
        </div>

        <div className="min-w-0 space-y-6">
          <Section
            title="My complaints"
            actions={
              <Button variant="ghost" size="sm" asChild>
                <Link href="/portal/complaints">
                  All <ArrowRightIcon />
                </Link>
              </Button>
            }
          >
            {tickets.length === 0 ? (
              <p className="text-sm text-muted-foreground">No complaints raised.</p>
            ) : (
              <ul className="space-y-2">
                {tickets.slice(0, 5).map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate">{t.title}</span>
                    <StatusBadge kind="ticket" value={t.status} />
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Notices">
            {announcements.length === 0 ? <p className="text-sm text-muted-foreground">No notices.</p> : <AnnouncementList announcements={announcements} />}
          </Section>
          <Section title="Profile">
            <DescriptionList
              className="sm:grid-cols-1"
              items={[
                { label: "Phone", value: resident.phone },
                { label: "Email", value: resident.email },
                { label: "Emergency contact", value: resident.emergencyContactName ? `${resident.emergencyContactName} · ${resident.emergencyContactPhone ?? ""}` : <Pill tone="warning">Please share with the office</Pill> },
              ]}
            />
            <p className="mt-3 text-xs text-muted-foreground">To correct your details, contact the office.</p>
          </Section>
        </div>
      </div>
    </>
  );
}
