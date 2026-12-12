import type { Metadata } from "next";
import { PageHeader } from "@/components/display";
import { requirePage } from "@/server/auth/session";
import { loadOr404 } from "@/server/page-helpers";
import { getResidentProfile } from "@/server/services/residents";
import { EditResidentForm } from "./edit-resident-form";

export const metadata: Metadata = { title: "Edit resident" };

export default async function EditResidentPage({ params }: PageProps<"/residents/[id]/edit">) {
  const ctx = await requirePage("resident.manage");
  const { id } = await params;
  const resident = await loadOr404(getResidentProfile(ctx, id));
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={`Edit ${resident.fullName}`} back={{ href: `/residents/${resident.id}`, label: resident.fullName }} />
      <div className="rounded-xl border bg-card p-5">
        <EditResidentForm
          residentId={resident.id}
          defaults={{
            fullName: resident.fullName,
            phone: resident.phone,
            email: resident.email,
            idType: resident.idType,
            idLast4: resident.idLast4,
            emergencyContactName: resident.emergencyContactName,
            emergencyContactPhone: resident.emergencyContactPhone,
            occupation: resident.occupation,
            notes: resident.notes,
          }}
        />
      </div>
    </div>
  );
}
