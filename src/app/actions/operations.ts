"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/lib/action-state";
import {
  announcementSchema,
  expenseSchema,
  staffInviteSchema,
  staffUpdateSchema,
  ticketSchema,
  ticketUpdateSchema,
} from "@/lib/validation";
import { runAction } from "@/server/actions";
import { createAnnouncement, createExpense, deleteAnnouncement } from "@/server/services/operations";
import { inviteStaff, reissueStaffInvite, setStaffActive, updateStaff } from "@/server/services/staff";
import { createTicket, updateTicket } from "@/server/services/tickets";

const idField = z.string().trim().min(1);

export async function createExpenseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, expenseSchema, async (input, ctx) => {
    await createExpense(ctx, input);
    return { message: "Expense recorded" };
  });
}

export async function createTicketAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let ticketPath: string | undefined;
  const result = await runAction(formData, ticketSchema, async (input, ctx) => {
    const ticket = await createTicket(ctx, input);
    ticketPath = ctx.role === "RESIDENT" ? "/portal/complaints" : `/tickets/${ticket.id}`;
    return { message: `Ticket ${ticket.number} created` };
  }, { refreshRoute: false });
  if (result.status === "success" && ticketPath) redirect(ticketPath);
  return result;
}

export async function updateTicketAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, ticketUpdateSchema, async (input, ctx) => {
    await updateTicket(ctx, input);
    return { message: "Ticket updated" };
  });
}

export async function createAnnouncementAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, announcementSchema, async (input, ctx) => {
    await createAnnouncement(ctx, input);
    return { message: "Announcement published" };
  });
}

export async function deleteAnnouncementAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, z.object({ announcementId: idField }), async ({ announcementId }, ctx) => {
    await deleteAnnouncement(ctx, announcementId);
    return { message: "Announcement removed" };
  });
}

export async function inviteStaffAction(_prev: ActionState, formData: FormData): Promise<ActionState<{ link: string }>> {
  return runAction(formData, staffInviteSchema, async (input, ctx) => {
    const link = await inviteStaff(ctx, input);
    return { message: `${input.name} invited`, data: { link } };
  });
}

export async function updateStaffAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, staffUpdateSchema, async (input, ctx) => {
    await updateStaff(ctx, input);
    return { message: "Access updated. Their existing sessions were signed out." };
  });
}

export async function setStaffActiveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const schema = z.object({ userId: idField, active: z.enum(["true", "false"]).transform((v) => v === "true") });
  return runAction(formData, schema, async ({ userId, active }, ctx) => {
    await setStaffActive(ctx, userId, active);
    return { message: active ? "Account reactivated" : "Account deactivated and signed out everywhere" };
  });
}

export async function reissueInviteAction(_prev: ActionState, formData: FormData): Promise<ActionState<{ link: string }>> {
  return runAction(formData, z.object({ userId: idField }), async ({ userId }, ctx) => {
    const link = await reissueStaffInvite(ctx, userId);
    return { message: "New invitation link created", data: { link } };
  });
}
