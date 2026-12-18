import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Award, CalendarDays, Flag } from "lucide-react";
import { buttonClasses } from "@/components/ui";
import { PublicShell } from "@/components/marketing/public-shell";
import { findFrame, frameName } from "@/features/profile/catalog";
import { AvatarFrame } from "@/features/profile/components/avatar-frame";
import { loadPublicProfile } from "@/features/profile/public-data";
import { publicAvatarUrl } from "@/features/profile/types";
import { formatYearMonth, registerWithRef, reportMailto } from "@/features/profile/ui-logic";
import { legal, routes, site, social } from "@/lib/site";
import { getI18n } from "@/server/i18n";

// Sin caché de página (si la persona hace privado su perfil, deja de verse en menos de un minuto:
// los datos pasan por una caché en memoria de 45 s, ver `getPublicProfile`). Límite por IP en `src/proxy.ts`.
export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ handle: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { t } = await getI18n();
  const { handle } = await params;
  const profile = await loadPublicProfile(handle);
  const robots = { index: false, follow: false } as const;
  if (!profile) return { title: t("Perfil no encontrado", "Profile not found"), robots };
  const title = `${profile.displayName} (@${profile.handle})`;
  const description = t(
    `Perfil de ${profile.displayName} en ${site.name}, la app de BeneficioDiario para controlar gastos, tickets e inversiones.`,
    `${profile.displayName}’s profile on ${site.name}, the BeneficioDiario app for keeping track of expenses, receipts and investments.`,
  );
  const path = `/u/${profile.handle}`;
  // La imagen la ponen `opengraph-image` y `twitter-image` de esta carpeta.
  return {
    title,
    description,
    robots,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, type: "profile", siteName: site.name, locale: t("es_ES", "en_GB") },
    twitter: { card: "summary_large_image", site: social.xHandle, title, description },
  };
}

export default async function PublicProfilePage({ params }: Props) {
  const { t, lang } = await getI18n();
  const { handle } = await params;
  const profile = await loadPublicProfile(handle);
  if (!profile) notFound();

  const photo = profile.avatarVersion !== null ? publicAvatarUrl(profile.handle, profile.avatarVersion) : null;
  const frame = findFrame(profile.frameId);

  return (
    <PublicShell>
      <div className="relative isolate">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-96 overflow-hidden">
          <div className="grid-bg mask-radial absolute inset-0 opacity-70" />
          <div
            className="absolute left-1/2 top-0 size-[30rem] -translate-x-1/2 -translate-y-1/3 rounded-full blur-3xl"
            style={{ background: "radial-gradient(circle, rgb(0 180 216 / 0.16) 0%, transparent 70%)" }}
          />
        </div>

        <article className="mx-auto flex w-full max-w-xl flex-col items-center px-4 pb-16 pt-10 text-center sm:pt-16">
          <AvatarFrame
            frameId={profile.frameId}
            size={160}
            name={profile.displayName}
            src={photo}
            label={
              frame && profile.frameId !== "ninguno"
                ? t(
                    `Foto de ${profile.displayName} con el marco ${frame.name}`,
                    `${profile.displayName}’s photo with the ${frameName(frame, lang)} frame`,
                  )
                : t(`Foto de ${profile.displayName}`, `${profile.displayName}’s photo`)
            }
          />
          <h1 className="mt-5 break-words font-display text-[32px] font-extrabold leading-tight tracking-[-0.035em] text-fg sm:text-4xl">
            {profile.displayName}
          </h1>
          <p className="mt-1 font-medium text-brand-fg">@{profile.handle}</p>
          <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-fg-muted">
            <CalendarDays aria-hidden className="size-4" />
            {t(
              `En ${site.name} desde ${formatYearMonth(profile.memberSince)}`,
              `On ${site.name} since ${formatYearMonth(profile.memberSince, lang)}`,
            )}
          </p>

          {profile.badges.length > 0 && (
            <section aria-labelledby="logros" className="mt-8 w-full">
              <h2 id="logros" className="font-display text-lg font-bold text-fg">
                {t("Logros", "Achievements")}
              </h2>
              <ul className="mt-3 grid gap-2 text-left sm:grid-cols-2">
                {profile.badges.map((b) => (
                  <li key={b.id} className="flex items-start gap-3 rounded-card border border-line bg-surface p-3.5 shadow-e1">
                    <span className="grid size-9 shrink-0 place-items-center rounded-[12px] bg-brand-500/12 text-brand-fg">
                      <Award aria-hidden className="size-[18px]" />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-display text-[15px] font-bold text-fg">{b.title}</span>
                      <span className="block text-sm text-fg-muted">{b.description}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="mt-10 w-full rounded-blob border border-line bg-surface p-6 shadow-e2">
            <p className="font-display text-xl font-bold tracking-tight text-fg">
              {t("Controla tus gastos e inversiones con", "Keep track of your expenses and investments with")} {site.name}
            </p>
            <p className="mt-1.5 text-[15px] text-fg-muted">
              {t(
                "Gratis y sin rastreadores. Escanea tickets y sigue tus inversiones en un solo sitio.",
                "Free, with no trackers. Scan receipts and follow your investments in one place.",
              )}
            </p>
            <div className="mt-5 flex flex-col gap-2 min-[420px]:flex-row min-[420px]:justify-center">
              <Link href={registerWithRef(profile.referralCode)} className={buttonClasses({ size: "lg" })}>
                {t("Crear mi cuenta", "Create my account")}
              </Link>
              <Link href={routes.home} className={buttonClasses({ size: "lg", variant: "secondary" })}>
                {t("Qué es", "What is")} {site.name}
              </Link>
            </div>
          </div>

          <a
            href={reportMailto(legal.email, profile.handle, site.url, lang)}
            className="mt-8 inline-flex min-h-11 items-center gap-1.5 rounded-pill px-3 text-sm text-fg-subtle underline-offset-4 hover:text-fg hover:underline"
          >
            <Flag aria-hidden className="size-4" />
            {t("Denunciar este perfil", "Report this profile")}
          </a>
        </article>
      </div>
    </PublicShell>
  );
}
