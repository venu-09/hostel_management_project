import type { Metadata } from "next";
import Link from "next/link";
import { BuildingIcon, MapPinIcon, PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { EmptyState, PageHeader } from "@/components/display";
import { Pill, PROPERTY_TYPE_LABELS } from "@/components/status";
import { can } from "@/server/auth/permissions";
import { requirePage } from "@/server/auth/session";
import { listProperties } from "@/server/services/properties";

export const metadata: Metadata = { title: "Properties" };

export default async function PropertiesPage() {
  const ctx = await requirePage("property.view");
  const properties = await listProperties(ctx);
  const canManage = can(ctx.role, "property.manage");

  return (
    <>
      <PageHeader
        title="Properties & beds"
        description="Each property's rooms and beds, with live occupancy."
        actions={
          canManage ? (
            <Button asChild>
              <Link href="/properties/new">
                <PlusIcon /> Add property
              </Link>
            </Button>
          ) : null
        }
      />
      {properties.length === 0 ? (
        <EmptyState
          icon={BuildingIcon}
          title="No properties yet"
          description={canManage ? "Add your first property to start allocating beds." : "No property has been assigned to you yet."}
          action={
            canManage ? (
              <Button asChild>
                <Link href="/properties/new">Add property</Link>
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {properties.map((property) => (
            <Link
              key={property.id}
              href={`/properties/${property.id}`}
              className="group flex flex-col gap-4 rounded-xl border bg-card p-5 transition-colors hover:border-primary/40"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate font-medium group-hover:text-primary">{property.name}</h2>
                  <p className="flex items-center gap-1 text-sm text-muted-foreground">
                    <MapPinIcon className="size-3.5" /> {property.city}
                  </p>
                </div>
                <Pill tone="primary">{PROPERTY_TYPE_LABELS[property.type]}</Pill>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Occupancy</span>
                  <span className="font-medium tabular-nums">{property.occupancy.occupancyRate}%</span>
                </div>
                <Progress value={property.occupancy.occupancyRate} aria-label={`${property.name} occupancy`} />
              </div>
              <dl className="grid grid-cols-4 gap-2 text-center text-xs">
                {[
                  ["Rooms", property._count.rooms],
                  ["Occupied", property.occupancy.occupied],
                  ["Vacant", property.occupancy.vacant],
                  ["Blocked", property.occupancy.maintenance],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg bg-muted/60 p-2">
                    <dd className="text-base font-semibold tabular-nums">{value}</dd>
                    <dt className="text-muted-foreground">{label}</dt>
                  </div>
                ))}
              </dl>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
