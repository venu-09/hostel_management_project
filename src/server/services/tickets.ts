import { db } from "@/lib/db";
import type { Prisma, TicketPriority, TicketStatus } from "@/generated/prisma/client";
import { assertCan, assertPropertyAccess, scope, type Ctx } from "@/server/auth/context";
import { conflict, forbidden, invalid, notFound } from "@/server/errors";
import { audit, nextNumber } from "./shared";
import { canTransition, TICKET_STATUS_LABELS as STATUS_LABELS } from "@/server/domain/tickets";

/** Who may see which tickets: maintenance staff only their own, residents only theirs. */
function visibility(ctx: Ctx): Prisma.TicketWhereInput {
  if (ctx.role === "RESIDENT") return { organizationId: ctx.organizationId, residentId: ctx.residentId ?? "-" };
  if (ctx.role === "MAINTENANCE") return { ...scope(ctx), assigneeId: ctx.userId };
  return scope(ctx);
}

export interface TicketInput {
  propertyId?: string;
  roomId?: string;
  category: string;
  priority: TicketPriority;
  title: string;
  description: string;
}

export async function createTicket(ctx: Ctx, input: TicketInput) {
  let propertyId = input.propertyId;
  let roomId = input.roomId;
  let residentId: string | undefined;

  if (ctx.role === "RESIDENT") {
    // Residents raise tickets for their own room; property and room come from their stay.
    const stay = await db.stay.findFirst({
      where: { residentId: ctx.residentId ?? "-", status: "ACTIVE" },
      include: { bed: true },
    });
    if (!stay) throw conflict("You need an active stay to raise a complaint.");
    propertyId = stay.propertyId;
    roomId = stay.bed.roomId;
    residentId = stay.residentId;
  } else {
    assertCan(ctx, "ticket.manage");
    if (!propertyId) throw invalid("Choose a property.");
    assertPropertyAccess(ctx, propertyId);
    if (roomId) {
      const room = await db.room.findFirst({ where: { id: roomId, propertyId } });
      if (!room) throw invalid("The room does not belong to this property.");
    }
  }

  return db.$transaction(async (tx) => {
    const number = await nextNumber(tx, ctx.organizationId, "TKT");
    const ticket = await tx.ticket.create({
      data: {
        organizationId: ctx.organizationId,
        propertyId: propertyId!,
        number,
        roomId,
        residentId,
        category: input.category,
        priority: input.priority,
        title: input.title,
        description: input.description,
        createdById: ctx.userId,
        events: { create: { actorId: ctx.userId, actorName: ctx.name, toStatus: "OPEN", note: "Ticket created" } },
      },
    });
    await audit(tx, ctx, {
      action: "ticket.created",
      entityType: "Ticket",
      entityId: ticket.id,
      summary: `${number} ${input.priority === "URGENT" ? "(URGENT) " : ""}${input.title}`,
    });
    return ticket;
  });
}

export async function listTickets(ctx: Ctx, filters: { status?: TicketStatus | "ACTIVE"; propertyId?: string } = {}) {
  if (ctx.role !== "RESIDENT") assertCan(ctx, "ticket.view");
  return db.ticket.findMany({
    where: {
      ...visibility(ctx),
      ...(filters.propertyId ? { AND: [{ propertyId: filters.propertyId }] } : {}),
      ...(filters.status === "ACTIVE"
        ? { status: { in: ["OPEN", "IN_PROGRESS"] } }
        : filters.status
          ? { status: filters.status }
          : {}),
    },
    orderBy: [{ status: "asc" }, { priority: "desc" }, { createdAt: "desc" }],
    take: 200,
    include: {
      property: { select: { name: true } },
      room: { select: { number: true } },
      resident: { select: { fullName: true } },
      assignee: { select: { name: true } },
    },
  });
}

