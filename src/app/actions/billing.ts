"use server";

import { z } from "zod";
import type { ActionState } from "@/lib/action-state";
import {
  adhocInvoiceSchema,
  adjustmentSchema,
  completeCheckoutSchema,
  cycleSchema,
  depositSchema,
  paymentSchema,
  reversePaymentSchema,
  settlementSchema,
  voidInvoiceSchema,
} from "@/lib/validation";
import { runAction } from "@/server/actions";
import { formatPeriod, todayDateOnly } from "@/server/domain/dates";
import { formatINR } from "@/server/domain/money";
import { createAdhocInvoice, generateCycle, voidInvoice } from "@/server/services/billing";
import { recordAdjustment, recordDeposit, recordPayment, reversePayment } from "@/server/services/payments";
import { approveSettlement, completeCheckout, prepareSettlement } from "@/server/services/settlements";

export async function generateCycleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, cycleSchema, async ({ propertyId, period }, ctx) => {
    const result = await generateCycle(ctx, propertyId, period);
    return {
      message:
        result.created > 0
          ? `${formatPeriod(period)}: ${result.created} invoice(s) for ${formatINR(result.totalPaise)}${result.skipped ? `, ${result.skipped} already billed` : ""}`
          : `${formatPeriod(period)}: nothing new to bill${result.skipped ? ` (${result.skipped} already billed)` : ""}`,
    };
  });
}

export async function createInvoiceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, adhocInvoiceSchema, async (input, ctx) => {
    const invoice = await createAdhocInvoice(ctx, input);
    return { message: `Invoice ${invoice.number} issued` };
  });
}

export async function voidInvoiceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, voidInvoiceSchema, async (input, ctx) => {
    await voidInvoice(ctx, input);
    return { message: "Invoice voided" };
  });
}

export async function recordPaymentAction(_prev: ActionState, formData: FormData): Promise<ActionState<{ paymentId: string }>> {
  return runAction(formData, paymentSchema, async (input, ctx) => {
    const { payment, duplicate } = await recordPayment(ctx, input);
    return {
      message: duplicate
        ? `Already recorded as ${payment.receiptNumber} — not saved twice`
        : `Payment recorded · receipt ${payment.receiptNumber}`,
      data: { paymentId: payment.id },
    };
  });
}

export async function recordAdjustmentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, adjustmentSchema, async (input, ctx) => {
    await recordAdjustment(ctx, { ...input, receivedOn: todayDateOnly() });
    return { message: "Adjustment credit applied" };
  });
}

export async function reversePaymentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, reversePaymentSchema, async (input, ctx) => {
    await reversePayment(ctx, input);
    return { message: "Payment reversed" };
  });
}

export async function recordDepositAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, depositSchema, async (input, ctx) => {
    const entry = await recordDeposit(ctx, input);
    return { message: entry ? "Deposit recorded" : "Already recorded — not saved twice" };
  });
}

export async function prepareSettlementAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, settlementSchema, async (input, ctx) => {
    const settlement = await prepareSettlement(ctx, input);
    return { message: `Settlement prepared · refund ${formatINR(settlement.refundPaise)}. It now needs approval.` };
  });
}

export async function approveSettlementAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, z.object({ settlementId: z.string().min(1) }), async ({ settlementId }, ctx) => {
    await approveSettlement(ctx, settlementId);
    return { message: "Settlement approved" };
  });
}

export async function completeCheckoutAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, completeCheckoutSchema, async (input, ctx) => {
    await completeCheckout(ctx, input);
    return { message: "Checkout completed and bed released" };
  });
}
