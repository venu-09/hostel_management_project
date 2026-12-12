"use client";

import { useState } from "react";
import {
  ArrowRightLeftIcon,
  BedDoubleIcon,
  CheckIcon,
  CopyIcon,
  IndianRupeeIcon,
  LandmarkIcon,
  LogInIcon,
  MailIcon,
  MinusCircleIcon,
  PlusCircleIcon,
  CalendarX2Icon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormDialog } from "@/components/form-dialog";
import { Field, IdempotencyKey, MoneyField, NativeSelect, SelectField, TextAreaField, TextField } from "@/components/forms";
import {
  allocateBedAction,
  cancelReservationAction,
  checkInAction,
  giveNoticeAction,
  inviteResidentAction,
  transferAction,
  withdrawNoticeAction,
} from "@/app/actions/residents";
import {
  createInvoiceAction,
  recordAdjustmentAction,
  recordDepositAction,
  recordPaymentAction,
} from "@/app/actions/billing";
import { formatINR, paiseToRupeeInput } from "@/server/domain/money";

export interface BedOption {
  id: string;
  label: string;
  monthlyRentPaise: number;
}

const PAYMENT_METHODS = [
  { value: "UPI", label: "UPI" },
  { value: "CASH", label: "Cash" },
  { value: "BANK_TRANSFER", label: "Bank transfer (NEFT/IMPS)" },
  { value: "CARD", label: "Card" },
];

function BedPicker({ beds, onRent }: { beds: BedOption[]; onRent: (paise: number) => void }) {
  return (
    <Field label="Bed" name="bedId" required hint={beds.length === 0 ? "No vacant beds — free one up or add beds first." : `${beds.length} vacant bed(s) you can allocate.`}>
      {(field) => (
        <NativeSelect
          {...field}
          defaultValue=""
          required
          onChange={(event) => {
            const bed = beds.find((b) => b.id === event.target.value);
            if (bed) onRent(bed.monthlyRentPaise);
          }}
        >
          <option value="" disabled>
            Choose a vacant bed
          </option>
          {beds.map((bed) => (
            <option key={bed.id} value={bed.id}>
              {bed.label} — {formatINR(bed.monthlyRentPaise)}/mo
            </option>
          ))}
        </NativeSelect>
      )}
    </Field>
  );
}

export function AllocateDialog({ residentId, beds, today }: { residentId: string; beds: BedOption[]; today: string }) {
  const [rent, setRent] = useState("");
  const [deposit, setDeposit] = useState("");
  const [mode, setMode] = useState<"CHECK_IN" | "RESERVE">("CHECK_IN");
  return (
    <FormDialog
      trigger={
        <Button>
          <BedDoubleIcon /> Allocate bed
        </Button>
      }
      title="Allocate a bed"
      description="Check in now if the resident has arrived, or reserve the bed for a future date."
      action={allocateBedAction}
      submitLabel={mode === "CHECK_IN" ? "Check in" : "Reserve bed"}
    >
      <input type="hidden" name="residentId" value={residentId} />
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Allocation type">
        {(
          [
            ["CHECK_IN", "Check in now", "Resident is here today"],
            ["RESERVE", "Reserve", "Hold the bed for arrival"],
          ] as const
        ).map(([value, label, hint]) => (
          <label
            key={value}
            className="flex cursor-pointer flex-col rounded-lg border p-3 text-sm has-checked:border-primary has-checked:bg-primary/5"
          >
            <span className="flex items-center gap-2 font-medium">
              <input type="radio" name="mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="accent-primary" />
              {label}
            </span>
            <span className="text-xs text-muted-foreground">{hint}</span>
          </label>
        ))}
      </div>
      <BedPicker
        beds={beds}
        onRent={(paise) => {
          setRent(paiseToRupeeInput(paise));
          setDeposit((current) => current || paiseToRupeeInput(paise));
        }}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          label={mode === "CHECK_IN" ? "Check-in date" : "Arrival date"}
          name="startDate"
          type="date"
          defaultValue={today}
          max={mode === "CHECK_IN" ? today : undefined}
          min={mode === "RESERVE" ? today : undefined}
          required
        />
        <MoneyField label="Monthly rent" name="monthlyRentPaise" value={rent} onChange={(e) => setRent(e.target.value)} required />
        <MoneyField label="Deposit agreed" name="depositPaise" value={deposit} onChange={(e) => setDeposit(e.target.value)} hint="Collect it separately." />
      </div>
    </FormDialog>
  );
}

