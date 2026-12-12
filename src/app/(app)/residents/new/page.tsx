import type { Metadata } from "next";
import { PageHeader } from "@/components/display";
import { requirePage } from "@/server/auth/session";
import { propertyOptions } from "@/server/services/properties";
import { NewResidentForm } from "./new-resident-form";

export const metadata: Metadata = { title: "Register resident" };

export default async function NewResidentPage() {
  const ctx = await requirePage("resident.manage");
  const properties = await propertyOptions(ctx);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Register a resident"
        description="Create the profile first; allocate a bed and collect the deposit from their page."
        back={{ href: "/residents", label: "Residents" }}
      />
      <div className="rounded-xl border bg-card p-5">
        <NewResidentForm properties={properties} />
      </div>
    </div>
  );
}
