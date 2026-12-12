import Link from "next/link";
import { BedDoubleIcon } from "lucide-react";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-gradient-to-b from-primary/5 to-background px-4 py-10">
      <Link href="/" className="mb-6 flex items-center gap-2.5">
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <BedDoubleIcon className="size-5" />
        </span>
        <span className="text-lg font-semibold">HostelHub</span>
      </Link>
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}
