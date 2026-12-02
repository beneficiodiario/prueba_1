import { PublicShell } from "@/components/marketing/public-shell";

/** Estructura común de los textos legales: cabecera pública, contenido y pie. */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <PublicShell>
      <div className="relative isolate">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-80 overflow-hidden">
          <div className="grid-bg mask-radial absolute inset-0 opacity-70" />
        </div>
        {children}
      </div>
    </PublicShell>
  );
}
