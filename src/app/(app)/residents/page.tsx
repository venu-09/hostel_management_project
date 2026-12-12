import type { Metadata } from "next";
import Link from "next/link";
import { FileUpIcon, SearchIcon, UserPlusIcon, UsersIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, Money, PageHeader } from "@/components/display";
import { NativeSelect } from "@/components/forms";
import { FilterBar } from "@/components/property-filter";
import { StatusBadge } from "@/components/status";
import type { ResidentStatus } from "@/generated/prisma/enums";
import { can } from "@/server/auth/permissions";
import { requirePage } from "@/server/auth/session";
import { param } from "@/server/page-helpers";
import { propertyOptions } from "@/server/services/properties";
import { listResidents } from "@/server/services/residents";

export const metadata: Metadata = { title: "Residents" };

const STATUSES: { value: ResidentStatus; label: string }[] = [
  { value: "ACTIVE", label: "Active" },
  { value: "NOTICE", label: "On notice" },
  { value: "PROSPECT", label: "Prospects" },
  { value: "CHECKED_OUT", label: "Checked out" },
];

export default async function ResidentsPage({ searchParams }: PageProps<"/residents">) {
  const ctx = await requirePage("resident.view");
  const params = await searchParams;
  const q = param(params.q);
  const status = STATUSES.find((s) => s.value === param(params.status))?.value;
  const properties = await propertyOptions(ctx);
  const propertyId = properties.find((p) => p.id === param(params.property))?.id;
  const residents = await listResidents(ctx, { q, status, propertyId });
  const canManage = can(ctx.role, "resident.manage");
  const filtered = Boolean(q || status || propertyId);

  return (
    <>
      <PageHeader
        title="Residents"
        description="Everyone who stays, is arriving, or has left — with their bed and dues."
        actions={
          canManage ? (
            <>
              <Button variant="outline" asChild>
                <Link href="/residents/import">
                  <FileUpIcon /> Import CSV
                </Link>
              </Button>
              <Button asChild>
                <Link href="/residents/new">
                  <UserPlusIcon /> Register resident
                </Link>
              </Button>
            </>
          ) : null
        }
      />

      <FilterBar>
        <div className="relative w-full sm:w-72">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder="Search name, phone or email" aria-label="Search residents" className="pl-8" />
        </div>
        <NativeSelect name="status" defaultValue={status ?? ""} aria-label="Status" className="w-40">
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </NativeSelect>
        {properties.length > 1 ? (
          <NativeSelect name="property" defaultValue={propertyId ?? ""} aria-label="Property" className="w-52">
            <option value="">All properties</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        ) : null}
        <Button type="submit" variant="secondary">
          Apply
        </Button>
        {filtered ? (
          <Button variant="ghost" asChild>
            <Link href="/residents">Clear</Link>
          </Button>
        ) : null}
      </FilterBar>

      {residents.length === 0 ? (
        <EmptyState
          icon={UsersIcon}
          title={filtered ? "No residents match these filters" : "No residents yet"}
          description={filtered ? "Try a different search or clear the filters." : "Register residents one by one or import your existing register."}
          action={
            !filtered && canManage ? (
              <Button asChild>
                <Link href="/residents/new">Register resident</Link>
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Resident</TableHead>
                <TableHead className="hidden md:table-cell">Property · bed</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Outstanding</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {residents.map((resident) => (
                <TableRow key={resident.id} className="relative">
                  <TableCell>
                    <Link href={`/residents/${resident.id}`} className="font-medium after:absolute after:inset-0 hover:text-primary">
                      {resident.fullName}
                    </Link>
                    <div className="text-xs text-muted-foreground">{resident.phone}</div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <div className="text-sm">{resident.property.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {resident.stay
                        ? `Room ${resident.stay.bed.room.number} · Bed ${resident.stay.bed.label}${resident.stay.status === "RESERVED" ? " (reserved)" : ""}`
                        : "No bed"}
                    </div>
                  </TableCell>
                  <TableCell>
                    <StatusBadge kind="resident" value={resident.status} />
                  </TableCell>
                  <TableCell className="text-right">
                    {resident.outstandingPaise > 0 ? (
                      <Money paise={resident.outstandingPaise} className="font-medium text-destructive" />
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        Showing {residents.length} resident{residents.length === 1 ? "" : "s"}.
      </p>
    </>
  );
}
