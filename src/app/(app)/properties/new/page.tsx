import type { Metadata } from "next";
import { PageHeader } from "@/components/display";
import { requirePage } from "@/server/auth/session";
import { NewPropertyForm } from "./new-property-form";

export const metadata: Metadata = { title: "Add property" };

export default async function NewPropertyPage() {
  await requirePage("property.manage");
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Add a property"
        description="You can add rooms and beds right after saving."
        back={{ href: "/properties", label: "Properties" }}
      />
      <div className="rounded-xl border bg-card p-5">
        <NewPropertyForm />
      </div>
    </div>
  );
}
