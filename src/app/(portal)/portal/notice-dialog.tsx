"use client";

import { CalendarX2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog";
import { TextField } from "@/components/forms";
import { giveNoticeAction } from "@/app/actions/residents";

export function ResidentNoticeDialog({ stayId, today, noticePeriodDays, earliestExit }: { stayId: string; today: string; noticePeriodDays: number; earliestExit: string }) {
  return (
    <FormDialog
      trigger={
        <Button variant="outline">
          <CalendarX2Icon /> Give notice to vacate
        </Button>
      }
      title="Give notice to vacate"
      description={`Your notice is timestamped today. The notice period is ${noticePeriodDays} days, so the earliest you can leave is ${earliestExit}. Your deposit is settled after a room inspection.`}
      action={giveNoticeAction}
      submitLabel="Submit notice"
    >
      <input type="hidden" name="stayId" value={stayId} />
      <input type="hidden" name="noticeDate" value={today} />
      <TextField label="Preferred exit date (optional)" name="requestedExitDate" type="date" min={today} hint="If earlier than the notice period allows, the notice period applies." />
    </FormDialog>
  );
}
