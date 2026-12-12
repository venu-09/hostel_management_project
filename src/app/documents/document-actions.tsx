"use client";

import { BanIcon, Undo2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog";
import { TextAreaField } from "@/components/forms";
import { reversePaymentAction, voidInvoiceAction } from "@/app/actions/billing";

export function VoidInvoiceButton({ invoiceId }: { invoiceId: string }) {
  return (
    <FormDialog
      trigger={
        <Button variant="outline">
          <BanIcon /> Void
        </Button>
      }
      title="Void this invoice?"
      description="Only unpaid invoices can be voided. The invoice stays on record, marked void, with your reason."
      action={voidInvoiceAction}
      submitLabel="Void invoice"
      destructive
    >
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <TextAreaField label="Reason" name="reason" required rows={2} />
    </FormDialog>
  );
}

export function ReversePaymentButton({ paymentId }: { paymentId: string }) {
  return (
    <FormDialog
      trigger={
        <Button variant="outline">
          <Undo2Icon /> Reverse
        </Button>
      }
      title="Reverse this payment?"
      description="Use when money bounced or was recorded by mistake. The receipt remains, marked reversed, and the invoices it paid become due again."
      action={reversePaymentAction}
      submitLabel="Reverse payment"
      destructive
    >
      <input type="hidden" name="paymentId" value={paymentId} />
      <TextAreaField label="Reason" name="reason" required rows={2} />
    </FormDialog>
  );
}
