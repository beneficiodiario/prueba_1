import type { Metadata } from "next";
import { getI18n } from "@/server/i18n";
import { AuthHeading } from "@/features/auth/auth-heading";
import { ForgotForm, ResetUnavailable } from "@/features/auth/forgot-form";
import { getSignInMethods, redirectIfSignedIn } from "@/features/auth/server";
import { legal } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Recuperar contraseña", "Recover password"), robots: { index: false, follow: false } };
}

export default async function ForgotPage() {
  const { t } = await getI18n();
  await redirectIfSignedIn();
  const methods = getSignInMethods();

  if (methods.passwordReset === "unavailable") {
    return (
      <>
        <AuthHeading title={t("Recupera tu contraseña", "Recover your password")}>
          {t("Ahora mismo este servidor no puede enviar correos, así que no podemos mandarte un enlace.", "This server can't send emails right now, so we can't send you a link.")}
        </AuthHeading>
        <ResetUnavailable contactEmail={legal.email} />
      </>
    );
  }

  return (
    <>
      <AuthHeading title={t("Recupera tu contraseña", "Recover your password")}>
        {t("Escribe el correo con el que te registraste y te enviaremos un enlace para elegir una nueva.", "Enter the email you signed up with and we'll send you a link to choose a new one.")}
      </AuthHeading>
      <ForgotForm demo={methods.passwordReset === "demo"} codeAvailable={methods.code} />
    </>
  );
}
