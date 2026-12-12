import { Suspense } from "react";

/** Printable documents: no app chrome, A4-friendly width. */
export default function DocumentsLayout({ children }: LayoutProps<"/documents">) {
  return (
    <div className="min-h-svh bg-muted/40 py-6 print:bg-white print:py-0">
      <Suspense fallback={<div className="mx-auto h-[80svh] max-w-3xl animate-pulse rounded-xl bg-card" />}>{children}</Suspense>
    </div>
  );
}
