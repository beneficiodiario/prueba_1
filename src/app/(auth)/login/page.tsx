import type { Metadata } from "next";
import { getI18n } from "@/server/i18n";
import { AuthHeading } from "@/features/auth/auth-heading";
import { oauthErrorMessage } from "@/features/auth/errors";
import { LoginForm } from "@/features/auth/login-form";
import { safeNextPath } from "@/features/auth/safe-next";
import { firstParam, getSignInMethods, redirectIfSignedIn } from "@/features/auth/server";
import type { SearchParams } from "@/features/auth/types";
import { REFERRAL_PARAM } from "@/features/profile/types";
import { parseReferralParam } from "@/features/profile/ui-logic";
import { routes, site } from "@/lib/site";
import { socialMeta } from "@/lib/social-meta";

export async function generateMetadata(): Promise<Metadata> {
  const { t, lang } = await getI18n();
  const title = t("Entrar", "Sign in");
  const description = t(
    `Entra en ${site.name} con un código que te enviamos por correo.`,
    `Sign in to ${site.name} with a code we email you.`,
  );
  return { title, description, ...socialMeta({ title: `${title} · ${site.name}`, description, path: routes.login, lang }) };
}

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const { t, lang } = await getI18n();
  const params = await searchParams;
  const next = safeNextPath(firstParam(params.next));
  await redirectIfSignedIn(next);
  const methods = getSignInMethods();

  return (
    <>
      <AuthHeading title={t("Hola de nuevo", "Welcome back")}>
        {methods.code
          ? t("Te enviamos un código a tu correo para entrar. Si tienes contraseña, también puedes usarla.", "We'll email you a code to sign in. If you have a password, you can use that too.")
          : t("Entra para ver tus gastos, tickets e inversiones.", "Sign in to see your expenses, receipts and investments.")}
      </AuthHeading>
      <LoginForm
        methods={methods}
        next={next}
        oauthError={oauthErrorMessage(firstParam(params.error), lang)}
        referral={parseReferralParam(params[REFERRAL_PARAM])}
      />
    </>
  );
}
