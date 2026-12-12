import { MegaphoneIcon, PinIcon } from "lucide-react";
import { EmptyState } from "@/components/display";
import { Pill } from "@/components/status";
import { formatDateTime } from "@/server/domain/dates";

interface Announcement {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  audience: "EVERYONE" | "RESIDENTS" | "STAFF";
  createdAt: Date;
  property: { name: string } | null;
}

const AUDIENCE: Record<Announcement["audience"], string> = { EVERYONE: "Everyone", RESIDENTS: "Residents", STAFF: "Staff only" };

export function AnnouncementList({
  announcements,
  showAudience,
  renderActions,
}: {
  announcements: Announcement[];
  showAudience?: boolean;
  renderActions?: (announcement: Announcement) => React.ReactNode;
}) {
  if (announcements.length === 0) return <EmptyState icon={MegaphoneIcon} title="No announcements" />;
  return (
    <ul className="space-y-3">
      {announcements.map((a) => (
        <li key={a.id} className="rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="flex items-center gap-1.5 font-medium">
                {a.pinned ? <PinIcon className="size-3.5 text-primary" aria-label="Pinned" /> : null}
                {a.title}
              </h3>
              <p className="text-xs text-muted-foreground">
                {formatDateTime(a.createdAt)} · {a.property?.name ?? "All properties"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {showAudience ? <Pill tone={a.audience === "STAFF" ? "warning" : "neutral"}>{AUDIENCE[a.audience]}</Pill> : null}
              {renderActions?.(a)}
            </div>
          </div>
          <p className="mt-2 whitespace-pre-wrap text-sm">{a.body}</p>
        </li>
      ))}
    </ul>
  );
}
