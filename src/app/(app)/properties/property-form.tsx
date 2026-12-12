"use client";

import { MoneyField, SelectField, TextField } from "@/components/forms";
import { paiseToRupeeInput } from "@/server/domain/money";

const TYPES = [
  { value: "PG", label: "PG (paying guest)" },
  { value: "HOSTEL", label: "Hostel" },
  { value: "COLIVING", label: "Co-living" },
];

export interface PropertyDefaults {
  name?: string;
  type?: string;
  address?: string;
  city?: string;
  noticePeriodDays?: number;
  dueDay?: number;
  lateFeePaise?: number;
}

/** Shared fields for creating and editing a property. */
export function PropertyFields({ defaults = {} }: { defaults?: PropertyDefaults }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField label="Property name" name="name" defaultValue={defaults.name} required className="sm:col-span-2" placeholder="e.g. Green Leaf Koramangala" />
      <SelectField label="Type" name="type" options={TYPES} defaultValue={defaults.type ?? "PG"} required />
      <TextField label="City" name="city" defaultValue={defaults.city} required />
      <TextField label="Address" name="address" defaultValue={defaults.address} required className="sm:col-span-2" />
      <TextField
        label="Notice period (days)"
        name="noticePeriodDays"
        type="number"
        min={0}
        max={180}
        defaultValue={defaults.noticePeriodDays ?? 30}
        hint="Minimum days between notice and exit."
        required
      />
      <TextField
        label="Rent due day"
        name="dueDay"
        type="number"
        min={1}
        max={28}
        defaultValue={defaults.dueDay ?? 5}
        hint="Day of the month rent falls due (1–28)."
        required
      />
      <MoneyField
        label="Late fee"
        name="lateFeePaise"
        defaultValue={defaults.lateFeePaise !== undefined ? paiseToRupeeInput(defaults.lateFeePaise) : "0"}
        hint="Shown on overdue reminders; charge it as an extra when applicable."
      />
    </div>
  );
}