export async function getTicket(ctx: Ctx, ticketId: string) {
  if (ctx.role !== "RESIDENT") assertCan(ctx, "ticket.view");
  const ticket = await db.ticket.findFirst({
    where: { id: ticketId, ...visibility(ctx) },
    include: {
      property: { select: { id: true, name: true } },
      room: { select: { number: true } },
      resident: { select: { id: true, fullName: true, phone: true } },
      assignee: { select: { id: true, name: true } },
      events: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!ticket) throw notFound("Ticket");
  return ticket;
}

/**
 * Status change, assignment and/or comment in one timeline event. The history
 * is append-only; closing never deletes anything (FR-12).
 */
export async function updateTicket(
  ctx: Ctx,
  input: { ticketId: string; status?: TicketStatus; assigneeId?: string; note?: string },
) {
  const ticket = await getTicket(ctx, input.ticketId);
  const isResident = ctx.role === "RESIDENT";
  const isManager = ctx.role === "OWNER" || ctx.role === "MANAGER";

  if (input.assigneeId !== undefined && input.assigneeId !== (ticket.assignee?.id ?? undefined)) {
    if (!isManager) throw forbidden("Only a manager can assign tickets.");
    const assignee = await db.user.findFirst({
      where: {
        id: input.assigneeId,
        organizationId: ctx.organizationId,
        isActive: true,
        role: { in: ["MAINTENANCE", "MANAGER", "OWNER"] },
      },
      include: { propertyAccess: true },
    });
    if (!assignee) throw invalid("Choose an active staff member.");
    if (assignee.role !== "OWNER" && !assignee.propertyAccess.some((a) => a.propertyId === ticket.property.id)) {
      throw invalid(`${assignee.name} does not have access to ${ticket.property.name}.`);
    }
  }

  let nextStatus = input.status;
  if (nextStatus && nextStatus !== ticket.status) {
    if (!canTransition(ticket.status, nextStatus)) {
      throw conflict(`A ${STATUS_LABELS[ticket.status].toLowerCase()} ticket cannot be moved to ${STATUS_LABELS[nextStatus].toLowerCase()}.`);
    }
    // Residents may only confirm (close) or reopen a resolved ticket.
    if (isResident && !(ticket.status === "RESOLVED" && (nextStatus === "OPEN" || nextStatus === "CLOSED"))) {
      throw forbidden("You can reopen or close a ticket once it is resolved.");
    }
    if (ctx.role === "MAINTENANCE" && nextStatus === "CLOSED") throw forbidden("Only a manager can close tickets.");
    if (nextStatus === "OPEN" && ticket.status === "RESOLVED" && !input.note) {
      throw invalid("Say why the ticket is being reopened.");
    }
  } else {
    nextStatus = undefined;
  }

  const assigneeChanged = input.assigneeId !== undefined && input.assigneeId !== (ticket.assignee?.id ?? undefined);
  if (!nextStatus && !assigneeChanged && !input.note) throw invalid("Nothing to update.");

  await db.$transaction(async (tx) => {
    const assignee = assigneeChanged ? await tx.user.findUnique({ where: { id: input.assigneeId! } }) : null;
    // Optimistic check: refuse if someone else changed the status meanwhile.
    const updated = await tx.ticket.updateMany({
      where: { id: ticket.id, status: ticket.status },
      data: {
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(nextStatus === "RESOLVED" ? { resolvedAt: new Date() } : {}),
        ...(nextStatus === "OPEN" ? { resolvedAt: null } : {}),
        ...(assigneeChanged ? { assigneeId: input.assigneeId } : {}),
      },
    });
    if (updated.count === 0) throw conflict("This ticket was updated by someone else. Refresh and try again.");
    const notes = [assignee ? `Assigned to ${assignee.name}` : null, input.note ?? null].filter(Boolean).join(" — ");
    await tx.ticketEvent.create({
      data: {
        ticketId: ticket.id,
        actorId: ctx.userId,
        actorName: ctx.name,
        fromStatus: nextStatus ? ticket.status : null,
        toStatus: nextStatus ?? null,
        note: notes || null,
      },
    });
    await audit(tx, ctx, {
      action: "ticket.updated",
      entityType: "Ticket",
      entityId: ticket.id,
      summary: `${ticket.number}: ${[nextStatus ? `${STATUS_LABELS[ticket.status]} → ${STATUS_LABELS[nextStatus]}` : null, notes || null].filter(Boolean).join(" · ")}`,
    });
  });
}

/** Staff that can be assigned tickets for a property. */
export async function assignableStaff(ctx: Ctx, propertyId: string) {
  return db.user.findMany({
    where: {
      organizationId: ctx.organizationId,
      isActive: true,
      OR: [
        { role: "OWNER" },
        { role: { in: ["MAINTENANCE", "MANAGER"] }, propertyAccess: { some: { propertyId } } },
      ],
    },
    select: { id: true, name: true, role: true },
    orderBy: { name: "asc" },
  });
}
