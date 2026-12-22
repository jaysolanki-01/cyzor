"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/tasks", label: "Tasks" },
  { href: "/time", label: "Time" },
  { href: "/approvals", label: "Approvals", admin: true },
  { href: "/results", label: "Results", admin: true },
  { href: "/report", label: "Report", admin: true },
  { href: "/admin", label: "Admin", admin: true },
];

export function Nav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  const qs = useSearchParams().toString();
  return (
    <nav aria-label="Main" className="-mx-4 overflow-x-auto px-4">
      <ul className="flex gap-1">
        {ITEMS.filter((i) => !i.admin || isAdmin).map((i) => {
          const active = pathname === i.href || pathname.startsWith(i.href + "/");
          return (
            <li key={i.href}>
              <Link
                href={qs ? `${i.href}?${qs}` : i.href}
                aria-current={active ? "page" : undefined}
                className={cn("inline-block whitespace-nowrap rounded-control px-3 py-2 text-sm", active ? "bg-primary text-on-primary" : "text-muted hover:bg-surface hover:text-ink")}
              >
                {i.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
