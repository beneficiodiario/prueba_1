import type { ReactNode } from "react";

/** Título y subtítulo de cada pantalla de acceso. */
export function AuthHeading({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-col gap-2">
      <h1 className="font-display text-[32px] font-extrabold leading-[1.05] tracking-[-0.035em] text-fg sm:text-[36px]">
        {title}
      </h1>
      {children && <p className="text-[15px] leading-relaxed text-fg-muted">{children}</p>}
    </div>
  );
}
