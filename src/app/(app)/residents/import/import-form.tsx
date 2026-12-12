"use client";

import { useState } from "react";
import Link from "next/link";
import { DownloadIcon, FileCheck2Icon, UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ActionForm, SelectField, SubmitButton } from "@/components/forms";
import { Pill } from "@/components/status";
import { importResidentsAction } from "@/app/actions/residents";
import type { ActionState } from "@/lib/action-state";
import { formatINR } from "@/server/domain/money";
import type { ImportReport } from "@/server/services/imports";

export function ImportForm({
  properties,
  columns,
  template,
}: {
  properties: { id: string; name: string }[];
  columns: string[];
  template: string;
}) {
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [checkedCsv, setCheckedCsv] = useState<string | null>(null);

  return (
    <ActionForm action={importResidentsAction} successToast>
      {(state: ActionState) => {
        const report = state.status === "success" ? (state.data as ImportReport | undefined) : undefined;
        const checked = report?.dryRun && checkedCsv === csv;
        const imported = report && !report.dryRun;
        return (
          <div className="min-w-0 space-y-6">
            <div className="rounded-xl border bg-card p-5">
              <ol className="mb-4 list-inside list-decimal space-y-1 text-sm text-muted-foreground">
                <li>
                  Download the template and fill one row per resident. Columns: <code className="text-xs">{columns.join(", ")}</code>.
                </li>
                <li>Opening balance is what the resident owes today (rupees). It becomes an opening-balance invoice.</li>
                <li>Check the file, review the result, then import.</li>
              </ol>
              <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
                <SelectField
                  label="Import into property"
                  name="propertyId"
                  options={properties.map((p) => ({ value: p.id, label: p.name }))}
                  defaultValue={properties.length === 1 ? properties[0].id : ""}
                  placeholder={properties.length === 1 ? undefined : "Choose a property"}
                  required
                />
                <Button type="button" variant="outline" asChild>
                  <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(template)}`} download="residents-template.csv">
                    <DownloadIcon /> Template
                  </a>
                </Button>
              </div>
              <label className="mt-4 flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed p-6 text-center text-sm hover:bg-muted/50 focus-within:outline-2 focus-within:outline-ring">
                <UploadIcon className="size-5 text-muted-foreground" />
                <span>{fileName ? <strong>{fileName}</strong> : "Choose a .csv file"}</span>
                <span className="text-xs text-muted-foreground">Up to 500 rows · 1 MB. Excel: File → Save as → CSV UTF-8.</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setFileName(file.name);
                    setCsv(await file.text());
                  }}
                />
              </label>
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-muted-foreground">…or paste CSV text</summary>
                <textarea
                  aria-label="CSV text"
                  className="mt-2 h-32 w-full rounded-lg border bg-transparent p-2 font-mono text-xs"
                  value={csv}
                  onChange={(e) => {
                    setCsv(e.target.value);
                    setFileName(null);
                  }}
                />
              </details>
              <input type="hidden" name="csv" value={csv} />
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <SubmitButton name="mode" value="dry-run" variant={checked ? "outline" : "default"} pendingText="Checking…" onClick={() => setCheckedCsv(csv)}>
                  <FileCheck2Icon /> Check file
                </SubmitButton>
                {checked && report.valid > 0 ? (
                  <SubmitButton name="mode" value="import" pendingText="Importing…">
                    Import {report.valid} resident{report.valid === 1 ? "" : "s"}
                  </SubmitButton>
                ) : null}
              </div>
            </div>

            {report ? (
              <div className="rounded-xl border bg-card p-5" aria-live="polite">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <h2 className="font-medium">{imported ? "Import complete" : "Check result"}</h2>
                  <Pill tone="success">{imported ? `${report.created} created` : `${report.valid} ready`}</Pill>
                  {report.duplicates ? <Pill tone="warning">{report.duplicates} already exist</Pill> : null}
                  {report.errors ? <Pill tone="danger">{report.errors} with errors</Pill> : null}
                  {report.openingBalanceTotalPaise ? <Pill>Opening balances {formatINR(report.openingBalanceTotalPaise)}</Pill> : null}
                </div>
                {imported ? (
                  <p className="mb-3 text-sm">
                    <Link href="/residents" className="text-primary underline-offset-4 hover:underline">
                      Go to residents
                    </Link>{" "}
                    to allocate beds.
                  </p>
                ) : report.errors ? (
                  <p className="mb-3 text-sm text-muted-foreground">Rows with errors are skipped. Fix them in the file and check again, or import the valid rows now.</p>
                ) : null}
                <div className="max-h-96 overflow-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-16">Line</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Result</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.rows.map((row) => (
                        <TableRow key={row.line}>
                          <TableCell className="tabular-nums">{row.line}</TableCell>
                          <TableCell>{row.name || <span className="text-muted-foreground">—</span>}</TableCell>
                          <TableCell className="text-sm">
                            {row.status === "ok" ? (
                              <span className="text-success">
                                {imported ? "Created" : "Ready"}
                                {row.openingBalancePaise ? ` · owes ${formatINR(row.openingBalancePaise)}` : ""}
                              </span>
                            ) : row.status === "duplicate" ? (
                              <span className="text-amber-700 dark:text-amber-400">{row.reason}</span>
                            ) : (
                              <span className="text-destructive">{row.errors.join("; ")}</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : null}
          </div>
        );
      }}
    </ActionForm>
  );
}
