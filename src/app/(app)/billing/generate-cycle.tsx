"use client";

import { CalendarPlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog";
import { SelectField, TextField } from "@/components/forms";
import { generateCycleAction } from "@/app/actions/billing";

export function GenerateCycleDialog({ properties, defaultPeriod }: { properties: { id: string; name: string }[]; defaultPeriod: string }) {
  return (
    <FormDialog
      trigger={
        <Button>
          <CalendarPlusIcon /> Generate rent cycle
        </Button>
      }
      title="Generate monthly rent invoices"
      description="Creates one invoice per resident staying during the month, prorated for partial months. Safe to run again: residents already invoiced for the month are skipped."
      action={generateCycleAction}
      submitLabel="Generate invoices"
      pendingLabel="Generating…"
    >
      <SelectField
        label="Property"
        name="propertyId"
        options={properties.map((p) => ({ value: p.id, label: p.name }))}
        defaultValue={properties.length === 1 ? properties[0].id : ""}
        placeholder={properties.length === 1 ? undefined : "Choose a property"}
        required
      />
      <TextField label="Billing month" name="period" type="month" defaultValue={defaultPeriod} required />
    </FormDialog>
  );
}
