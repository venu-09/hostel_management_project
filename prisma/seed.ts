/**
 * Demo data: "Green Leaf Residences" with two properties, staff in every
 * role, residents, three months of billing, payments, deposits, a completed
 * checkout, tickets, expenses and announcements.
 *
 * Re-runnable: it removes the previous demo organization first. Most data is
 * created through the same services the app uses, so it obeys the same rules.
 *
 *   npm run db:seed
 */
import "dotenv/config";
import { db } from "../src/lib/db";
import type { Ctx } from "../src/server/auth/context";
import { hashPassword } from "../src/server/auth/password";
import { addDays, maxDate, periodOf, shiftPeriod, todayDateOnly } from "../src/server/domain/dates";
import { DEMO_ACCOUNTS } from "../src/server/demo";
import { generateCycle, createAdhocInvoice } from "../src/server/services/billing";
import { createAnnouncement, createExpense } from "../src/server/services/operations";
import { recordDeposit, recordPayment } from "../src/server/services/payments";
import { createProperty, createRoomWithBeds, updateBed } from "../src/server/services/properties";
import { createResident } from "../src/server/services/residents";
import { approveSettlement, completeCheckout, prepareSettlement } from "../src/server/services/settlements";
import { allocateBed, giveNotice } from "../src/server/services/stays";
import { createTicket, updateTicket } from "../src/server/services/tickets";

const DEMO_PASSWORD = "demo1234";
const ORG_NAME = "Green Leaf Residences";
const today = todayDateOnly();
const ago = (days: number) => addDays(today, -days);
let keySeq = 0;
const key = () => `seed-${Date.now()}-${keySeq++}`;

async function removePreviousDemo() {
  const owner = await db.user.findUnique({ where: { email: DEMO_ACCOUNTS[0].email } });
  if (!owner) return;
  const organizationId = owner.organizationId;
  const where = { organizationId };
  // Children first: required relations are RESTRICT, so order matters.
  await db.paymentAllocation.deleteMany({ where: { payment: where } });
  await db.invoiceLine.deleteMany({ where: { invoice: where } });
  await db.settlementItem.deleteMany({ where: { settlement: where } });
  await db.settlement.deleteMany({ where });
  await db.depositEntry.deleteMany({ where });
  await db.payment.deleteMany({ where });
  await db.invoice.deleteMany({ where });
  await db.ticketEvent.deleteMany({ where: { ticket: where } });
  await db.ticket.deleteMany({ where });
  await db.stay.updateMany({ where, data: { previousStayId: null } });
  await db.stay.deleteMany({ where });
  await db.invite.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.resident.deleteMany({ where });
  await db.announcement.deleteMany({ where });
  await db.expense.deleteMany({ where });
  await db.organization.delete({ where: { id: organizationId } });
}

