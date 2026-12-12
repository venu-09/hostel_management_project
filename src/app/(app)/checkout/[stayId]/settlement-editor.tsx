"use client";

import { useMemo, useState } from "react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ActionForm, SubmitButton } from "@/components/forms";
import { prepareSettlementAction } from "@/app/actions/billing";
import { formatINR, paiseToRupeeInput, parseRupees } from "@/server/domain/money";
import { computeSettlement, SettlementRuleError } from "@/server/domain/settlement";

interface Row {
  key: number;
  description: string;
  amount: string;
}

/**
 * Deduction editor with a live preview. The preview uses the same pure
 * `computeSettlement` as the server, which recomputes it authoritatively.
 */
export function SettlementEditor({
  stayId,
  depositHeldPaise,
  outstandingPaise,
  initialItems,
  initialApplyToDues,
  hasExisting,
}: {
  stayId: string;
  depositHeldPaise: number;
  outstandingPaise: number;
  initialItems: { description: string; amountPaise: number }[];
  initialApplyToDues: boolean;
  hasExisting: boolean;
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    initialItems.map((item, index) => ({ key: index, description: item.description, amount: paiseToRupeeInput(item.amountPaise) })),
  );
  const [applyToDues, setApplyToDues] = useState(initialApplyToDues || outstandingPaise > 0);
  const [nextKey, setNextKey] = useState(initialItems.length);

  const parsed = rows.map((row) => ({ description: row.description.trim(), amountPaise: parseRupees(row.amount) }));
  const rowsValid = parsed.every((item) => item.description && item.amountPaise !== null && item.amountPaise > 0);
  const preview = useMemo(() => {
    if (!rowsValid) return { error: "Complete every deduction with a description and a positive amount." };
    try {
      return computeSettlement({
        depositHeldPaise,
        deductions: parsed as { description: string; amountPaise: number }[],
        outstandingDuesPaise: outstandingPaise,
        applyDepositToDues: applyToDues,
      });
    } catch (error) {
      if (error instanceof SettlementRuleError) return { error: error.message };
      throw error;
    }
  }, [rowsValid, parsed, depositHeldPaise, outstandingPaise, applyToDues]);

  return (
    <ActionForm action={prepareSettlementAction}>
      <input type="hidden" name="stayId" value={stayId} />
      <input type="hidden" name="items" value={JSON.stringify(rowsValid ? parsed : [])} />
      <input type="hidden" name="applyDepositToDues" value={applyToDues ? "true" : "false"} />

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Deductions from the deposit</legend>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No deductions — the full deposit is refundable.</p>
        ) : null}
        {rows.map((row, index) => (
          <div key={row.key} className="flex items-start gap-2">
            <Input
              aria-label={`Deduction ${index + 1} description`}
              placeholder="e.g. Broken wardrobe hinge"
              value={row.description}
              maxLength={120}
              onChange={(e) => setRows((all) => all.map((r) => (r.key === row.key ? { ...r, description: e.target.value } : r)))}
            />
            <div className="relative w-36 shrink-0">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">₹</span>
              <Input
                aria-label={`Deduction ${index + 1} amount`}
                inputMode="decimal"
                className="pl-6 text-right tabular-nums"
                value={row.amount}
                onChange={(e) => setRows((all) => all.map((r) => (r.key === row.key ? { ...r, amount: e.target.value } : r)))}
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove deduction ${index + 1}`}
              onClick={() => setRows((all) => all.filter((r) => r.key !== row.key))}
            >
              <Trash2Icon />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={rows.length >= 20}
          onClick={() => {
            setRows((all) => [...all, { key: nextKey, description: "", amount: "" }]);
            setNextKey((k) => k + 1);
          }}
        >
          <PlusIcon /> Add deduction
        </Button>
      </fieldset>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 accent-primary"
          checked={applyToDues}
          disabled={outstandingPaise <= 0}
          onChange={(e) => setApplyToDues(e.target.checked)}
        />
        <span>
          Use the remaining deposit to clear outstanding dues
          <span className="block text-xs text-muted-foreground">
            {outstandingPaise > 0 ? `${formatINR(outstandingPaise)} is outstanding.` : "Nothing is outstanding."}
          </span>
        </span>
      </label>

      <div className="rounded-lg border bg-muted/40 p-4" aria-live="polite">
        {"error" in preview ? (
          <p className="text-sm text-destructive">{preview.error}</p>
        ) : (
          <dl className="space-y-1.5 text-sm tabular-nums">
            <div className="flex justify-between">
              <dt>Deposit held</dt>
              <dd>{formatINR(depositHeldPaise)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Deductions</dt>
              <dd>− {formatINR(preview.deductionsPaise)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Applied to dues</dt>
              <dd>− {formatINR(preview.appliedToDuesPaise)}</dd>
            </div>
            <div className="flex justify-between border-t pt-1.5 text-base font-semibold">
              <dt>Refund to resident</dt>
              <dd>{formatINR(preview.refundPaise)}</dd>
            </div>
            {outstandingPaise - preview.appliedToDuesPaise > 0 ? (
              <p className="pt-1 text-xs text-amber-700 dark:text-amber-400">
                {formatINR(outstandingPaise - preview.appliedToDuesPaise)} will remain due from the resident after checkout.
              </p>
            ) : null}
          </dl>
        )}
      </div>

      <div className="flex justify-end">
        <SubmitButton disabled={"error" in preview} pendingText="Saving…">
          {hasExisting ? "Update settlement" : "Prepare settlement"}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
