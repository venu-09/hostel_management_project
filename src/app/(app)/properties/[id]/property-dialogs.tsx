"use client";

import Link from "next/link";
import { ArchiveIcon, PlusIcon, SettingsIcon, WrenchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog, ConfirmAction } from "@/components/form-dialog";
import { MoneyField, SelectField, TextField } from "@/components/forms";
import { Pill } from "@/components/status";
import { cn } from "@/lib/utils";
import {
  addBedAction,
  archivePropertyAction,
  createRoomAction,
  updateBedAction,
  updatePropertyAction,
} from "@/app/actions/properties";
import { formatINR, paiseToRupeeInput } from "@/server/domain/money";
import type { BedState } from "@/server/domain/beds";
import { PropertyFields, type PropertyDefaults } from "../property-form";

export function PropertyActions({ propertyId, defaults }: { propertyId: string; defaults: PropertyDefaults }) {
  return (
    <>
      <FormDialog
        trigger={
          <Button variant="outline">
            <SettingsIcon /> Settings
          </Button>
        }
        title="Property settings"
        action={updatePropertyAction}
        submitLabel="Save changes"
        wide
      >
        <input type="hidden" name="propertyId" value={propertyId} />
        <PropertyFields defaults={defaults} />
      </FormDialog>
      <ConfirmAction
        action={archivePropertyAction}
        fields={{ propertyId }}
        variant="outline"
        size="default"
        label={
          <>
            <ArchiveIcon /> Archive
          </>
        }
        title="Archive this property?"
        description="Archived properties disappear from lists and cannot take new residents. All history is kept. Only possible when nobody is staying there."
        confirmLabel="Archive property"
      />
      <FormDialog
        trigger={
          <Button>
            <PlusIcon /> Add room
          </Button>
        }
        title="Add a room"
        description="Beds are labelled A, B, C… and can be edited individually afterwards."
        action={createRoomAction}
        submitLabel="Add room"
      >
        <input type="hidden" name="propertyId" value={propertyId} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Room number" name="number" required placeholder="e.g. 101" autoFocus />
          <TextField label="Floor" name="floor" type="number" defaultValue={0} required hint="0 for ground floor" />
          <TextField label="Room type" name="roomType" defaultValue="Twin sharing" required />
          <TextField label="Number of beds" name="bedCount" type="number" min={1} max={20} defaultValue={2} required />
          <MoneyField label="Monthly rent per bed" name="monthlyRentPaise" required />
        </div>
      </FormDialog>
    </>
  );
}

export function AddBedButton({ roomId, roomNumber }: { roomId: string; roomNumber: string }) {
  return (
    <FormDialog
      trigger={
        <Button variant="ghost" size="xs" aria-label={`Add a bed to room ${roomNumber}`}>
          <PlusIcon /> Bed
        </Button>
      }
      title={`Add a bed to room ${roomNumber}`}
      action={addBedAction}
      submitLabel="Add bed"
    >
      <input type="hidden" name="roomId" value={roomId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Bed label" name="label" required placeholder="e.g. D" autoFocus />
        <MoneyField label="Monthly rent" name="monthlyRentPaise" required />
      </div>
    </FormDialog>
  );
}

const STATE_STYLES: Record<BedState, string> = {
  VACANT: "border-success/40 bg-success/8 hover:bg-success/15",
  RESERVED: "border-info/40 bg-info/8 hover:bg-info/15",
  OCCUPIED: "border-primary/40 bg-primary/8 hover:bg-primary/15",
  MAINTENANCE: "border-warning/50 bg-warning/10 hover:bg-warning/20 border-dashed",
};
const STATE_LABEL: Record<BedState, string> = {
  VACANT: "Vacant",
  RESERVED: "Reserved",
  OCCUPIED: "Occupied",
  MAINTENANCE: "Maintenance",
};

export interface BedTileData {
  id: string;
  label: string;
  monthlyRentPaise: number;
  state: BedState;
  block: "NONE" | "MAINTENANCE";
  blockReason: string | null;
  resident: { id: string; fullName: string } | null;
}

/** One bed on the occupancy board. Label + text state, never colour alone. */
export function BedTile({ bed, roomNumber, canManage }: { bed: BedTileData; roomNumber: string; canManage: boolean }) {
  const content = (
    <>
      <span className="flex items-center justify-between gap-1">
        <span className="font-semibold">Bed {bed.label}</span>
        {bed.state === "MAINTENANCE" ? <WrenchIcon className="size-3.5 text-warning" /> : null}
      </span>
      <span className="truncate text-xs">{bed.resident ? bed.resident.fullName : STATE_LABEL[bed.state]}</span>
      <span className="text-[11px] text-muted-foreground tabular-nums">{formatINR(bed.monthlyRentPaise)}/mo</span>
    </>
  );
  const className = cn(
    "flex w-full min-w-0 flex-col gap-0.5 rounded-lg border p-2.5 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring",
    STATE_STYLES[bed.state],
  );

  if (bed.resident) {
    return (
      <Link href={`/residents/${bed.resident.id}`} className={className} aria-label={`Bed ${bed.label}: ${STATE_LABEL[bed.state]}, ${bed.resident.fullName}`}>
        {content}
      </Link>
    );
  }
  if (!canManage) {
    return <div className={className}>{content}</div>;
  }
  return (
    <FormDialog
      trigger={
        <button type="button" className={className} aria-label={`Bed ${bed.label}: ${STATE_LABEL[bed.state]}. Edit bed`}>
          {content}
        </button>
      }
      title={`Room ${roomNumber} · Bed ${bed.label}`}
      description={
        bed.state === "MAINTENANCE" ? (
          <>
            Out of service: {bed.blockReason}. <Pill tone="warning">Not sellable</Pill>
          </>
        ) : (
          "This bed is vacant. Allocate it from a resident's profile, or edit it here."
        )
      }
      action={updateBedAction}
      submitLabel="Save bed"
    >
      <input type="hidden" name="bedId" value={bed.id} />
      <MoneyField label="Monthly rent" name="monthlyRentPaise" defaultValue={paiseToRupeeInput(bed.monthlyRentPaise)} required />
      <SelectField
        label="Availability"
        name="block"
        defaultValue={bed.block}
        options={[
          { value: "NONE", label: "In service (sellable)" },
          { value: "MAINTENANCE", label: "Under maintenance (not sellable)" },
        ]}
      />
      <TextField label="Maintenance reason" name="blockReason" defaultValue={bed.blockReason ?? ""} hint="Required when taking the bed out of service." />
    </FormDialog>
  );
}
