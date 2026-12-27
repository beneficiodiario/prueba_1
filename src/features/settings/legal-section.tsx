"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Cookie, FileText, Info, Landmark, LogOut, ShieldCheck } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { SignatureLine } from "@/components/legal/site-footer";
import { Button, IconTile, ListGroup, ListRow, toast } from "@/components/ui";
import { authErrorMessage, callAuth } from "@/features/auth/errors";
import { releasePhone } from "@/features/captures/phone-client";
import { releaseDevice } from "@/features/device/device-client";
import { releasePush } from "@/features/notifications/push-client";
import { authClient } from "@/lib/auth-client";
import { routes, site } from "@/lib/site";

const LEGAL = [
  { href: routes.legal.privacy, title: { es: "Política de privacidad", en: "Privacy policy" }, icon: ShieldCheck },
  { href: routes.legal.terms, title: { es: "Términos de uso", en: "Terms of use" }, icon: FileText },
  { href: routes.legal.cookies, title: { es: "Política de cookies", en: "Cookie policy" }, icon: Cookie },
  { href: routes.legal.notice, title: { es: "Aviso legal", en: "Legal notice" }, icon: Landmark },
] as const;

export function LegalSection({ version }: { version: string }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const { t, lang } = useI18n();

  async function signOut() {
    setSigningOut(true);
    await Promise.all([releasePush(), releasePhone()]);
    const { error } = await callAuth(() => authClient.signOut());
    if (error) {
      setSigningOut(false);
      toast.error(authErrorMessage(error, "signOut", lang).message);
      return;
    }
    await releaseDevice();
    router.replace(routes.login);
    router.refresh();
  }

  return (
    <section aria-labelledby="ajustes-legal" className="flex flex-col gap-3">
      <h2 id="ajustes-legal" className="px-1 text-sm font-semibold text-fg-muted">
        {t("Legal y ayuda", "Legal and help")}
      </h2>
      <ListGroup>
        {LEGAL.map((item) => (
          <ListRow
            key={item.href}
            href={item.href}
            leading={<IconTile icon={item.icon} size="sm" color="var(--fg-subtle)" />}
            title={item.title[lang]}
            chevron
          />
        ))}
        <ListRow
          leading={<IconTile icon={Info} size="sm" color="var(--fg-subtle)" />}
          title={t(`Versión de ${site.name}`, `${site.name} version`)}
          trailing={<span className="tabular text-sm text-fg-muted">{version}</span>}
        />
        <ListRow
          leading={<IconTile icon={BookOpen} size="sm" color="var(--fg-subtle)" />}
          title={t("¿Dudas sobre tus datos?", "Questions about your data?")}
          subtitle={t("Consulta la política de privacidad para saber cómo ejercer tus derechos.", "Read the privacy policy to find out how to exercise your rights.")}
          href={routes.legal.privacy}
        />
      </ListGroup>
      <Button
        variant="secondary"
        size="lg"
        fullWidth
        leftIcon={<LogOut aria-hidden />}
        loading={signingOut}
        onClick={() => void signOut()}
        className="mt-2 text-danger-fg!"
      >
        {t("Cerrar sesión", "Sign out")}
      </Button>
      <SignatureLine className="justify-center pt-2 text-xs text-fg-subtle" />
    </section>
  );
}
