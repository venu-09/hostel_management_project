"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/lib/action-state";
import { allocationSchema, dateOnly, noticeSchema, residentSchema, transferSchema } from "@/lib/validation";
import { runAction } from "@/server/actions";
import { importResidents, type ImportReport } from "@/server/services/imports";
import { createResident, inviteResidentToPortal, updateResident } from "@/server/services/residents";
import {
  allocateBed,
  cancelReservation,
  checkInReservation,
  giveNotice,
  transferResident,
  withdrawNotice,
} from "@/server/services/stays";
import { formatDate } from "@/server/domain/dates";

const idField = z.string().trim().min(1);

export async function createResidentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let createdId: string | undefined;
  const result = await runAction(formData, residentSchema, async (input, ctx) => {
    createdId = (await createResident(ctx, input)).id;
  }, { refreshRoute: false });
  if (result.status === "success" && createdId) redirect(`/residents/${createdId}?created=1`);
  return result;
}

export async function updateResidentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const schema = residentSchema.omit({ propertyId: true }).extend({ residentId: idField });
  let residentId: string | undefined;
  const result = await runAction(formData, schema, async ({ residentId: id, ...input }, ctx) => {
    residentId = id;
    await updateResident(ctx, id, input);
  }, { refreshRoute: false });
  if (result.status === "success" && residentId) redirect(`/residents/${residentId}`);
  return result;
}

export async function inviteResidentAction(_prev: ActionState, formData: FormData): Promise<ActionState<{ link: string }>> {
  return runAction(formData, z.object({ residentId: idField }), async ({ residentId }, ctx) => {
    const link = await inviteResidentToPortal(ctx, residentId);
    return { message: "Invitation link created", data: { link } };
  });
}

export async function allocateBedAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, allocationSchema, async (input, ctx) => {
    await allocateBed(ctx, input);
    return { message: input.mode === "CHECK_IN" ? "Resident checked in" : "Bed reserved" };
  });
}

export async function checkInAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, z.object({ stayId: idField, checkInDate: dateOnly("Check-in date") }), async (input, ctx) => {
    await checkInReservation(ctx, input.stayId, input.checkInDate);
    return { message: "Resident checked in" };
  });
}

export async function cancelReservationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const schema = z.object({ stayId: idField, reason: z.string().trim().min(1, "Give a reason").max(300) });
  return runAction(formData, schema, async ({ stayId, reason }, ctx) => {
    await cancelReservation(ctx, stayId, reason);
    return { message: "Reservation cancelled and bed released" };
  });
}

export async function transferAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, transferSchema, async (input, ctx) => {
    await transferResident(ctx, input);
    return { message: `Transfer recorded, effective ${formatDate(input.effectiveDate)}` };
  });
}

export async function giveNoticeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, noticeSchema, async (input, ctx) => {
    const { exitDate } = await giveNotice(ctx, input);
    return { message: `Notice recorded. Earliest exit: ${formatDate(exitDate)}` };
  });
}

export async function withdrawNoticeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, z.object({ stayId: idField }), async ({ stayId }, ctx) => {
    await withdrawNotice(ctx, stayId);
    return { message: "Notice withdrawn" };
  });
}

export async function importResidentsAction(_prev: ActionState, formData: FormData): Promise<ActionState<ImportReport>> {
  const schema = z.object({
    propertyId: idField,
    csv: z.string().min(1, "Paste CSV data or choose a file").max(1_000_000, "File is too large (max 1 MB)"),
    mode: z.enum(["dry-run", "import"]),
  });
  return runAction(formData, schema, async ({ propertyId, csv, mode }, ctx) => {
    const report = await importResidents(ctx, { propertyId, csv, dryRun: mode === "dry-run" });
    return {
      data: report,
      message: report.dryRun ? undefined : `Imported ${report.created} resident(s)`,
    };
  });
}
