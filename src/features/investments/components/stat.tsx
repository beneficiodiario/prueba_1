import { cn } from "@/lib/cn";

/** Dato de una ficha: etiqueta y cifra. Va dentro de un `<dl>`. */
export function Stat({ label, value, tone }: { label: string; value: string; tone?: "up" | "down" }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-fg-muted">{label}</dt>
      <dd className={cn(
          "money mt-0.5 text-[17px] font-bold [overflow-wrap:anywhere]",
          tone === "up" ? "text-success-fg" : tone === "down" ? "text-danger-fg" : "text-fg",
        )}>
        {value}
      </dd>
    </div>
  );
}

/** Verde si se gana, rojo si se pierde. */
export const toneOf = (cents: number): "up" | "down" | undefined => (cents > 0 ? "up" : cents < 0 ? "down" : undefined);
