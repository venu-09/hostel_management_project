"use client";

import { MegaphoneIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction, FormDialog } from "@/components/form-dialog";
import { SelectField, TextAreaField, TextField } from "@/components/forms";
import { createAnnouncementAction, deleteAnnouncementAction } from "@/app/actions/operations";

export function NewAnnouncementDialog({ properties, allowAll }: { properties: { id: string; name: string }[]; allowAll: boolean }) {
  return (
    <FormDialog
      trigger={
        <Button>
          <MegaphoneIcon /> New announcement
        </Button>
      }
      title="Publish an announcement"
      description="Shown on residents' portal and staff dashboards, depending on the audience. Avoid personal or confidential details."
      action={createAnnouncementAction}
      submitLabel="Publish"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Property"
          name="propertyId"
          options={[...(allowAll ? [{ value: "ALL", label: "All properties" }] : []), ...properties.map((p) => ({ value: p.id, label: p.name }))]}
          defaultValue={allowAll ? "ALL" : properties[0]?.id}
          required
        />
        <SelectField
          label="Audience"
          name="audience"
          defaultValue="EVERYONE"
          options={[
            { value: "EVERYONE", label: "Residents and staff" },
            { value: "RESIDENTS", label: "Residents only" },
            { value: "STAFF", label: "Staff only" },
          ]}
        />
      </div>
      <TextField label="Title" name="title" required maxLength={120} />
      <TextAreaField label="Message" name="body" required rows={5} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="pinned" className="accent-primary" /> Pin to the top
      </label>
    </FormDialog>
  );
}

export function DeleteAnnouncement({ id, title }: { id: string; title: string }) {
  return (
    <ConfirmAction
      action={deleteAnnouncementAction}
      fields={{ announcementId: id }}
      variant="ghost"
      label={<Trash2Icon aria-label={`Remove ${title}`} />}
      title="Remove this announcement?"
      description="It disappears for everyone. The removal is recorded in the audit log."
      confirmLabel="Remove"
    />
  );
}
