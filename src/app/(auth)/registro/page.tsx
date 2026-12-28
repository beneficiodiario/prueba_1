import type { Metadata } from "next";
import { LanguageControl } from "@/components/i18n/language-switch";
import { ContrastControl } from "@/components/shell/contrast";
import { getI18n } from "@/server/i18n";
import { AuthHeading } from "@/features/auth/auth-heading";
import { oauthErrorMessage } from "@/features/auth/errors";
import { RegisterForm } from "@/features/auth/register-form";
import { safeNextPath } from "@/features/auth/safe-next";
import { firstParam, getSignInMethods, redirectIfSignedIn } from "@/features/auth/server";
import type { SearchParams } from "@/features/auth/types";
import { REFERRAL_PARAM } from "@/features/profile/types";
import { parseReferralParam } from "@/features/profile/ui-logic";
import { routes, site } from "@/lib/site";
import { socialMeta } from "@/lib/social-meta";

export async function generateMetadata(): Promise<Metadata> {
  const { t, lang } = await getI18n();
  const title = t("Crear cuenta", "Create account");
  const description = t(
    `Crea tu cuenta de ${site.name} y empieza a controlar tus gastos e inversiones.`,
    `Create your ${site.name} account and start keeping track of your expenses and investments.`,
  );
  return { title, description, ...socialMeta({ title: `${title} · ${site.name}`, description, path: routes.register, lang }) };
}

export default async function RegisterPage({ searchParams }: { searchParams: SearchParams }) {
  const { t, lang } = await getI18n();
  const params = await searchParams;
  const next = safeNextPath(firstParam(params.next));
  await redirectIfSignedIn(next);
  const methods = getSignInMethods();

  return (
    <>
      {/* Lo primero del registro es elegir idioma. La etiqueta va en los dos: la entiende cualquiera. */}
      <div className="mb-6 flex flex-col gap-2">
        <p className="text-sm font-medium text-fg-muted">Elige tu idioma · Choose your language</p>
        <LanguageControl fullWidth />
      </div>
      <ContrastControl className="mb-6 rounded-card border border-line px-4 py-3" />
      <AuthHeading title={t("Crea tu cuenta", "Create your account")}>
        {methods.code
          ? t("Te enviamos un código a tu correo y listo. La contraseña es opcional.", "We email you a code and that's it. A password is optional.")
          : t("Empieza a ordenar tus gastos e inversiones en un minuto.", "Start organising your expenses and investments in a minute.")}
      </AuthHeading>
      <RegisterForm
        methods={methods}
        next={next}
        oauthError={oauthErrorMessage(firstParam(params.error), lang)}
        referral={parseReferralParam(params[REFERRAL_PARAM])}
      />
    </>
  );
}
