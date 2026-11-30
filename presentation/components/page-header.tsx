import type { ReactNode } from "react";

export function PageHeader({ eyebrow, title, lead, tone = "tone-shared" }: { eyebrow?: string; title: ReactNode; lead: ReactNode; tone?: string }) {
  return (
    <header className={`mb-8 max-w-4xl ${tone}`}>
      {eyebrow && <p className="tone-text mb-2 text-xs font-bold uppercase tracking-[0.2em]">{eyebrow}</p>}
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
      <p className="mt-3 text-base leading-relaxed text-muted">{lead}</p>
    </header>
  );
}
