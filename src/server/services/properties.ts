import { db } from "@/lib/db";
import type { PropertyType } from "@/generated/prisma/enums";
import { assertCan, assertPropertyAccess, scope, type Ctx, scopeTo } from "@/server/auth/context";
import { deriveBedState, summarizeOccupancy, type BedState } from "@/server/domain/beds";
import { conflict, isUniqueViolation, notFound } from "@/server/errors";
import { audit } from "./shared";

const LIVE = ["RESERVED", "ACTIVE"] as const;

export async function listProperties(ctx: Ctx, { includeArchived = false } = {}) {
  assertCan(ctx, "property.view");
  const properties = await db.property.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(ctx.propertyIds === "ALL" ? {} : { id: { in: ctx.propertyIds } }),
      ...(includeArchived ? {} : { archivedAt: null }),
    },
    orderBy: { name: "asc" },
    include: {
      beds: { select: { block: true, stays: { where: { status: { in: [...LIVE] } }, select: { status: true } } } },
      _count: { select: { rooms: true } },
    },
  });
  return properties.map(({ beds, ...property }) => ({
    ...property,
    occupancy: summarizeOccupancy(
      beds.map((bed) => deriveBedState(bed.block, bed.stays[0]?.status as "RESERVED" | "ACTIVE" | undefined)),
    ),
  }));
}

/** Lightweight list for dropdowns — only properties the caller can access. */
export async function propertyOptions(ctx: Ctx) {
  return db.property.findMany({
    where: {
      organizationId: ctx.organizationId,
      archivedAt: null,
      ...(ctx.propertyIds === "ALL" ? {} : { id: { in: ctx.propertyIds } }),
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, noticePeriodDays: true },
  });
}

/** Rooms of the caller's properties, for pickers (e.g. which room a ticket concerns). */
export async function roomOptions(ctx: Ctx) {
  return db.room.findMany({
    where: { property: { ...scope(ctx), archivedAt: null } },
    orderBy: [{ propertyId: "asc" }, { floor: "asc" }, { number: "asc" }],
    select: { id: true, number: true, propertyId: true },
  });
}

export async function getPropertyBoard(ctx: Ctx, propertyId: string) {
  assertCan(ctx, "property.view");
  assertPropertyAccess(ctx, propertyId);
  const property = await db.property.findFirst({
    where: { id: propertyId, organizationId: ctx.organizationId },
    include: {
      rooms: {
        orderBy: [{ floor: "asc" }, { number: "asc" }],
        include: {
          beds: {
            orderBy: { label: "asc" },
            include: {
              stays: {
                where: { status: { in: [...LIVE] } },
                include: { resident: { select: { id: true, fullName: true, status: true } } },
              },
            },
          },
        },
      },
    },
  });
  if (!property) throw notFound("Property");
  const rooms = property.rooms.map((room) => ({
    ...room,
    beds: room.beds.map(({ stays, ...bed }) => {
      const stay = stays[0] ?? null;
      return {
        ...bed,
        stay,
        state: deriveBedState(bed.block, stay?.status as "RESERVED" | "ACTIVE" | undefined) as BedState,
      };
    }),
  }));
  const occupancy = summarizeOccupancy(rooms.flatMap((room) => room.beds.map((bed) => bed.state)));
  return { ...property, rooms, occupancy };
}

export interface PropertyInput {
  name: string;
  type: PropertyType;
  address: string;
  city: string;
  noticePeriodDays: number;
  dueDay: number;
  lateFeePaise: number;
}

