"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { BookOpen, GitFork } from "lucide-react";
import { cn } from "@/lib/utils";

export const OVERVIEW_TABS = [
  { href: "/", label: "The template", icon: BookOpen },
  { href: "/designs", label: "The two designs", icon: GitFork },
];

// Sub-pages of Overview: a pill bar with the current page filled solid.
export function OverviewTabs() {
  const pathname = usePathname().replace(/\/$/, "") || "/";
  return (
    <nav aria-label="Overview pages" className="mb-8 inline-flex rounded-full border border-line bg-surface p-1 shadow-sm">
      {OVERVIEW_TABS.map(({ href, label, icon: Icon }) => {
        const active = pathname === href;
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}
            className={cn("relative inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors", active ? "text-white" : "text-muted hover:text-ink")}>
            {active && <motion.span layoutId="overview-tab" className="absolute inset-0 rounded-full bg-[linear-gradient(90deg,var(--cortex-a),var(--cortex-b))] shadow-md" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
            <Icon className="relative size-4" aria-hidden />
            <span className="relative">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
