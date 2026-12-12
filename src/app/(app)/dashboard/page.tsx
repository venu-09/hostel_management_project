import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  BedDoubleIcon,
  CalendarClockIcon,
  IndianRupeeIcon,
  LandmarkIcon,
  LogInIcon,
  LogOutIcon,
  WrenchIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, Money, PageHeader, Section, StatCard } from "@/components/display";
import { Pill, StatusBadge } from "@/components/status";
import { requirePage } from "@/server/auth/session";
import { formatDate, formatPeriod } from "@/server/domain/dates";
import { formatINR } from "@/server/domain/money";
import { dashboard } from "@/server/services/reports";
import { propertyOptions } from "@/server/services/properties";
import { param } from "@/server/page-helpers";
import { PropertyFilter } from "@/components/property-filter";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const ctx = await requirePage("dashboard.view");
  const params = await searchParams;
  const propertyId = param(params.property);
  const [data, properties] = await Promise.all([dashboard(ctx, propertyId), propertyOptions(ctx)]);
  const { occupancy } = data;

  if (properties.length === 0) {
    return (
      <>
        <PageHeader title={`Welcome, ${ctx.name.split(" ")[0]}`} description="Let's set up your first property." />
        <EmptyState
          icon={BedDoubleIcon}
          title="No properties yet"
          description="Add a property, then its rooms and beds. Residents, billing and reports build on top of that."
          action={
            ctx.role === "OWNER" || ctx.role === "MANAGER" ? (
              <Button asChild>
                <Link href="/properties/new">Add your first property</Link>
              </Button>
            ) : null
          }
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Today"
        description={`${formatDate(new Date())} · figures for ${formatPeriod(data.period)} unless stated`}
        actions={<PropertyFilter properties={properties} />}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Occupancy"
          icon={BedDoubleIcon}
          value={`${occupancy.occupancyRate}%`}
          hint={`${occupancy.occupied} of ${occupancy.sellableBeds} sellable beds · ${occupancy.vacant} vacant${occupancy.maintenance ? ` · ${occupancy.maintenance} under maintenance` : ""}`}
          href={propertyId ? `/properties/${propertyId}` : "/properties"}
        />
        <StatCard
          label="Collected this month"
          icon={IndianRupeeIcon}
          tone="success"
          value={formatINR(data.collectedThisMonthPaise)}
          hint={`${data.paymentsThisMonth} payment(s) · expenses ${formatINR(data.expensesThisMonthPaise)}`}
          href="/billing/payments"
        />
        <StatCard
          label="Overdue dues"
          icon={AlertTriangleIcon}
          tone={data.overdueCount ? "danger" : "success"}
          value={formatINR(data.overduePaise)}
          hint={`${data.overdueCount} overdue invoice(s) · ${formatINR(data.outstandingPaise)} outstanding in total`}
          href="/billing?status=OVERDUE"
        />
        <StatCard
          label="Deposits held"
          icon={LandmarkIcon}
          value={formatINR(data.depositsHeldPaise)}
          hint="Liability owed back to residents — not revenue"
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Section
          title="Needs attention"
          description="Open maintenance, most urgent first"
          actions={
            <Button variant="ghost" size="sm" asChild>
              <Link href="/tickets">
                All tickets <ArrowRightIcon />
              </Link>
            </Button>
          }
        >
          {data.openTickets.length === 0 ? (
            <EmptyState icon={WrenchIcon} title="No open tickets" className="border-none p-4" />
          ) : (
            <ul className="divide-y">
              {data.openTickets.slice(0, 6).map((ticket) => (
                <li key={ticket.id}>
                  <Link href={`/tickets/${ticket.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:text-primary">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{ticket.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {ticket.number} · opened {formatDate(ticket.createdAt)}
                      </span>
                    </span>
                    <span className="flex shrink-0 gap-1.5">
                      <StatusBadge kind="priority" value={ticket.priority} />
                      <StatusBadge kind="ticket" value={ticket.status} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Arrivals and departures" description="Next 7 days of arrivals, next 30 days of exits">
          {data.arrivals.length === 0 && data.departures.length === 0 ? (
            <EmptyState icon={CalendarClockIcon} title="Nothing scheduled" className="border-none p-4" />
          ) : (
            <ul className="divide-y">
              {data.arrivals.map((stay) => (
                <li key={stay.id} className="flex items-center justify-between gap-3 py-2.5">
                  <Link href={`/residents/${stay.resident.id}`} className="flex min-w-0 items-center gap-2 hover:text-primary">
                    <LogInIcon className="size-4 shrink-0 text-info" />
                    <span className="truncate text-sm font-medium">{stay.resident.fullName}</span>
                  </Link>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    Arrives {formatDate(stay.startDate)} · {stay.bed.room.number}-{stay.bed.label}
                  </span>
                </li>
              ))}
              {data.departures.map((stay) => (
                <li key={stay.id} className="flex items-center justify-between gap-3 py-2.5">
                  <Link href={`/residents/${stay.resident.id}`} className="flex min-w-0 items-center gap-2 hover:text-primary">
                    <LogOutIcon className="size-4 shrink-0 text-warning" />
                    <span className="truncate text-sm font-medium">{stay.resident.fullName}</span>
                  </Link>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                    Leaves {formatDate(stay.expectedExitDate)}
                    {stay.settlement ? (
                      <StatusBadge kind="settlement" value={stay.settlement.status} />
                    ) : (
                      <Pill tone="warning">Settlement pending</Pill>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section
          title="Recent payments"
          className="lg:col-span-2"
          actions={
            <Button variant="ghost" size="sm" asChild>
              <Link href="/billing/payments">
                All payments <ArrowRightIcon />
              </Link>
            </Button>
          }
        >
          {data.recentPayments.length === 0 ? (
            <EmptyState icon={IndianRupeeIcon} title="No payments recorded yet" className="border-none p-4" />
          ) : (
            <ul className="grid gap-x-6 sm:grid-cols-2">
              {data.recentPayments.map((payment) => (
                <li key={payment.id} className="flex items-center justify-between gap-3 border-b py-2.5">
                  <Link href={`/residents/${payment.resident.id}`} className="min-w-0 hover:text-primary">
                    <span className="block truncate text-sm font-medium">{payment.resident.fullName}</span>
                    <span className="text-xs text-muted-foreground">
                      {payment.receiptNumber} · {formatDate(payment.receivedOn)}
                    </span>
                  </Link>
                  <Money paise={payment.amountPaise} className="shrink-0 text-sm font-medium" />
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
