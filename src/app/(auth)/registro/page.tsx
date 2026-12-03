import type { Metadata } from "next";
import { AuthHeading } from "@/features/auth/auth-heading";
import { oauthErrorMessage } from "@/features/auth/errors";
import { RegisterForm } from "@/features/auth/register-form";
import { safeNextPath } from "@/features/auth/safe-next";
import { firstParam, getSignInMethods, redirectIfSignedIn } from "@/features/auth/server";
import type { SearchParams } from "@/features/auth/types";
import { REFERRAL_PARAM } from "@/features/profile/types";
import { parseReferralParam } from "@/features/profile/ui-logic";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Crear cuenta",
  description: `Crea tu cuenta de ${site.name} y empieza a controlar tus gastos e inversiones.`,
};

export default async function RegisterPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = safeNextPath(firstParam(params.next));
  await redirectIfSignedIn(next);
  const methods = getSignInMethods();

  return (
    <>
      <AuthHeading title="Crea tu cuenta">
        {methods.code
          ? "Te enviamos un código a tu correo y listo. La contraseña es opcional."
          : "Empieza a ordenar tus gastos e inversiones en un minuto."}
      </AuthHeading>
      <RegisterForm
        methods={methods}
        next={next}
        oauthError={oauthErrorMessage(firstParam(params.error))}
        referral={parseReferralParam(params[REFERRAL_PARAM])}
      />
    </>
  );
}
