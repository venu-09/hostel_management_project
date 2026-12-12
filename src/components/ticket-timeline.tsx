import { CircleDotIcon, MessageSquareIcon } from "lucide-react";
import { StatusBadge } from "@/components/status";
import { formatDateTime } from "@/server/domain/dates";

interface TicketEvent {
  id: string;
  actorName: string;
  fromStatus: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED" | null;
  toStatus: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED" | null;
  note: string | null;
  createdAt: Date;
}

/** Append-only ticket history, shared by staff and resident views. */
export function TicketTimeline({ events }: { events: TicketEvent[] }) {
  return (
    <ol className="relative space-y-5 border-l pl-6">
      {events.map((event) => (
        <li key={event.id} className="relative">
          <span className="absolute -left-[33px] top-0.5 flex size-4 items-center justify-center rounded-full bg-background">
            {event.toStatus ? <CircleDotIcon className="size-4 text-primary" /> : <MessageSquareIcon className="size-3.5 text-muted-foreground" />}
          </span>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{event.actorName}</span>
            {event.toStatus ? (
              <>
                <span className="text-muted-foreground">{event.fromStatus ? "moved it to" : "opened it as"}</span>
                <StatusBadge kind="ticket" value={event.toStatus} />
              </>
            ) : (
              <span className="text-muted-foreground">commented</span>
            )}
          </div>
          <time className="text-xs text-muted-foreground" dateTime={event.createdAt.toISOString()}>
            {formatDateTime(event.createdAt)}
          </time>
          {event.note ? <p className="mt-1 whitespace-pre-wrap text-sm">{event.note}</p> : null}
        </li>
      ))}
    </ol>
  );
}
