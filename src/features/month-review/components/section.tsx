import { useId, type ReactNode } from "react";

/** Apartado del cierre con su título. */
export function ReviewSection({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <div className="px-1">
        <h2 id={id} className="font-display text-xl font-bold tracking-tight text-fg">
          {title}
        </h2>
        {description && <p className="mt-0.5 text-sm text-fg-muted">{description}</p>}
      </div>
      {children}
    </section>
  );
}

/** Lo que se dice cuando un apartado no tiene nada que enseñar. */
export function QuietNote({ children }: { children: ReactNode }) {
  return <p className="rounded-card bg-surface-sunken px-4 py-4 text-sm text-fg-muted">{children}</p>;
}