export async function createProperty(ctx: Ctx, input: PropertyInput) {
  assertCan(ctx, "property.manage");
  try {
    return await db.$transaction(async (tx) => {
      const property = await tx.property.create({ data: { ...input, organizationId: ctx.organizationId } });
      // A non-owner who creates a property must be able to manage it.
      if (ctx.propertyIds !== "ALL") {
        await tx.propertyAccess.create({ data: { userId: ctx.userId, propertyId: property.id } });
      }
      await audit(tx, ctx, {
        action: "property.created",
        entityType: "Property",
        entityId: property.id,
        summary: `Created property ${property.name}`,
      });
      return property;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("A property with this name already exists.");
    throw error;
  }
}

export async function updateProperty(ctx: Ctx, propertyId: string, input: PropertyInput) {
  assertCan(ctx, "property.manage");
  assertPropertyAccess(ctx, propertyId);
  try {
    return await db.$transaction(async (tx) => {
      const updated = await tx.property.updateMany({
        where: { id: propertyId, organizationId: ctx.organizationId },
        data: input,
      });
      if (updated.count === 0) throw notFound("Property");
      await audit(tx, ctx, {
        action: "property.updated",
        entityType: "Property",
        entityId: propertyId,
        summary: `Updated settings of ${input.name}`,
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("A property with this name already exists.");
    throw error;
  }
}

/** Properties are archived, never deleted, so history stays intact (FR-01). */
export async function archiveProperty(ctx: Ctx, propertyId: string) {
  assertCan(ctx, "property.manage");
  assertPropertyAccess(ctx, propertyId);
  return db.$transaction(async (tx) => {
    const property = await tx.property.findFirst({ where: { id: propertyId, organizationId: ctx.organizationId } });
    if (!property) throw notFound("Property");
    const live = await tx.stay.count({ where: { propertyId, status: { in: [...LIVE] } } });
    if (live > 0) throw conflict(`This property still has ${live} live stay(s). Check everyone out first.`);
    await tx.property.update({ where: { id: propertyId }, data: { archivedAt: new Date() } });
    await audit(tx, ctx, {
      action: "property.archived",
      entityType: "Property",
      entityId: propertyId,
      summary: `Archived property ${property.name}`,
    });
  });
}

export async function createRoomWithBeds(
  ctx: Ctx,
  input: { propertyId: string; number: string; floor: number; roomType: string; bedCount: number; monthlyRentPaise: number },
) {
  assertCan(ctx, "property.manage");
  assertPropertyAccess(ctx, input.propertyId);
  try {
    return await db.$transaction(async (tx) => {
      const property = await tx.property.findFirst({
        where: { id: input.propertyId, organizationId: ctx.organizationId, archivedAt: null },
      });
      if (!property) throw notFound("Property");
      const room = await tx.room.create({
        data: {
          organizationId: ctx.organizationId,
          propertyId: input.propertyId,
          number: input.number,
          floor: input.floor,
          roomType: input.roomType,
        },
      });
      await tx.bed.createMany({
        data: Array.from({ length: input.bedCount }, (_, index) => ({
          organizationId: ctx.organizationId,
          propertyId: input.propertyId,
          roomId: room.id,
          label: String.fromCharCode(65 + index),
          monthlyRentPaise: input.monthlyRentPaise,
        })),
      });
      await audit(tx, ctx, {
        action: "room.created",
        entityType: "Room",
        entityId: room.id,
        summary: `Added room ${room.number} with ${input.bedCount} bed(s) to ${property.name}`,
      });
      return room;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict(`Room ${input.number} already exists in this property.`);
    throw error;
  }
}

export async function addBed(ctx: Ctx, input: { roomId: string; label: string; monthlyRentPaise: number }) {
  assertCan(ctx, "property.manage");
  const room = await db.room.findFirst({ where: { id: input.roomId, organizationId: ctx.organizationId } });
  if (!room) throw notFound("Room");
  assertPropertyAccess(ctx, room.propertyId);
  try {
    return await db.$transaction(async (tx) => {
      const bed = await tx.bed.create({
        data: {
          organizationId: ctx.organizationId,
          propertyId: room.propertyId,
          roomId: room.id,
          label: input.label.toUpperCase(),
          monthlyRentPaise: input.monthlyRentPaise,
        },
      });
      await audit(tx, ctx, {
        action: "bed.created",
        entityType: "Bed",
        entityId: bed.id,
        summary: `Added bed ${room.number}-${bed.label}`,
      });
      return bed;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict(`Bed ${input.label} already exists in room ${room.number}.`);
    throw error;
  }
}

export async function updateBed(
  ctx: Ctx,
  input: { bedId: string; monthlyRentPaise: number; block: "NONE" | "MAINTENANCE"; blockReason?: string },
) {
  assertCan(ctx, "property.manage");
  return db.$transaction(async (tx) => {
    const bed = await tx.bed.findFirst({
      where: { id: input.bedId, organizationId: ctx.organizationId },
      include: { room: true, stays: { where: { status: { in: [...LIVE] } } } },
    });
    if (!bed) throw notFound("Bed");
    assertPropertyAccess(ctx, bed.propertyId);
    if (input.block === "MAINTENANCE" && bed.stays.length > 0) {
      throw conflict("This bed is occupied or reserved. Move the resident before blocking it.");
    }
    await tx.bed.update({
      where: { id: bed.id },
      data: {
        monthlyRentPaise: input.monthlyRentPaise,
        block: input.block,
        blockReason: input.block === "MAINTENANCE" ? input.blockReason : null,
      },
    });
    await audit(tx, ctx, {
      action: "bed.updated",
      entityType: "Bed",
      entityId: bed.id,
      summary:
        input.block !== bed.block
          ? `Bed ${bed.room.number}-${bed.label} ${input.block === "MAINTENANCE" ? `blocked: ${input.blockReason}` : "returned to service"}`
          : `Updated bed ${bed.room.number}-${bed.label}`,
    });
  });
}

/** Sellable beds for allocation pickers: not blocked and without a live stay. */
export async function availableBeds(ctx: Ctx, propertyId?: string) {
  const beds = await db.bed.findMany({
    where: {
      ...scopeTo(ctx, propertyId),
      block: "NONE",
      property: { archivedAt: null },
      stays: { none: { status: { in: [...LIVE] } } },
    },
    include: { room: true, property: { select: { name: true } } },
    orderBy: [{ property: { name: "asc" } }, { room: { number: "asc" } }, { label: "asc" }],
  });
  return beds.map((bed) => ({
    id: bed.id,
    propertyId: bed.propertyId,
    label: `${bed.property.name} · Room ${bed.room.number} · Bed ${bed.label}`,
    monthlyRentPaise: bed.monthlyRentPaise,
  }));
}
