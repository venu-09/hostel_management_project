"use client";

import { SelectField, TextAreaField, TextField } from "@/components/forms";

const ID_TYPES = ["Aadhaar", "PAN", "Passport", "Driving licence", "Voter ID", "College ID", "Other"];

export interface ResidentDefaults {
  fullName?: string;
  phone?: string;
  email?: string | null;
  idType?: string | null;
  idLast4?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  occupation?: string | null;
  notes?: string | null;
}

export function ResidentFields({
  defaults = {},
  properties,
}: {
  defaults?: ResidentDefaults;
  properties?: { id: string; name: string }[];
}) {
  return (
    <div className="min-w-0 space-y-6">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Personal details</legend>
        <TextField label="Full name" name="fullName" defaultValue={defaults.fullName} autoComplete="off" required autoFocus />
        <TextField label="Mobile number" name="phone" type="tel" defaultValue={defaults.phone} inputMode="tel" placeholder="98765 43210" required hint="Used to detect duplicates." />
        <TextField label="Email" name="email" type="email" defaultValue={defaults.email ?? ""} hint="Needed for portal access." />
        <TextField label="Occupation / course" name="occupation" defaultValue={defaults.occupation ?? ""} />
        {properties ? (
          <SelectField
            label="Property"
            name="propertyId"
            options={properties.map((p) => ({ value: p.id, label: p.name }))}
            defaultValue={properties.length === 1 ? properties[0].id : undefined}
            placeholder={properties.length === 1 ? undefined : "Choose a property"}
            required
          />
        ) : null}
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Emergency contact</legend>
        <TextField label="Name" name="emergencyContactName" defaultValue={defaults.emergencyContactName ?? ""} />
        <TextField label="Phone" name="emergencyContactPhone" type="tel" defaultValue={defaults.emergencyContactPhone ?? ""} />
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-1 text-sm font-medium">Identity verification</legend>
        <p className="text-xs text-muted-foreground sm:col-span-2">
          Record only the document type and its last four characters. Do not store full Aadhaar or ID numbers.
        </p>
        <SelectField
          label="Document type"
          name="idType"
          options={ID_TYPES.map((t) => ({ value: t, label: t }))}
          defaultValue={defaults.idType ?? ""}
          placeholder="Not verified yet"
        />
        <TextField label="Last 4 characters" name="idLast4" defaultValue={defaults.idLast4 ?? ""} maxLength={4} autoComplete="off" />
      </fieldset>

      <TextAreaField label="Notes" name="notes" defaultValue={defaults.notes ?? ""} rows={3} hint="Visible to staff only." />
    </div>
  );
}
