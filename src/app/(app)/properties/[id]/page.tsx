import type { Metadata } from "next";
import Link from "next/link";
import { DoorOpenIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/display";
import { Pill, PROPERTY_TYPE_LABELS } from "@/components/status";
import { can } from "@/server/auth/permissions";
import { requirePage } from "@/server/auth/session";
import { formatINR } from "@/server/domain/money";
import { loadOr404 } from "@/server/page-helpers";
import { getPropertyBoard } from "@/server/services/properties";
import { AddBedButton, BedTile, PropertyActions } from "./property-dialogs";

export const metadata: Metadata = { title: "Property" };

export default async function PropertyPage({ params }: PageProps<"/properties/[id]">) {
  const ctx = await requirePage("property.view");
  const { id } = await params;
  const property = await loadOr404(getPropertyBoard(ctx, id));
  const canManage = can(ctx.role, "property.manage");
  const { occupancy } = property;
  const floors = [...new Set(property.rooms.map((room) => room.floor))];

  return (
    <>
      <PageHeader
        back={{ href: "/properties", label: "Properties" }}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {property.name} <Pill tone="primary">{PROPERTY_TYPE_LABELS[property.type]}</Pill>
          </span>
        }
        description={`${property.address}, ${property.city} · notice ${property.noticePeriodDays} days · rent due on day ${property.dueDay}${property.lateFeePaise ? ` · late fee ${formatINR(property.lateFeePaise)}` : ""}`}
        actions={
          canManage ? (
            <PropertyActions
              propertyId={property.id}
              defaults={{
                name: property.name,
                type: property.type,
                address: property.address,
                city: property.city,
                noticePeriodDays: property.noticePeriodDays,
                dueDay: property.dueDay,
                lateFeePaise: property.lateFeePaise,
              }}
            />
          ) : null
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Physical beds", occupancy.physicalBeds, "All beds, including blocked"],
          ["Sellable beds", occupancy.sellableBeds, "Excludes maintenance"],
          ["Occupied", occupancy.occupied, `${occupancy.occupancyRate}% of sellable`],
          ["Reserved", occupancy.reserved, "Arriving soon"],
          ["Vacant", occupancy.vacant, "Ready to allocate"],
          ["Maintenance", occupancy.maintenance, "Out of service"],
        ].map(([label, value, hint]) => (
          <div key={label as string} className="rounded-xl border bg-card p-3">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-xl font-semibold tabular-nums">{value}</p>
            <p className="text-[11px] text-muted-foreground">{hint}</p>
          </div>
        ))}
      </div>

      {property.rooms.length === 0 ? (
        <EmptyState
          icon={DoorOpenIcon}
          title="No rooms yet"
          description={canManage ? "Use “Add room” to create rooms and their beds." : "Rooms will appear here once added."}
        />
      ) : (
        <div className="space-y-8">
          {floors.map((floor) => (
            <section key={floor} aria-labelledby={`floor-${floor}`}>
              <h2 id={`floor-${floor}`} className="mb-3 text-sm font-medium text-muted-foreground">
                {floor === 0 ? "Ground floor" : `Floor ${floor}`}
              </h2>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {property.rooms
                  .filter((room) => room.floor === floor)
                  .map((room) => (
                    <div key={room.id} className="rounded-xl border bg-card p-4">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div>
                          <h3 className="font-medium">Room {room.number}</h3>
                          <p className="text-xs text-muted-foreground">
                            {room.roomType} · {room.beds.length} bed{room.beds.length === 1 ? "" : "s"}
                          </p>
                        </div>
                        {canManage ? <AddBedButton roomId={room.id} roomNumber={room.number} /> : null}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {room.beds.map((bed) => (
                          <BedTile
                            key={bed.id}
                            roomNumber={room.number}
                            canManage={canManage}
                            bed={{
                              id: bed.id,
                              label: bed.label,
                              monthlyRentPaise: bed.monthlyRentPaise,
                              state: bed.state,
                              block: bed.block,
                              blockReason: bed.blockReason,
                              resident: bed.stay ? { id: bed.stay.resident.id, fullName: bed.stay.resident.fullName } : null,
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            </section>
          ))}
        </div>
      )}
      {canManage && occupancy.vacant > 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">
          To fill a vacant bed, open a resident and choose <strong>Allocate bed</strong>, or{" "}
          <Button variant="link" className="h-auto p-0" asChild>
            <Link href="/residents/new">register a new resident</Link>
          </Button>
          .
        </p>
      ) : null}
    </>
  );
}
