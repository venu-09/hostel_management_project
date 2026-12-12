import type { Metadata } from "next";
import { PageHeader } from "@/components/display";
import { AnnouncementList } from "@/components/announcement-list";
import { can } from "@/server/auth/permissions";
import { requirePage } from "@/server/auth/session";
import { listAnnouncements } from "@/server/services/operations";
import { propertyOptions } from "@/server/services/properties";
import { DeleteAnnouncement, NewAnnouncementDialog } from "./announcement-dialogs";

export const metadata: Metadata = { title: "Announcements" };

export default async function AnnouncementsPage() {
  const ctx = await requirePage("announcement.view");
  const canManage = can(ctx.role, "announcement.manage");
  const [announcements, properties] = await Promise.all([listAnnouncements(ctx), canManage ? propertyOptions(ctx) : []]);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Announcements"
        description="Notices for residents and staff."
        actions={canManage && properties.length > 0 ? <NewAnnouncementDialog properties={properties} allowAll={ctx.propertyIds === "ALL"} /> : null}
      />
      <AnnouncementList
        announcements={announcements}
        showAudience
        renderActions={canManage ? (a) => <DeleteAnnouncement id={a.id} title={a.title} /> : undefined}
      />
    </div>
  );
}
