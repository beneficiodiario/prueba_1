import type { ReactNode } from "react";
import Link from "@/components/host/link";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/cn";

export interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Botones a la derecha del título. */
  actions?: ReactNode;
  /** Enlace "volver" sobre el título. */
  back?: { href: string; label: string };
  className?: string;
}

/** Cabecera de pantalla: título grande en Outfit, subtítulo y acciones. */
export function PageHeader({ title, subtitle, actions, back, className }: PageHeaderProps) {
  return (
    <header className={cn("flex flex-col gap-2 pb-6 pt-2", className)}>
      {back && (
        <Link
          href={back.href}
          className="-ml-3 inline-flex h-11 w-fit items-center gap-1 rounded-pill pl-2 pr-4 text-sm font-medium text-fg-muted transition-colors hover:bg-surface-sunken hover:text-fg active:scale-[0.97]"
        >
          <ChevronLeft aria-hidden className="size-5" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="font-display text-[32px] font-extrabold leading-[1.05] tracking-[-0.035em] text-fg sm:text-[40px]">
            {title}
          </h1>
          {subtitle && <p className="mt-1.5 text-[15px] text-fg-muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
