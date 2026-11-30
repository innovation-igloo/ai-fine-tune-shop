"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

// A command block with a copy button.
export function CodeBlock({ code, label }: { code: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };
  return (
    <div className="group relative mt-3 overflow-hidden rounded-xl border border-line bg-bg">
      {label && <p className="border-b border-line px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted">{label}</p>}
      <pre className="overflow-x-auto p-4 pr-12 font-mono text-[13px] leading-relaxed"><code>{code}</code></pre>
      <button type="button" onClick={copy} aria-label={copied ? "Copied" : "Copy"}
        className="absolute bottom-2.5 right-2.5 grid size-8 place-items-center rounded-lg border border-line bg-surface text-muted opacity-80 hover:text-ink group-hover:opacity-100">
        {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      </button>
    </div>
  );
}
