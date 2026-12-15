import type { Metadata } from "next";
import { getI18n } from "@/server/i18n";
import { AuthHeading } from "@/features/auth/auth-heading";
import { resetLinkErrorMessage } from "@/features/auth/errors";
import { ResetForm } from "@/features/auth/reset-form";
import { firstParam, redirectIfSignedIn } from "@/features/auth/server";
import type { SearchParams } from "@/features/auth/types";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: t("Nueva contraseña", "New password"),
    robots: { index: false, follow: false },
    // El token va en la URL: que no se filtre a otros sitios por la cabecera Referer.
    referrer: "no-referrer",
  };
}

export default async function ResetPage({ searchParams }: { searchParams: SearchParams }) {
  const { t, lang } = await getI18n();
  await redirectIfSignedIn();
  const params = await searchParams;
  const token = firstParam(params.token)?.trim() || null;
  return (
    <>
      <AuthHeading title={t("Elige una contraseña nueva", "Choose a new password")}>
        {t("Al guardarla se cerrará la sesión en tus otros dispositivos.", "Saving it will sign you out on your other devices.")}
      </AuthHeading>
      <ResetForm token={token} linkError={resetLinkErrorMessage(firstParam(params.error), lang)} />
    </>
  );
}
