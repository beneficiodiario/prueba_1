"use client";

import Link from "next/link";
import { useI18n } from "@/components/i18n/provider";
import { buttonClasses } from "@/components/ui";
import { useSession } from "@/lib/auth-client";
import { routes, site } from "@/lib/site";
import { sectionIds } from "./content";
import { ReferralLink } from "./referral-link";

/**
 * Accesos de la portada: en el móvil la cabecera solo los lleva dentro del menú, así que aquí tienen
 * que estar todos. La sesión sale de la misma consulta que usa la cabecera.
 */
export function HeroActions() {
  const { t } = useI18n();
  const { data } = useSession();
  const how = (
    <a href={`#${sectionIds.how}`} className={buttonClasses({ size: "lg", variant: data?.session ? "secondary" : "ghost" })}>
      {t("Ver cómo funciona", "See how it works")}
    </a>
  );
  if (data?.session) {
    return (
      <>
        <Link href={routes.app} className={buttonClasses({ size: "lg" })}>
          {t("Abrir", "Open")} {site.name}
        </Link>
        {how}
      </>
    );
  }
  return (
    <>
      <ReferralLink href={routes.register} className={buttonClasses({ size: "lg" })}>
        {t("Crear cuenta gratis", "Create a free account")}
      </ReferralLink>
      <ReferralLink href={routes.login} className={buttonClasses({ size: "lg", variant: "secondary" })}>
        {t("Entrar", "Sign in")}
      </ReferralLink>
      {how}
    </>
  );
}
