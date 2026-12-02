"use client";

import { Check, Circle } from "lucide-react";
import { cn } from "@/lib/cn";
import { passwordStrength } from "./password";

const BAR_TONES = ["bg-line-strong", "bg-danger", "bg-warning", "bg-brand-500", "bg-success"] as const;
const TEXT_TONES = ["text-fg-subtle", "text-danger-fg", "text-warning-fg", "text-brand-fg", "text-success-fg"] as const;

/** Indicador de fortaleza en vivo + pistas. Solo la longitud mínima es obligatoria. */
export function StrengthMeter({ password, id }: { password: string; id?: string }) {
  const s = passwordStrength(password);
  const empty = password.length === 0;
  return (
    <div id={id} className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <div className="grid flex-1 grid-cols-4 gap-1.5" aria-hidden>
          {[1, 2, 3, 4].map((step) => (
            <span
              key={step}
              className={cn(
                "h-1.5 rounded-pill transition-colors duration-300 ease-out-quart",
                !empty && s.score >= step ? BAR_TONES[s.score] : "bg-surface-sunken",
              )}
            />
          ))}
        </div>
        <span className={cn("min-w-24 text-right text-xs font-medium", empty ? "text-fg-subtle" : TEXT_TONES[s.score])}>
          {empty ? "Sin escribir" : s.label}
        </span>
      </div>
      <ul className="flex flex-col gap-1 text-[13px]">
        {s.hints.map((hint) => (
          <li
            key={hint.id}
            className={cn("flex items-center gap-2", hint.met ? "text-success-fg" : "text-fg-muted")}
          >
            {hint.met ? <Check aria-hidden className="size-3.5" /> : <Circle aria-hidden className="size-3" />}
            <span>
              {hint.label}
              <span className="sr-only">{hint.met ? " (cumplido)" : " (pendiente)"}</span>
            </span>
          </li>
        ))}
      </ul>
      {s.warning && <p className="text-[13px] text-warning-fg">{s.warning}</p>}
    </div>
  );
}
