import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const card = cva("rounded-2xl border bg-surface", {
  variants: {
    tone: {
      none: "border-line",
      cortex: "tone-cortex tone-border",
      custom: "tone-custom tone-border",
      shared: "tone-shared tone-border",
    },
    pad: { md: "p-5", lg: "p-6 sm:p-7" },
  },
  defaultVariants: { tone: "none", pad: "md" },
});

export function Card({ className, tone, pad, ...props }: HTMLAttributes<HTMLDivElement> & VariantProps<typeof card>) {
  return <div className={cn(card({ tone, pad }), className)} {...props} />;
}

const badge = cva("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium", {
  variants: {
    tone: {
      cortex: "tone-cortex tone-soft tone-border tone-ink",
      custom: "tone-custom tone-soft tone-border tone-ink",
      shared: "tone-shared tone-soft tone-border tone-ink",
      neutral: "border-line bg-surface-2 text-muted",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({ className, tone, ...props }: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badge>) {
  return <span className={cn(badge({ tone }), className)} {...props} />;
}
