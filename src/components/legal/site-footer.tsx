import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/cn";
import { legal, routes, site } from "@/lib/site";
import { CookiePreferencesButton } from "./cookie-preferences-button";

export const legalLinks = [
  { href: routes.legal.notice, label: "Aviso legal" },
  { href: routes.legal.privacy, label: "Política de privacidad" },
  { href: routes.legal.cookies, label: "Política de cookies" },
  { href: routes.legal.terms, label: "Términos y condiciones" },
] as const;

const productLinks = [
  { href: "/#funciones", label: "Qué hace" },
  { href: "/#como-funciona", label: "Cómo funciona" },
  { href: "/#privacidad", label: "Privacidad y seguridad" },
  { href: "/#preguntas", label: "Preguntas frecuentes" },
] as const;

const accountLinks = [
  { href: routes.register, label: "Crear cuenta" },
  { href: routes.login, label: "Entrar" },
] as const;

const linkClass =
  "inline-flex min-h-11 items-center text-[15px] text-fg-muted transition-colors duration-200 hover:text-fg sm:min-h-9";

/** Pie de página público con enlaces de producto y legales. Reutilizable en cualquier zona. */
export function SiteFooter({ className }: { className?: string }) {
  const year = new Date().getFullYear();
  return (
    <footer className={cn("relative border-t border-line bg-bg-subtle", className)}>
      <div className="mx-auto w-full max-w-6xl px-4 pt-12 pb-[calc(var(--safe-bottom)+32px)] sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div className="max-w-sm">
            <Link href={routes.home} aria-label={`${site.name}, inicio`} className="inline-flex rounded-xl">
              <Logo size={30} />
            </Link>
            <p className="mt-4 text-[15px] leading-relaxed text-fg-muted">
              Gastos, ingresos e inversiones en un solo sitio. Escanea tickets, sigue tus criptomonedas, acciones y ETF y
              consulta tus wallets en modo solo lectura.
            </p>
            <p className="mt-3 text-[15px] text-fg-muted">
              Una app de{" "}
              <a href={legal.ownerUrl} rel="noopener" className="font-semibold text-fg underline-offset-4 hover:underline">
                {legal.ownerName}
              </a>
              .
            </p>
            <p className="mt-1 text-[15px] text-fg-muted">
              Contacto:{" "}
              <a href={`mailto:${legal.email}`} className="break-all text-fg underline-offset-4 hover:underline">
                {legal.email}
              </a>
            </p>
          </div>

          <nav aria-label="Producto">
            <h2 className="font-display text-sm font-bold text-fg">Producto</h2>
            <ul className="mt-3">
              {productLinks.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className={linkClass}>
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Cuenta">
            <h2 className="font-display text-sm font-bold text-fg">Tu cuenta</h2>
            <ul className="mt-3">
              {accountLinks.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className={linkClass}>
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Información legal">
            <h2 className="font-display text-sm font-bold text-fg">Legal</h2>
            <ul className="mt-3">
              {legalLinks.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className={linkClass}>
                    {l.label}
                  </Link>
                </li>
              ))}
              <li>
                <CookiePreferencesButton className={linkClass} />
              </li>
            </ul>
          </nav>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-line pt-6 text-sm text-fg-subtle sm:flex-row sm:items-start sm:justify-between">
          <p>
            © {year} {legal.ownerName}. {site.name} es gratuito y no muestra publicidad.
          </p>
          <p className="max-w-md sm:text-right">
            {site.name} es una herramienta de registro y consulta. No es asesoramiento financiero, de inversión ni
            fiscal.
          </p>
        </div>
      </div>
    </footer>
  );
}
