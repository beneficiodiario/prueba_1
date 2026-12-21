import { ChevronRight } from "lucide-react";

/** Texto con flecha al final, pegada a la última palabra para que no salte sola de línea. */
export function ArrowText({ children }: { children: string }) {
  const cut = children.lastIndexOf(" ") + 1;
  return (
    <>
      {children.slice(0, cut)}
      <span className="whitespace-nowrap">
        {children.slice(cut)}
        <ChevronRight aria-hidden className="inline size-4 transition-transform duration-300 group-hover:translate-x-0.5" />
      </span>
    </>
  );
}
