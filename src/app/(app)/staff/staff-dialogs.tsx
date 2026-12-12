"use client";

import { useState } from "react";
import { KeyRoundIcon, PencilIcon, UserPlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction, FormDialog } from "@/components/form-dialog";
import { SelectField, TextField } from "@/components/forms";
import { CopyLink } from "@/app/(app)/residents/[id]/resident-dialogs";
import { inviteStaffAction, reissueInviteAction, setStaffActiveAction, updateStaffAction } from "@/app/actions/operations";

const ROLES = [
  { value: "MANAGER", label: "Manager — residents, beds, operations" },
  { value: "ACCOUNTANT", label: "Accountant — billing, payments, reports" },
  { value: "MAINTENANCE", label: "Maintenance — assigned tickets only" },
];

function PropertyChecks({ properties, selected }: { properties: { id: string; name: string }[]; selected?: string[] }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Property access</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {properties.map((p) => (
          <label key={p.id} className="flex items-center gap-2 rounded-lg border p-2.5 text-sm has-checked:border-primary has-checked:bg-primary/5">
            <input type="checkbox" name="propertyIds[]" value={p.id} defaultChecked={selected ? selected.includes(p.id) : properties.length === 1} className="accent-primary" />
            {p.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function InviteStaffDialog({ properties }: { properties: { id: string; name: string }[] }) {
  const [link, setLink] = useState<string | null>(null);
  return (
    <FormDialog
      trigger={
        <Button>
          <UserPlusIcon /> Invite staff
        </Button>
      }
      title={link ? "Invitation created" : "Invite a staff member"}
      description="Everyone gets their own login — no shared accounts. They set their own password from the link."
      action={inviteStaffAction}
      submitLabel={link ? "Invite another" : "Create invitation"}
      closeOnSuccess={false}
      onSuccess={(state) => setLink((state.data as { link: string } | undefined)?.link ?? null)}
    >
      {link ? <CopyLink path={link} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Name" name="name" required />
        <TextField label="Email" name="email" type="email" required />
      </div>
      <SelectField label="Role" name="role" options={ROLES} placeholder="Choose a role" required />
      <PropertyChecks properties={properties} />
    </FormDialog>
  );
}

export function EditStaffDialog({
  user,
  properties,
}: {
  user: { id: string; name: string; role: string; propertyIds: string[] };
  properties: { id: string; name: string }[];
}) {
  return (
    <FormDialog
      trigger={
        <Button variant="ghost" size="sm">
          <PencilIcon /> Edit
        </Button>
      }
      title={`Edit ${user.name}`}
      description="Changes take effect immediately: their current sessions are signed out."
      action={updateStaffAction}
      submitLabel="Save access"
    >
      <input type="hidden" name="userId" value={user.id} />
      <SelectField label="Role" name="role" options={ROLES} defaultValue={user.role} required />
      <PropertyChecks properties={properties} selected={user.propertyIds} />
    </FormDialog>
  );
}

export function ToggleActive({ userId, name, active }: { userId: string; name: string; active: boolean }) {
  return (
    <ConfirmAction
      action={setStaffActiveAction}
      fields={{ userId, active: active ? "false" : "true" }}
      variant={active ? "ghost" : "outline"}
      label={active ? "Deactivate" : "Reactivate"}
      title={active ? `Deactivate ${name}?` : `Reactivate ${name}?`}
      description={
        active
          ? "They are signed out everywhere and can no longer sign in. Their history stays intact."
          : "They will be able to sign in again with their existing password."
      }
      confirmLabel={active ? "Deactivate" : "Reactivate"}
    />
  );
}

export function ReissueInvite({ userId, name }: { userId: string; name: string }) {
  const [link, setLink] = useState<string | null>(null);
  return (
    <FormDialog
      trigger={
        <Button variant="ghost" size="sm">
          <KeyRoundIcon /> Invite link
        </Button>
      }
      title={`New invitation for ${name}`}
      description="Creates a fresh 7-day link. Any previous link stops working."
      action={reissueInviteAction}
      submitLabel={link ? "Generate again" : "Generate link"}
      closeOnSuccess={false}
      onSuccess={(state) => setLink((state.data as { link: string } | undefined)?.link ?? null)}
    >
      <input type="hidden" name="userId" value={userId} />
      {link ? <CopyLink path={link} /> : null}
    </FormDialog>
  );
}
