"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { Cloud, LayoutGrid, Moon, Scale, Snowflake, Sun, Wrench, type LucideIcon } from "lucide-react";
import { useSettings } from "@/components/settings-provider";
import { cn } from "@/lib/utils";

const ITEMS: { href: string; label: string; icon: LucideIcon; tone: string; also?: string[] }[] = [
  { href: "/", label: "Overview", icon: LayoutGrid, tone: "tone-shared", also: ["/designs"] },
  { href: "/cortex-training", label: "Cortex", icon: Cloud, tone: "tone-cortex" },
  { href: "/custom-training", label: "Custom", icon: Wrench, tone: "tone-custom" },
  { href: "/compare", label: "Compare", icon: Scale, tone: "tone-neutral" },
];

// Snowflake-theme sidebar: Mid-Blue rail, white icons, Snowflake Blue for the active page.
export function NavRail() {
  const pathname = usePathname().replace(/\/$/, "") || "/";
  const { theme, toggleTheme } = useSettings();
  return (
    <nav aria-label="Main" className="sticky top-0 flex h-screen w-[76px] shrink-0 flex-col items-center gap-1.5 bg-[linear-gradient(180deg,var(--rail),var(--rail-2))] py-5 text-white sm:w-[88px]">
      <Link href="/" className="mb-6 grid size-11 place-items-center rounded-2xl bg-[#29b5e8] text-white shadow-lg shadow-black/20" aria-label="AI Fine-Tune Shop home">
        <Snowflake className="size-6" aria-hidden />
      </Link>
      {ITEMS.map(({ href, label, icon: Icon, tone, also }) => {
        const active = pathname === href || (also ?? []).includes(pathname);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}
            className={cn("group relative flex w-full flex-col items-center gap-1.5 py-2 text-[11px] font-medium", tone, active ? "text-white" : "text-white/65 hover:text-white")}>
            {active && <motion.span layoutId="rail-active" className="absolute left-0 top-2 h-11 w-1 rounded-r-full bg-[#29b5e8]" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
            <span className={cn("grid size-11 place-items-center rounded-xl transition-colors", active ? "tone-gradient text-white shadow-lg shadow-black/25" : "bg-white/8 group-hover:bg-white/15")}>
              <Icon className="size-5" aria-hidden />
            </span>
            {label}
          </Link>
        );
      })}
      <button type="button" onClick={toggleTheme} aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
        className="mt-auto grid size-10 place-items-center rounded-xl bg-white/8 text-white/75 hover:bg-white/15 hover:text-white">
        {theme === "dark" ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
      </button>
    </nav>
  );
}