export function CheckInDialog({ stayId, today }: { stayId: string; today: string }) {
  return (
    <FormDialog
      trigger={
        <Button>
          <LogInIcon /> Check in
        </Button>
      }
      title="Check in"
      description="Confirms the resident has physically arrived. Billing starts from this date."
      action={checkInAction}
      submitLabel="Confirm check-in"
    >
      <input type="hidden" name="stayId" value={stayId} />
      <TextField label="Arrival date" name="checkInDate" type="date" defaultValue={today} max={today} required />
    </FormDialog>
  );
}

export function CancelReservationDialog({ stayId }: { stayId: string }) {
  return (
    <FormDialog
      trigger={
        <Button variant="outline">
          <XIcon /> Cancel reservation
        </Button>
      }
      title="Cancel this reservation?"
      description="The bed becomes available again. The reservation stays in the history."
      action={cancelReservationAction}
      submitLabel="Cancel reservation"
      destructive
    >
      <input type="hidden" name="stayId" value={stayId} />
      <TextField label="Reason" name="reason" required placeholder="e.g. Resident changed plans" />
    </FormDialog>
  );
}

export function TransferDialog({ stayId, beds, today, currentRentPaise }: { stayId: string; beds: BedOption[]; today: string; currentRentPaise: number }) {
  const [rent, setRent] = useState(paiseToRupeeInput(currentRentPaise));
  return (
    <FormDialog
      trigger={
        <Button variant="outline">
          <ArrowRightLeftIcon /> Transfer
        </Button>
      }
      title="Transfer to another bed"
      description="The current stay ends the day before the effective date. If this month is already billed, only the rent difference is charged or credited."
      action={transferAction}
      submitLabel="Transfer resident"
    >
      <input type="hidden" name="stayId" value={stayId} />
      <BedPicker beds={beds} onRent={(paise) => setRent(paiseToRupeeInput(paise))} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Effective date" name="effectiveDate" type="date" defaultValue={today} required />
        <MoneyField label="New monthly rent" name="monthlyRentPaise" value={rent} onChange={(e) => setRent(e.target.value)} required />
      </div>
      <TextField label="Reason" name="reason" required placeholder="e.g. Requested a single room" />
    </FormDialog>
  );
}

