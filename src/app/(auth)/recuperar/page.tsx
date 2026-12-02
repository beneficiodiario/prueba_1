import type { Metadata } from "next";
import { AuthHeading } from "@/features/auth/auth-heading";
import { ForgotForm, ResetUnavailable } from "@/features/auth/forgot-form";
import { getSignInMethods, redirectIfSignedIn } from "@/features/auth/server";
import { legal } from "@/lib/site";

export const metadata: Metadata = {
  title: "Recuperar contraseña",
  robots: { index: false, follow: false },
};

export default async function ForgotPage() {
  await redirectIfSignedIn();
  const methods = getSignInMethods();

  if (methods.passwordReset === "unavailable") {
    return (
      <>
        <AuthHeading title="Recupera tu contraseña">
          Ahora mismo este servidor no puede enviar correos, así que no podemos mandarte un enlace.
        </AuthHeading>
        <ResetUnavailable contactEmail={legal.email} />
      </>
    );
  }

  return (
    <>
      <AuthHeading title="Recupera tu contraseña">
        Escribe el correo con el que te registraste y te enviaremos un enlace para elegir una nueva.
      </AuthHeading>
      <ForgotForm demo={methods.passwordReset === "demo"} codeAvailable={methods.code} />
    </>
  );
}
