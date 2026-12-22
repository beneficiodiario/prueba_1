import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Cifra con su nombre encima. */
export function Stat({ label, children, note, className }: { label: string; children: ReactNode; note?: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd className="money mt-1 text-2xl font-extrabold leading-tight tracking-[-0.03em] text-fg">{children}</dd>
      {note && <dd className="mt-1 text-[13px] text-fg-subtle">{note}</dd>}
    </div>
  );
}

/** Letra pequeña: de dónde sale la cifra y qué no cuenta. */
export function Notes({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-1.5 px-1 text-[13px] leading-relaxed text-fg-subtle">{children}</div>;
}

export function Notice({ tone = "warning", children }: { tone?: "warning" | "success" | "neutral"; children: ReactNode }) {
  return (
    <p
      role="status"
      className={cn(
        "rounded-card border px-4 py-3 text-sm leading-relaxed text-fg",
        tone === "warning" ? "border-warning/40 bg-warning/10" : tone === "success" ? "border-success/40 bg-success/10" : "border-line bg-surface-sunken",
      )}
    >
      {children}
    </p>
  );
}
