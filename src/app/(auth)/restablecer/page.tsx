import type { Metadata } from "next";
import { AuthHeading } from "@/features/auth/auth-heading";
import { resetLinkErrorMessage } from "@/features/auth/errors";
import { ResetForm } from "@/features/auth/reset-form";
import { firstParam, redirectIfSignedIn } from "@/features/auth/server";
import type { SearchParams } from "@/features/auth/types";

export const metadata: Metadata = {
  title: "Nueva contraseña",
  robots: { index: false, follow: false },
  // El token va en la URL: que no se filtre a otros sitios por la cabecera Referer.
  referrer: "no-referrer",
};

export default async function ResetPage({ searchParams }: { searchParams: SearchParams }) {
  await redirectIfSignedIn();
  const params = await searchParams;
  const token = firstParam(params.token)?.trim() || null;
  return (
    <>
      <AuthHeading title="Elige una contraseña nueva">Al guardarla se cerrará la sesión en tus otros dispositivos.</AuthHeading>
      <ResetForm token={token} linkError={resetLinkErrorMessage(firstParam(params.error))} />
    </>
  );
}
