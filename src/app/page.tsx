import Link from "next/link";
import {
  BedDoubleIcon,
  ClipboardCheckIcon,
  FileSpreadsheetIcon,
  LockKeyholeIcon,
  ReceiptIndianRupeeIcon,
  ScaleIcon,
  WrenchIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoLogin } from "@/components/demo-login";

const FEATURES = [
  {
    icon: BedDoubleIcon,
    title: "Bed-level occupancy",
    body: "Vacant, reserved, occupied and maintenance beds at a glance. Double allocation is impossible — the database enforces one live stay per bed.",
  },
  {
    icon: ReceiptIndianRupeeIcon,
    title: "Rent that reconciles",
    body: "Monthly cycles with proration, partial and advance payments applied oldest-first, numbered receipts, and a ledger residents can read.",
  },
  {
    icon: ScaleIcon,
    title: "Fair deposit settlement",
    body: "Notice periods, itemised deductions, maker-checker approval and a refund that can only happen once.",
  },
  {
    icon: WrenchIcon,
    title: "Complaints with owners",
    body: "Residents raise issues, managers assign them, maintenance staff see only their work, and every change is on the timeline.",
  },
  {
    icon: FileSpreadsheetIcon,
    title: "Leave the spreadsheet",
    body: "Import residents and opening balances from CSV with a dry run first. Export reports whenever you like.",
  },
  {
    icon: LockKeyholeIcon,
    title: "Access you can explain",
    body: "Owner, manager, accountant, maintenance and resident roles, scoped per property, with a full audit log.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-svh bg-gradient-to-b from-primary/5 via-background to-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <BedDoubleIcon className="size-4" />
          </div>
          <span className="font-semibold">HostelHub</span>
        </div>
        <nav className="flex items-center gap-2">
          <Button variant="ghost" asChild>
            <Link href="/login">Sign in</Link>
          </Button>
          <Button asChild>
            <Link href="/register">Get started</Link>
          </Button>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <section className="grid items-start gap-10 py-10 lg:grid-cols-[1.1fr_1fr] lg:py-16">
          <div className="min-w-0 space-y-6">
            <p className="inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1 text-xs text-muted-foreground">
              <ClipboardCheckIcon className="size-3.5 text-primary" />
              Built for PGs, hostels and co-living in India
            </p>
            <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              One trustworthy record for every bed, resident and rupee.
            </h1>
            <p className="max-w-xl text-lg text-muted-foreground text-pretty">
              Replace registers, spreadsheets and WhatsApp threads with a single system that handles allocation, rent,
              deposits, complaints and reports — and that residents can check for themselves.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button size="lg" asChild>
                <Link href="/register">Create your organization</Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <a href="#demo">Explore the demo</a>
              </Button>
            </div>
          </div>
          <div id="demo" className="rounded-2xl border bg-card p-5 shadow-sm">
            <h2 className="font-medium">Try it with sample data</h2>
            <p className="mb-4 text-sm text-muted-foreground">
              Sign in as any role of “Green Leaf Residences” — two properties, residents, invoices and tickets.
            </p>
            <DemoLogin />
          </div>
        </section>

        <section aria-labelledby="features" className="py-8">
          <h2 id="features" className="sr-only">
            Features
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="rounded-xl border bg-card p-5">
                <feature.icon className="mb-3 size-5 text-primary" />
                <h3 className="mb-1 font-medium">{feature.title}</h3>
                <p className="text-sm text-muted-foreground">{feature.body}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        HostelHub · Amounts in INR · Dates in IST
      </footer>
    </div>
  );
}
