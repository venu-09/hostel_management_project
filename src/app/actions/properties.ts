"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/lib/action-state";
import { bedSchema, bedUpdateSchema, propertySchema, roomSchema } from "@/lib/validation";
import { runAction } from "@/server/actions";
import {
  addBed,
  archiveProperty,
  createProperty,
  createRoomWithBeds,
  updateBed,
  updateProperty,
} from "@/server/services/properties";

export async function createPropertyAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let createdId: string | undefined;
  const result = await runAction(formData, propertySchema, async (input, ctx) => {
    createdId = (await createProperty(ctx, input)).id;
  }, { refreshRoute: false });
  if (result.status === "success" && createdId) redirect(`/properties/${createdId}?created=1`);
  return result;
}

export async function updatePropertyAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, propertySchema.extend({ propertyId: z.string().min(1) }), async ({ propertyId, ...input }, ctx) => {
    await updateProperty(ctx, propertyId, input);
    return { message: "Property settings saved" };
  });
}

export async function archivePropertyAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await runAction(formData, z.object({ propertyId: z.string().min(1) }), async ({ propertyId }, ctx) => {
    await archiveProperty(ctx, propertyId);
  }, { refreshRoute: false });
  if (result.status === "success") redirect("/properties");
  return result;
}

export async function createRoomAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, roomSchema, async (input, ctx) => {
    await createRoomWithBeds(ctx, input);
    return { message: `Room ${input.number} added with ${input.bedCount} bed(s)` };
  });
}

export async function addBedAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, bedSchema, async (input, ctx) => {
    await addBed(ctx, input);
    return { message: `Bed ${input.label.toUpperCase()} added` };
  });
}

export async function updateBedAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, bedUpdateSchema, async (input, ctx) => {
    await updateBed(ctx, input);
    return { message: "Bed updated" };
  });
}
