import type { Metadata } from "next";
import Link from "next/link";
import { ScrollTextIcon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, PageHeader } from "@/components/display";
import { FilterBar } from "@/components/property-filter";
import { requirePage } from "@/server/auth/session";
import { formatDateTime } from "@/server/domain/dates";
import { param } from "@/server/page-helpers";
import { listAuditLog } from "@/server/services/operations";

export const metadata: Metadata = { title: "Audit log" };

export default async function AuditPage({ searchParams }: PageProps<"/audit">) {
  const ctx = await requirePage("audit.view");
  const q = param((await searchParams).q);
  const entries = await listAuditLog(ctx, { q });
  return (
    <>
      <PageHeader title="Audit log" description="Who did what and when. Entries cannot be edited or deleted from the app." />
      <FilterBar>
        <div className="relative w-full sm:w-80">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder="Search person, action or details" aria-label="Search audit log" className="pl-8" />
        </div>
        <Button type="submit" variant="secondary">
          Search
        </Button>
        {q ? (
          <Button variant="ghost" asChild>
            <Link href="/audit">Clear</Link>
          </Button>
        ) : null}
      </FilterBar>
      {entries.length === 0 ? (
        <EmptyState icon={ScrollTextIcon} title="No entries" />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Who</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="whitespace-nowrap text-xs">{formatDateTime(entry.createdAt)}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{entry.actorName}</TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-xs">{entry.action}</TableCell>
                  <TableCell className="min-w-64 text-sm">{entry.summary}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">Showing the latest {entries.length} entries.</p>
    </>
  );
}
