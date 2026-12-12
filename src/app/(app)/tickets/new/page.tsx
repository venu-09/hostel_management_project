import type { Metadata } from "next";
import { PageHeader } from "@/components/display";
import { requirePage } from "@/server/auth/session";
import { propertyOptions, roomOptions } from "@/server/services/properties";
import { NewTicketForm } from "./new-ticket-form";

export const metadata: Metadata = { title: "New ticket" };

export default async function NewTicketPage() {
  const ctx = await requirePage("ticket.manage");
  const [properties, rooms] = await Promise.all([propertyOptions(ctx), roomOptions(ctx)]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="New maintenance ticket" back={{ href: "/tickets", label: "Maintenance" }} />
      <div className="rounded-xl border bg-card p-5">
        <NewTicketForm properties={properties} rooms={rooms} />
      </div>
    </div>
  );
}
