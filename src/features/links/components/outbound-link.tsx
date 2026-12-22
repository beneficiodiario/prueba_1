"use client";

import type { ReactNode } from "react";

interface OutboundLinkProps {
  slug: string;
  href: string;
  /** Enlace de invitación: los buscadores piden marcarlo como patrocinado. */
  referral: boolean;
  className?: string;
  children: ReactNode;
}

/** Enlace a la web de la entidad. Al pulsarlo suma un clic (ver `clicks.ts`) sin retrasar la salida. */
export function OutboundLink({ slug, href, referral, className, children }: OutboundLinkProps) {
  const count = () => navigator.sendBeacon("/api/links/click", JSON.stringify(slug));
  return (
    <a
      href={href}
      target="_blank"
      rel={referral ? "sponsored noopener noreferrer" : "noopener noreferrer"}
      onClick={count}
      // El botón central también abre el enlace, pero no lanza `click`.
      onAuxClick={(event) => event.button === 1 && count()}
      className={className}
    >
      {children}
    </a>
  );
}
