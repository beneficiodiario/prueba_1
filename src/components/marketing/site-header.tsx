"use client";

import { useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Menu, X } from "lucide-react";
import { useReducedMotion } from "@/components/motion";
import { Logo } from "@/components/brand/logo";
import { LanguageToggle } from "@/components/i18n/language-switch";
import { useI18n } from "@/components/i18n/provider";
import { ThemeToggle } from "@/components/shell/theme";
import { buttonClasses } from "@/components/ui";
import { useSession } from "@/lib/auth-client";
import { cn } from "@/lib/cn";
import { routes, site } from "@/lib/site";
import { withReferral } from "@/features/profile/ui-logic";
import { navLinks } from "./content";
import { ReferralLink, useReferral } from "./referral-link";

const EXPO = [0.16, 1, 0.3, 1] as const;

/**
 * Botones de acceso: "Abrir Velora" con sesión; "Entrar" + "Crear cuenta" sin ella.
 * La sesión se consulta una sola vez al cargar (las dos copias comparten la misma consulta):
 * `authClient` desactiva volver a pedirla al recuperar el foco y el sondeo periódico.
 */
function AuthActions({ stacked = false, onNavigate }: { stacked?: boolean; onNavigate?: () => void }) {
  const { t } = useI18n();
  const { data, isPending } = useSession();
  if (data?.session) {
    return (
      // Sin `Link`: así el router no arrastra a la aplicación lo que guardó de estas páginas sin sesión.
      <a href={routes.app} onClick={onNavigate} className={buttonClasses({ size: "sm", fullWidth: stacked })}>
        {t("Abrir", "Open")} {site.name}
      </a>
    );
  }
  return (
    <div
      className={cn(
        "flex gap-2 transition-opacity duration-300",
        stacked && "flex-col",
        isPending && "opacity-90",
      )}
    >
      <ReferralLink
        href={routes.login}
        onClick={onNavigate}
        className={buttonClasses({ variant: stacked ? "secondary" : "ghost", size: "sm", fullWidth: stacked })}
      >
        {t("Entrar", "Sign in")}
      </ReferralLink>
      <ReferralLink href={routes.register} onClick={onNavigate} className={buttonClasses({ size: "sm", fullWidth: stacked })}>
        {t("Crear cuenta", "Create account")}
      </ReferralLink>
    </div>
  );
}

/** Cabecera pública fija con efecto vidrio, enlaces a secciones y menú móvil. */
export function SiteHeader() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const pathname = usePathname();
  const reduced = useReducedMotion();
  const menuId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const onHome = pathname === routes.home;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      // El enlace enfocado desaparece con el menú: el foco vuelve al botón que lo abrió.
      toggleRef.current?.focus();
    };
    const onResize = () => {
      if (window.innerWidth >= 1024) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  const close = () => setOpen(false);
  const referral = useReferral();
  const href = (id: string) => (onHome ? `#${id}` : withReferral(`/#${id}`, referral));

  return (
    <header className="pt-safe sticky top-0 z-40 px-3 sm:px-4">
      <div
        className={cn(
          "mx-auto mt-2 max-w-6xl rounded-[30px] transition-[background-color,box-shadow,border-color] duration-500 ease-out-expo sm:mt-3",
          scrolled || open ? "glass shadow-e3" : "border border-transparent",
        )}
      >
        <div className="flex h-[60px] items-center gap-1 pr-1.5 sm:gap-2 pl-4 sm:pl-5">
          <ReferralLink href={routes.home} aria-label={t(`${site.name}, inicio`, `${site.name}, home`)} className="mr-auto inline-flex rounded-xl">
            {/* A 360 px caben justos logo, idioma, tema y menú; por debajo, solo el icono. */}
            <Logo size={30} className="max-[359px]:[&>svg]:hidden" />
          </ReferralLink>

          <nav aria-label={t("Secciones", "Sections")} className="hidden lg:block">
            <ul className="flex items-center gap-1">
              {navLinks.map((l) => (
                <li key={l.id}>
                  <a
                    href={href(l.id)}
                    className="inline-flex h-10 items-center rounded-pill px-2.5 text-[15px] whitespace-nowrap xl:px-3.5 font-medium text-fg-muted transition-colors duration-200 hover:bg-surface-sunken hover:text-fg"
                  >
                    {t(l.label, l.labelEn)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <LanguageToggle />
          <ThemeToggle />
          <div className="hidden sm:block">
            <AuthActions />
          </div>
          <button
            ref={toggleRef}
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={menuId}
            aria-label={open ? t("Cerrar menú", "Close menu") : t("Abrir menú", "Open menu")}
            className="inline-flex size-11 items-center justify-center rounded-full text-fg transition-[background-color,transform] duration-200 hover:bg-surface-sunken active:scale-90 lg:hidden"
          >
            {open ? <X className="size-[22px]" /> : <Menu className="size-[22px]" />}
          </button>
        </div>

        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              id={menuId}
              key="menu"
              initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
              animate={reduced ? { opacity: 1 } : { height: "auto", opacity: 1 }}
              exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
              transition={{ duration: 0.4, ease: EXPO }}
              className="overflow-hidden lg:hidden"
            >
              <nav aria-label={t("Secciones", "Sections")} className="px-3 pt-1 pb-4">
                <ul className="flex flex-col">
                  {navLinks.map((l) => (
                    <li key={l.id}>
                      <a
                        href={href(l.id)}
                        onClick={close}
                        className="flex min-h-12 items-center rounded-2xl px-3 font-display text-lg font-semibold text-fg transition-colors hover:bg-surface-sunken"
                      >
                        {t(l.label, l.labelEn)}
                      </a>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 border-t border-line pt-4 sm:hidden">
                  <AuthActions stacked onNavigate={close} />
                </div>
              </nav>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </header>
  );
}
