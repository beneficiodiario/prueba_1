import type { Metadata } from "next";
import { AuthHeading } from "@/features/auth/auth-heading";
import { oauthErrorMessage } from "@/features/auth/errors";
import { LoginForm } from "@/features/auth/login-form";
import { safeNextPath } from "@/features/auth/safe-next";
import { firstParam, getSignInMethods, redirectIfSignedIn } from "@/features/auth/server";
import type { SearchParams } from "@/features/auth/types";
import { REFERRAL_PARAM } from "@/features/profile/types";
import { parseReferralParam } from "@/features/profile/ui-logic";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Entrar",
  description: `Entra en ${site.name} con un código que te enviamos por correo.`,
};

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = safeNextPath(firstParam(params.next));
  await redirectIfSignedIn(next);
  const methods = getSignInMethods();

  return (
    <>
      <AuthHeading title="Hola de nuevo">
        {methods.code
          ? "Te enviamos un código a tu correo para entrar. Si tienes contraseña, también puedes usarla."
          : "Entra para ver tus gastos, tickets e inversiones."}
      </AuthHeading>
      <LoginForm
        methods={methods}
        next={next}
        oauthError={oauthErrorMessage(firstParam(params.error))}
        referral={parseReferralParam(params[REFERRAL_PARAM])}
      />
    </>
  );
}
