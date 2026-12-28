"use client";

import { createContext, useContext, useSyncExternalStore, type ComponentProps } from "react";
import Link from "next/link";
import { REFERRAL_PARAM } from "@/features/profile/types";
import { parseReferralParam, withReferral } from "@/features/profile/ui-logic";

/**
 * La invitación viaja en la URL, sin cookies ni almacenamiento del navegador (lo promete la política
 * de privacidad). Para que no se pierda si la persona pasea antes de registrarse, los enlaces de las
 * páginas públicas hacia la portada, las guías, el registro y el acceso la llevan consigo.
 */
const ReferralContext = createContext<string | null>(null);

/** Código de quien invita en las páginas que lo saben sin `?ref=` (perfil público e invitación). */
export const ReferralProvider = ReferralContext.Provider;

const subscribeNever = () => () => undefined;
const codeInUrl = () => parseReferralParam(new URLSearchParams(window.location.search).get(REFERRAL_PARAM));

export function useReferral(): string | null {
  const given = useContext(ReferralContext);
  const inUrl = useSyncExternalStore(subscribeNever, codeInUrl, () => null);
  return given ?? inUrl;
}

/**
 * Lo mismo con la página cargada entera. Es el que hay que usar hacia `/app/…`: esas direcciones enseñan una cosa
 * con sesión y otra sin ella, y el router no puede guardarse la que tocaba antes.
 */
export function ReferralAnchor({ href, ...props }: ComponentProps<"a"> & { href: string }) {
  return <a href={withReferral(href, useReferral())} {...props} />;
}

/** `Link` que conserva la invitación, si la hay. */
export function ReferralLink({ href, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  return <Link href={withReferral(href, useReferral())} {...props} />;
}
