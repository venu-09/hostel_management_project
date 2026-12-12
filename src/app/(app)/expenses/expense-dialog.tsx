"use client";

import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog";
import { MoneyField, SelectField, TextField } from "@/components/forms";
import { createExpenseAction } from "@/app/actions/operations";

export function ExpenseDialog({
  properties,
  categories,
  today,
}: {
  properties: { id: string; name: string }[];
  categories: readonly string[];
  today: string;
}) {
  return (
    <FormDialog
      trigger={
        <Button>
          <PlusIcon /> Record expense
        </Button>
      }
      title="Record an expense"
      action={createExpenseAction}
      submitLabel="Save expense"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Property"
          name="propertyId"
          options={properties.map((p) => ({ value: p.id, label: p.name }))}
          defaultValue={properties.length === 1 ? properties[0].id : ""}
          placeholder={properties.length === 1 ? undefined : "Choose a property"}
          required
        />
        <SelectField label="Category" name="category" options={categories.map((c) => ({ value: c, label: c }))} placeholder="Choose a category" required />
        <MoneyField label="Amount" name="amountPaise" required />
        <TextField label="Date" name="spentOn" type="date" defaultValue={today} max={today} required />
        <TextField label="Vendor" name="vendor" className="sm:col-span-2" />
      </div>
      <TextField label="Description" name="description" placeholder="e.g. BESCOM bill, Nov" />
    </FormDialog>
  );
}
