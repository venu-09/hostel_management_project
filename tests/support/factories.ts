import { db } from "@/lib/db";
import type { Role } from "@/generated/prisma/enums";
import type { Ctx } from "@/server/auth/context";
import { parseDateOnly, todayDateOnly, addDays } from "@/server/domain/dates";
import { createProperty, createRoomWithBeds } from "@/server/services/properties";
import { createResident } from "@/server/services/residents";

let sequence = 0;
const unique = () => `${Date.now().toString(36)}${(sequence++).toString(36)}`;

/** Empties every table between test files (test database only). */
export async function resetDatabase() {
  if (!process.env.DATABASE_URL?.includes("51219")) {
    throw new Error("Refusing to reset: DATABASE_URL is not the test database");
  }
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
}

export function ctxOf(user: { id: string; organizationId: string; name: string; email: string; role: Role; residentId: string | null }, propertyIds: Ctx["propertyIds"]): Ctx {
  return {
    userId: user.id,
    organizationId: user.organizationId,
    organizationName: "Test org",
    name: user.name,
    email: user.email,
    role: user.role,
    residentId: user.residentId,
    propertyIds,
  };
}

export async function createOrganization(name = "Test Hostels") {
  const organization = await db.organization.create({ data: { name } });
  const owner = await db.user.create({
    data: { organizationId: organization.id, name: "Olivia Owner", email: `owner-${unique()}@test.dev`, role: "OWNER" },
  });
  return { organization, owner: ctxOf(owner, "ALL") };
}

export async function createStaff(owner: Ctx, role: Exclude<Role, "OWNER" | "RESIDENT">, propertyIds: string[]) {
  const user = await db.user.create({
    data: {
      organizationId: owner.organizationId,
      name: `${role} ${unique()}`,
      email: `${role.toLowerCase()}-${unique()}@test.dev`,
      role,
      propertyAccess: { create: propertyIds.map((propertyId) => ({ propertyId })) },
    },
  });
  return ctxOf(user, propertyIds);
}

export async function createPropertyWithBeds(ctx: Ctx, { beds = 2, rentPaise = 900_000, name = `Property ${unique()}` } = {}) {
  const property = await createProperty(ctx, {
    name,
    type: "HOSTEL",
    address: "1 Test Road",
    city: "Bengaluru",
    noticePeriodDays: 30,
    dueDay: 5,
    lateFeePaise: 0,
  });
  const room = await createRoomWithBeds(ctx, {
    propertyId: property.id,
    number: "101",
    floor: 1,
    roomType: "Shared",
    bedCount: beds,
    monthlyRentPaise: rentPaise,
  });
  const bedRows = await db.bed.findMany({ where: { roomId: room.id }, orderBy: { label: "asc" } });
  return { property, room, beds: bedRows };
}

export async function createResidentIn(ctx: Ctx, propertyId: string, overrides: { phone?: string; fullName?: string; email?: string } = {}) {
  const digits = String(Math.floor(Math.random() * 1e9)).padStart(9, "0");
  return createResident(ctx, {
    propertyId,
    fullName: overrides.fullName ?? `Resident ${unique()}`,
    phone: overrides.phone ?? `9${digits}`,
    email: overrides.email,
  });
}

export const date = (value: string) => parseDateOnly(value)!;
export const today = () => todayDateOnly();
export const daysAgo = (days: number) => addDays(todayDateOnly(), -days);
export const key = () => `test-key-${unique()}`;