async function main() {
  console.log("Seeding demo organization…");
  await removePreviousDemo();
  const passwordHash = await hashPassword(DEMO_PASSWORD);

  const organization = await db.organization.create({ data: { name: ORG_NAME } });
  const account = (role: string) => DEMO_ACCOUNTS.find((a) => a.role === role)!;
  const ownerUser = await db.user.create({
    data: { organizationId: organization.id, name: account("OWNER").name, email: account("OWNER").email, role: "OWNER", passwordHash },
  });
  const owner: Ctx = {
    userId: ownerUser.id,
    organizationId: organization.id,
    organizationName: ORG_NAME,
    name: ownerUser.name,
    email: ownerUser.email,
    role: "OWNER",
    residentId: null,
    propertyIds: "ALL",
  };

  /* ---------- properties, rooms, beds ---------- */
  const koramangala = await createProperty(owner, {
    name: "Green Leaf Koramangala",
    type: "PG",
    address: "14, 5th Cross, 6th Block, Koramangala",
    city: "Bengaluru",
    noticePeriodDays: 30,
    dueDay: 5,
    lateFeePaise: 20000,
  });
  const hsr = await createProperty(owner, {
    name: "Green Leaf HSR Layout",
    type: "HOSTEL",
    address: "221, 27th Main, Sector 2, HSR Layout",
    city: "Bengaluru",
    noticePeriodDays: 15,
    dueDay: 7,
    lateFeePaise: 0,
  });
  const rooms: [string, string, number, number, string, number][] = [
    [koramangala.id, "101", 1, 2, "Twin sharing", 950000],
    [koramangala.id, "102", 1, 2, "Twin sharing", 950000],
    [koramangala.id, "103", 1, 1, "Single AC", 1450000],
    [koramangala.id, "201", 2, 3, "Triple sharing", 750000],
    [koramangala.id, "202", 2, 3, "Triple sharing", 750000],
    [koramangala.id, "203", 2, 1, "Single", 1200000],
    [hsr.id, "G1", 0, 4, "Dormitory", 550000],
    [hsr.id, "F1", 1, 2, "Twin sharing", 800000],
    [hsr.id, "F2", 1, 2, "Twin sharing", 800000],
  ];
  for (const [propertyId, number, floor, bedCount, roomType, rent] of rooms) {
    await createRoomWithBeds(owner, { propertyId, number, floor, roomType, bedCount, monthlyRentPaise: rent });
  }
  const bed = async (propertyId: string, room: string, label: string) =>
    db.bed.findFirstOrThrow({ where: { propertyId, label, room: { number: room } } });

  /* ---------- staff ---------- */
  const staff = async (role: "MANAGER" | "ACCOUNTANT" | "MAINTENANCE", propertyIds: string[]) => {
    const a = account(role);
    const user = await db.user.create({
      data: {
        organizationId: organization.id,
        name: a.name,
        email: a.email,
        role,
        passwordHash,
        propertyAccess: { create: propertyIds.map((propertyId) => ({ propertyId })) },
      },
    });
    return { ...owner, userId: user.id, name: user.name, email: user.email, role, propertyIds } satisfies Ctx;
  };
  const manager = await staff("MANAGER", [koramangala.id, hsr.id]);
  const accountant = await staff("ACCOUNTANT", [koramangala.id, hsr.id]);
  const maintenance = await staff("MAINTENANCE", [koramangala.id]);

  /* ---------- residents and stays ---------- */
  type Seed = [name: string, phone: string, propertyId: string, room: string, bedLabel: string, startedDaysAgo: number, occupation: string];
  const people: Seed[] = [
    ["Ananya Gupta", "9845012345", koramangala.id, "101", "A", 95, "Software engineer"],
    ["Rohan Verma", "9845012346", koramangala.id, "101", "B", 80, "MBA student"],
    ["Sneha Reddy", "9845012347", koramangala.id, "102", "A", 70, "Designer"],
    ["Karthik Nair", "9845012348", koramangala.id, "103", "A", 60, "Data analyst"],
    ["Ishaan Malhotra", "9845012349", koramangala.id, "201", "A", 92, "Student"],
    ["Meera Joshi", "9845012350", koramangala.id, "201", "B", 45, "Nurse"],
    ["Aditya Singh", "9845012351", koramangala.id, "202", "A", 30, "Sales executive"],
    ["Fatima Shaikh", "9845012352", koramangala.id, "202", "B", 12, "Intern"],
    ["Vikram Rao", "9845012353", hsr.id, "G1", "A", 88, "Student"],
    ["Pooja Iyer", "9845012354", hsr.id, "G1", "B", 75, "Student"],
    ["Arnav Das", "9845012355", hsr.id, "F1", "A", 50, "Developer"],
    ["Divya Menon", "9845012356", hsr.id, "F1", "B", 20, "Teacher"],
  ];
  const stays: Record<string, { residentId: string; stayId: string; rent: number; propertyId: string }> = {};
  for (const [name, phone, propertyId, room, label, daysAgo, occupation] of people) {
    const resident = await createResident(owner, {
      propertyId,
      fullName: name,
      phone,
      email: `${name.split(" ")[0].toLowerCase()}@example.com`,
      idType: "Aadhaar",
      idLast4: phone.slice(-4),
      emergencyContactName: `${name.split(" ")[1]} family`,
      emergencyContactPhone: `98${phone.slice(2, 10)}`.slice(0, 10),
      occupation,
    });
    const target = await bed(propertyId, room, label);
    const deposit = target.monthlyRentPaise;
    // Historical stays predate the 60-day backdating guard, so they are written directly (migration of history).
    const stay = await db.stay.create({
      data: {
        organizationId: organization.id,
        propertyId,
        residentId: resident.id,
        bedId: target.id,
        status: "ACTIVE",
        startDate: ago(daysAgo),
        monthlyRentPaise: target.monthlyRentPaise,
        depositPaise: deposit,
      },
    });
    await db.resident.update({ where: { id: resident.id }, data: { status: "ACTIVE" } });
    await recordDeposit(owner, { residentId: resident.id, amountPaise: deposit, method: "UPI", reference: `DEP${phone.slice(-4)}`, idempotencyKey: key() });
    stays[name] = { residentId: resident.id, stayId: stay.id, rent: target.monthlyRentPaise, propertyId };
  }

  // A reservation arriving soon, and a prospect without a bed yet.
  const arriving = await createResident(owner, {
    propertyId: hsr.id,
    fullName: "Nikhil Bansal",
    phone: "9845012360",
    email: "nikhil@example.com",
    occupation: "Student",
  });
  await allocateBed(manager, {
    residentId: arriving.id,
    bedId: (await bed(hsr.id, "F2", "A")).id,
    startDate: addDays(today, 3),
    monthlyRentPaise: 800000,
    depositPaise: 800000,
    mode: "RESERVE",
  });
  await createResident(owner, { propertyId: koramangala.id, fullName: "Tanvi Kulkarni", phone: "9845012361", occupation: "Student" });

  // Bed out of service.
  const broken = await bed(koramangala.id, "203", "A");
  await updateBed(owner, { bedId: broken.id, monthlyRentPaise: broken.monthlyRentPaise, block: "MAINTENANCE", blockReason: "Bathroom renovation" });

  /* ---------- billing: last three months ---------- */
  const current = periodOf(today);
  for (const period of [shiftPeriod(current, -3), shiftPeriod(current, -2), shiftPeriod(current, -1), current]) {
    await generateCycle(accountant, koramangala.id, period);
    await generateCycle(accountant, hsr.id, period);
  }
  await createAdhocInvoice(accountant, {
    residentId: stays["Karthik Nair"].residentId,
    kind: "EXTRA",
    description: "AC electricity, last month (212 units)",
    amountPaise: 148400,
    dueDate: addDays(today, 5),
  });

  // Pay all past-month invoices for most residents; leave realistic exceptions.
  const latePayers = new Set(["Ishaan Malhotra", "Vikram Rao"]);
  const methods = ["UPI", "UPI", "BANK_TRANSFER", "CASH", "CARD"] as const;
  let i = 0;
  for (const [name, info] of Object.entries(stays)) {
    const invoices = await db.invoice.findMany({ where: { residentId: info.residentId }, orderBy: { dueDate: "asc" } });
    for (const invoice of invoices) {
      const isCurrent = invoice.period === current;
      if (latePayers.has(name) && invoice.period === shiftPeriod(current, -1)) continue;
      if (isCurrent && i % 3 !== 0) continue; // only some have paid this month so far
      const method = methods[i++ % methods.length];
      const amount = name === "Rohan Verma" && isCurrent ? Math.round(invoice.totalPaise / 2) : invoice.totalPaise;
      await recordPayment(accountant, {
        residentId: info.residentId,
        amountPaise: amount,
        method,
        reference: method === "CASH" ? undefined : `${method === "UPI" ? "UTR" : "TXN"}${100000 + i * 37}`,
        // Pay a day before the due date, but never before the invoice existed.
        receivedOn: invoice.dueDate < today ? maxDate(addDays(invoice.dueDate, -1), invoice.issueDate) : today,
        idempotencyKey: key(),
      });
    }
  }

  /* ---------- a resident on notice, and a completed checkout ---------- */
  await giveNotice(manager, { stayId: stays["Meera Joshi"].stayId, noticeDate: ago(10) });

  const leaving = stays["Pooja Iyer"];
  await giveNotice(manager, { stayId: leaving.stayId, noticeDate: ago(20) });
  const outstanding = await db.invoice.findMany({ where: { residentId: leaving.residentId, status: { in: ["ISSUED", "PARTIAL"] } } });
  for (const invoice of outstanding) {
    await recordPayment(accountant, { residentId: leaving.residentId, amountPaise: invoice.totalPaise - invoice.paidPaise, method: "UPI", reference: "UTR-FINAL", receivedOn: today, idempotencyKey: key() });
  }
  const settlement = await prepareSettlement(manager, {
    stayId: leaving.stayId,
    items: [{ description: "Lost room key", amountPaise: 50000 }, { description: "Deep cleaning", amountPaise: 100000 }],
    applyDepositToDues: false,
  });
  await approveSettlement(accountant, settlement.id);
  await completeCheckout(manager, { settlementId: settlement.id, exitDate: today, refundMethod: "UPI", refundReference: "UTR-REFUND-7781" });

  /* ---------- portal login for the demo resident ---------- */
  const residentAccount = account("RESIDENT");
  await db.user.create({
    data: {
      organizationId: organization.id,
      name: residentAccount.name,
      email: residentAccount.email,
      role: "RESIDENT",
      passwordHash,
      residentId: stays["Ananya Gupta"].residentId,
    },
  });
  await db.resident.update({ where: { id: stays["Ananya Gupta"].residentId }, data: { email: residentAccount.email } });

  /* ---------- maintenance tickets ---------- */
  const room = async (propertyId: string, number: string) => (await db.room.findFirstOrThrow({ where: { propertyId, number } })).id;
  const leak = await createTicket(manager, { propertyId: koramangala.id, roomId: await room(koramangala.id, "201"), category: "Plumbing", priority: "URGENT", title: "Water leaking from bathroom ceiling", description: "Steady drip near the light fitting since this morning." });
  await updateTicket(manager, { ticketId: leak.id, assigneeId: maintenance.userId, note: "Please check before evening" });
  const wifi = await createTicket(manager, { propertyId: koramangala.id, category: "Internet", priority: "HIGH", title: "Wi-Fi drops on 2nd floor", description: "Several residents report disconnections every evening." });
  await updateTicket(manager, { ticketId: wifi.id, assigneeId: maintenance.userId });
  await updateTicket(maintenance, { ticketId: wifi.id, status: "IN_PROGRESS", note: "Router firmware update scheduled" });
  const fan = await createTicket(manager, { propertyId: koramangala.id, roomId: await room(koramangala.id, "102"), category: "Electrical", priority: "MEDIUM", title: "Ceiling fan making noise", description: "Fan in room 102 rattles at high speed." });
  await updateTicket(manager, { ticketId: fan.id, assigneeId: maintenance.userId });
  await updateTicket(maintenance, { ticketId: fan.id, status: "RESOLVED", note: "Tightened mounting bracket" });
  const residentCtx: Ctx = { ...owner, userId: ownerUser.id, role: "RESIDENT", residentId: stays["Ananya Gupta"].residentId, name: "Ananya Gupta", propertyIds: [] };
  await createTicket(residentCtx, { category: "Furniture", priority: "LOW", title: "Wardrobe door hinge loose", description: "The left door of my wardrobe does not close properly." });
  await createTicket(manager, { propertyId: hsr.id, category: "Cleaning", priority: "MEDIUM", title: "Common area deep clean", description: "Monthly deep clean of the ground floor lounge." });

  /* ---------- expenses ---------- */
  const expenses: [string, string, string, number, number][] = [
    [koramangala.id, "Electricity", "BESCOM", 4250000, 40],
    [koramangala.id, "Groceries & food", "Fresh Mart", 3820000, 35],
    [koramangala.id, "Internet", "ACT Fibernet", 299900, 30],
    [koramangala.id, "Salaries", "Housekeeping staff", 3600000, 10],
    [koramangala.id, "Repairs & maintenance", "Sri Sai Plumbing", 450000, 2],
    [hsr.id, "Electricity", "BESCOM", 1870000, 38],
    [hsr.id, "Groceries & food", "Fresh Mart", 1740000, 33],
    [hsr.id, "Housekeeping", "CleanPro Services", 850000, 8],
    [koramangala.id, "Electricity", "BESCOM", 4010000, 70],
    [hsr.id, "Water", "Tanker supply", 240000, 65],
  ];
  for (const [propertyId, category, vendor, amountPaise, daysAgo] of expenses) {
    await createExpense(accountant, { propertyId, category, vendor, amountPaise, spentOn: ago(daysAgo) });
  }

  /* ---------- announcements ---------- */
  await createAnnouncement(owner, { title: "Rent due by the 5th", body: "Monthly rent is due by the 5th. Pay by UPI or at the office and collect your receipt in the portal.", audience: "RESIDENTS", pinned: true });
  await createAnnouncement(manager, { propertyId: koramangala.id, title: "Water supply interruption on Sunday", body: "BWSSB maintenance: water will be unavailable 10 am – 2 pm. Please store water in advance.", audience: "EVERYONE", pinned: false });
  await createAnnouncement(owner, { title: "Fire drill next week", body: "All staff: brief residents on assembly points before Thursday's drill.", audience: "STAFF", pinned: false });

  console.log(`Done. Sign in with any demo account (password "${DEMO_PASSWORD}"):`);
  for (const a of DEMO_ACCOUNTS) console.log(`  ${a.label.padEnd(12)} ${a.email}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
