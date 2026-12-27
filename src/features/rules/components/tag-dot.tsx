import { cn } from "@/lib/cn";
import type { TagOption } from "../types";

/** Punto con el color de la etiqueta. El nombre va siempre al lado. */
export function TagDot({ color, className }: { color: string; className?: string }) {
  return <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", className)} style={{ backgroundColor: color }} />;
}

/** Etiquetas de un movimiento en su fila. En una línea: si no caben, se recorta la última. */
export function TagLine({ tags, className }: { tags: readonly TagOption[]; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2.5 overflow-hidden text-xs text-fg-muted", className)}>
      {tags.map((tag) => (
        <span key={tag.id} className="flex min-w-0 shrink-0 items-center gap-1 last:shrink">
          <TagDot color={tag.color} className="size-2" />
          <span className="truncate">{tag.name}</span>
        </span>
      ))}
    </span>
  );
}