export function NoticeDialog({ stayId, today, noticePeriodDays }: { stayId: string; today: string; noticePeriodDays: number }) {
  return (
    <FormDialog
      trigger={
        <Button variant="outline">
          <CalendarX2Icon /> Record notice
        </Button>
      }
      title="Record notice to vacate"
      description={`This property requires ${noticePeriodDays} days' notice. The exit date will be the later of the notice date + ${noticePeriodDays} days and the requested date.`}
      action={giveNoticeAction}
      submitLabel="Record notice"
    >
      <input type="hidden" name="stayId" value={stayId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Notice received on" name="noticeDate" type="date" defaultValue={today} max={today} required />
        <TextField label="Requested exit date" name="requestedExitDate" type="date" min={today} hint="Optional" />
      </div>
    </FormDialog>
  );
}

export function WithdrawNoticeDialog({ stayId }: { stayId: string }) {
  return (
    <FormDialog
      trigger={<Button variant="ghost">Withdraw notice</Button>}
      title="Withdraw the notice?"
      description="The resident continues to stay. Any draft settlement is discarded; the withdrawal is recorded in the audit log."
      action={withdrawNoticeAction}
      submitLabel="Withdraw notice"
    >
      <input type="hidden" name="stayId" value={stayId} />
    </FormDialog>
  );
}

export function PaymentDialog({ residentId, outstandingPaise, today }: { residentId: string; outstandingPaise: number; today: string }) {
  return (
    <FormDialog
      trigger={
        <Button>
          <IndianRupeeIcon /> Record payment
        </Button>
      }
      title="Record a payment"
      description={
        outstandingPaise > 0
          ? `Outstanding: ${formatINR(outstandingPaise)}. Money is applied to the oldest invoice first; any excess is kept as advance credit.`
          : "Nothing is outstanding — this will be kept as advance credit for future invoices."
      }
      action={recordPaymentAction}
      submitLabel="Save payment"
      pendingLabel="Saving…"
    >
      <IdempotencyKey />
      <input type="hidden" name="residentId" value={residentId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField label="Amount" name="amountPaise" defaultValue={outstandingPaise > 0 ? paiseToRupeeInput(outstandingPaise) : ""} required autoFocus />
        <SelectField label="Method" name="method" options={PAYMENT_METHODS} defaultValue="UPI" required />
        <TextField label="Reference (UTR / txn ID)" name="reference" hint="Required except for cash." />
        <TextField label="Received on" name="receivedOn" type="date" defaultValue={today} max={today} required />
      </div>
      <TextField label="Note" name="note" placeholder="Optional" />
    </FormDialog>
  );
}

export function ChargeDialog({ residentId, today }: { residentId: string; today: string }) {
  return (
    <FormDialog
      trigger={
        <Button variant="outline">
          <PlusCircleIcon /> Add charge
        </Button>
      }
      title="Add a one-off charge"
      description="Issues a separate invoice, e.g. electricity, laundry or a late fee."
      action={createInvoiceAction}
      submitLabel="Issue invoice"
    >
      <input type="hidden" name="residentId" value={residentId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Type"
          name="kind"
          defaultValue="EXTRA"
          options={[
            { value: "EXTRA", label: "Extra charge" },
            { value: "LATE_FEE", label: "Late fee" },
          ]}
        />
        <MoneyField label="Amount" name="amountPaise" required />
      </div>
      <TextField label="Description" name="description" required placeholder="e.g. Electricity, Nov (124 units)" />
      <TextField label="Due date" name="dueDate" type="date" defaultValue={today} required />
    </FormDialog>
  );
}

export function AdjustmentDialog({ residentId }: { residentId: string }) {
  return (
    <FormDialog
      trigger={
        <Button variant="outline">
          <MinusCircleIcon /> Adjustment credit
        </Button>
      }
      title="Credit the resident"
      description="Use for waivers, discounts or correcting a billing mistake. Issued invoices are never edited — corrections are added as credits, visible on the ledger."
      action={recordAdjustmentAction}
      submitLabel="Apply credit"
    >
      <IdempotencyKey />
      <input type="hidden" name="residentId" value={residentId} />
      <MoneyField label="Amount" name="amountPaise" required />
      <TextAreaField label="Reason" name="reason" required rows={2} placeholder="e.g. Waived late fee — payment delayed by bank outage" />
    </FormDialog>
  );
}

export function DepositDialog({ residentId, suggestedPaise }: { residentId: string; suggestedPaise: number }) {
  return (
    <FormDialog
      trigger={
        <Button variant="outline" size="sm">
          <LandmarkIcon /> Collect deposit
        </Button>
      }
      title="Record security deposit"
      description="Deposits are held on the resident's behalf and refunded at checkout. They are never counted as income."
      action={recordDepositAction}
      submitLabel="Record deposit"
    >
      <IdempotencyKey />
      <input type="hidden" name="residentId" value={residentId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField label="Amount" name="amountPaise" defaultValue={suggestedPaise ? paiseToRupeeInput(suggestedPaise) : ""} required />
        <SelectField label="Method" name="method" options={PAYMENT_METHODS} defaultValue="UPI" />
      </div>
      <TextField label="Reference" name="reference" />
    </FormDialog>
  );
}

function CopyLink({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? path : `${window.location.origin}${path}`;
  return (
    <div className="space-y-2">
      <p className="text-sm">Share this one-time link with the resident (valid for 7 days):</p>
      <div className="flex gap-2">
        <Input readOnly value={url} aria-label="Invitation link" onFocus={(e) => e.currentTarget.select()} />
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            toast.success("Link copied");
          }}
        >
          {copied ? <CheckIcon /> : <CopyIcon />} {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

export function InviteDialog({ residentId, hasEmail, activated }: { residentId: string; hasEmail: boolean; activated: boolean }) {
  const [link, setLink] = useState<string | null>(null);
  return (
    <FormDialog
      trigger={
        <Button variant="outline" size="sm" disabled={!hasEmail} title={hasEmail ? undefined : "Add an email address first"}>
          <MailIcon /> {activated ? "Reset portal access" : "Invite to portal"}
        </Button>
      }
      title="Resident portal invitation"
      description="Residents can see their room, dues, receipts and complaints, and give notice. Generating a new link invalidates the previous one."
      action={inviteResidentAction}
      submitLabel={link ? "Generate another link" : "Generate link"}
      closeOnSuccess={false}
      onSuccess={(state) => setLink((state.data as { link: string } | undefined)?.link ?? null)}
    >
      <input type="hidden" name="residentId" value={residentId} />
      {link ? <CopyLink path={link} /> : null}
    </FormDialog>
  );
}

export { CopyLink };
