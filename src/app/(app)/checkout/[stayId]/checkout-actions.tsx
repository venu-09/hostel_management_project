"use client";

import { useState } from "react";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/forms";
import { approveSettlementAction, completeCheckoutAction } from "@/app/actions/billing";
import { formatINR } from "@/server/domain/money";

export function ApproveSettlement({ settlementId, refund }: { settlementId: string; refund: string }) {
  return (
    <ActionForm action={approveSettlementAction}>
      <input type="hidden" name="settlementId" value={settlementId} />
      <p className="text-sm">
        Approving confirms the deductions and a refund of <strong>{refund}</strong>.
      </p>
      <SubmitButton pendingText="Approving…">Approve settlement</SubmitButton>
    </ActionForm>
  );
}

export function CompleteCheckoutForm({
  settlementId,
  refundPaise,
  defaultExit,
  today,
}: {
  settlementId: string;
  refundPaise: number;
  defaultExit: string;
  today: string;
}) {
  const [method, setMethod] = useState("UPI");
  return (
    <ActionForm action={completeCheckoutAction}>
      <input type="hidden" name="settlementId" value={settlementId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Physical exit date" name="exitDate" type="date" defaultValue={defaultExit} max={today} required />
        {refundPaise > 0 ? (
          <SelectField
            label="Refund method"
            name="refundMethod"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            options={[
              { value: "UPI", label: "UPI" },
              { value: "BANK_TRANSFER", label: "Bank transfer" },
              { value: "CASH", label: "Cash" },
            ]}
          />
        ) : (
          <input type="hidden" name="refundMethod" value="CASH" />
        )}
      </div>
      {refundPaise > 0 && method !== "CASH" ? (
        <TextField label="Refund reference (UTR)" name="refundReference" required />
      ) : null}
      <p className="text-sm text-muted-foreground">
        This ends the stay, releases the bed and records {refundPaise > 0 ? `a refund of ${formatINR(refundPaise)}` : "that no refund is due"}. It cannot be undone.
      </p>
      <SubmitButton pendingText="Completing…">Complete checkout</SubmitButton>
    </ActionForm>
  );
}
