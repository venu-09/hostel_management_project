"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { NativeSelect } from "@/components/forms";

/** Narrows a page to one property via the `property` search param. */
export function PropertyFilter({ properties }: { properties: { id: string; name: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  if (properties.length < 2) return null;
  return (
    <NativeSelect
      aria-label="Filter by property"
      className="w-56"
      disabled={pending}
      value={searchParams.get("property") ?? ""}
      onChange={(event) => {
        const next = new URLSearchParams(searchParams);
        if (event.target.value) next.set("property", event.target.value);
        else next.delete("property");
        startTransition(() => router.replace(`${pathname}?${next.toString()}`));
      }}
    >
      <option value="">All properties</option>
      {properties.map((property) => (
        <option key={property.id} value={property.id}>
          {property.name}
        </option>
      ))}
    </NativeSelect>
  );
}

/** Generic search-param driven filter bar (search box + selects), submitted as a GET form. */
export function FilterBar({ children }: { children: React.ReactNode }) {
  return (
    <form method="get" className="mb-4 flex flex-wrap items-end gap-2" role="search">
      {children}
    </form>
  );
}
