"use client";

import Link from "next/link";
import { ArrowLeftIcon, PrinterIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export function DocumentToolbar({ backHref, backLabel, children }: { backHref: string; backLabel: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto mb-4 flex max-w-3xl flex-wrap items-center justify-between gap-2 px-4 print:hidden">
      <Button variant="ghost" asChild>
        <Link href={backHref}>
          <ArrowLeftIcon /> {backLabel}
        </Link>
      </Button>
      <div className="flex flex-wrap gap-2">
        {children}
        <Button variant="outline" onClick={() => window.print()}>
          <PrinterIcon /> Print / save PDF
        </Button>
      </div>
    </div>
  );
}

export function Sheet({ children }: { children: React.ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl rounded-xl border bg-card p-6 shadow-sm sm:p-10 print:max-w-none print:rounded-none print:border-none print:p-0 print:shadow-none">
      {children}
    </article>
  );
}
