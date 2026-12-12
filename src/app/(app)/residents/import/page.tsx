import type { Metadata } from "next";
import { PageHeader } from "@/components/display";
import { requirePage } from "@/server/auth/session";
import { IMPORT_COLUMNS, IMPORT_TEMPLATE } from "@/server/services/imports";
import { propertyOptions } from "@/server/services/properties";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Import residents" };

export default async function ImportPage() {
  const ctx = await requirePage("resident.import");
  const properties = await propertyOptions(ctx);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Import residents from a spreadsheet"
        description="Bring your existing register across. Check first — nothing is saved until you confirm, and re-importing the same file never creates duplicates."
        back={{ href: "/residents", label: "Residents" }}
      />
      <ImportForm properties={properties} columns={[...IMPORT_COLUMNS]} template={IMPORT_TEMPLATE} />
    </div>
  );
}
