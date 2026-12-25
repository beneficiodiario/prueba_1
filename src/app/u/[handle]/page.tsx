import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Award, Ban, CalendarDays, Eye } from "lucide-react";
import { buttonClasses } from "@/components/ui";
import { PublicShell } from "@/components/marketing/public-shell";
import { findFrame, frameName } from "@/features/profile/catalog";
import { AvatarFrame } from "@/features/profile/components/avatar-frame";
import { ProfileSafety, ReportProfile, UnblockButton } from "@/features/profile/components/profile-safety";
import { SharedDisclaimer, SharedNumbersView, SharedOutlineView } from "@/features/profile/components/shared-data";
import { loadBlockState, loadPublicProfile, loadSharedData } from "@/features/profile/public-data";
import { publicAvatarUrl } from "@/features/profile/types";
import { formatYearMonth, profilePath, registerWithRef, withReferral } from "@/features/profile/ui-logic";
import { routes, site, social } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import { getCurrentUser } from "@/server/session";

// Sin caché de página (si la persona hace privado su perfil, deja de verse en menos de un minuto:
// los datos pasan por una caché en memoria de 45 s, ver `getPublicProfile`). Límite por IP en `src/proxy.ts`.
export const dynamic = "force-dynamic";

/** Con `?ver=sin-cuenta`, quien tiene sesión ve lo mismo que quien no la tiene. */
const AS_GUEST = "sin-cuenta";

export async function generateMetadata({ params }: PageProps<"/u/[handle]">): Promise<Metadata> {
  const { t } = await getI18n();
  const { handle } = await params;
  const [profile, user] = await Promise.all([loadPublicProfile(handle), getCurrentUser()]);
  const robots = { index: false, follow: false } as const;
  const block = profile && (await loadBlockState(profile.handle, user?.id ?? null));
  if (!profile || block?.blocksViewer) return { title: t("Perfil no encontrado", "Profile not found"), robots };
  if (block?.key) return { title: t("Perfil bloqueado", "Blocked profile"), robots };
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

export default async function PublicProfilePage({ params, searchParams }: PageProps<"/u/[handle]">) {
  const { t, lang } = await getI18n();
  const { handle } = await params;
  const [profile, user] = await Promise.all([loadPublicProfile(handle), getCurrentUser()]);
  if (!profile) notFound();
  const block = await loadBlockState(profile.handle, user?.id ?? null);
  // Para quien ha sido bloqueado, como si no existiera.
  if (block.blocksViewer) notFound();
  if (block.key) return <BlockedProfile handle={profile.handle} blockKey={block.key} />;
  const asGuest = (await searchParams).ver === AS_GUEST;
  const { numbers, outline, isOwn, failed } = await loadSharedData(profile.handle, asGuest ? null : (user?.id ?? null));

  const { displayName: name } = profile;
  const path = profilePath(profile.handle);
  const photo = profile.avatarVersion !== null ? publicAvatarUrl(profile.handle, profile.avatarVersion) : null;
  const frame = findFrame(profile.frameId);
  const back = `?next=${encodeURIComponent(path)}`;

  return (
    <PublicShell referral={user ? null : profile.referralCode}>
      <div className="relative isolate">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-96 overflow-hidden">
          <div className="grid-bg mask-radial absolute inset-0 opacity-70" />
          <div
            className="absolute left-1/2 top-0 size-[30rem] -translate-x-1/2 -translate-y-1/3 rounded-full blur-3xl"
            style={{ background: "radial-gradient(circle, rgb(0 180 216 / 0.16) 0%, transparent 70%)" }}
          />
        </div>

        <article className="mx-auto flex w-full max-w-xl flex-col items-center gap-8 px-4 pb-16 pt-10 text-center sm:pt-16">
          {(isOwn || asGuest) && user && (
            <aside className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-card border border-line bg-surface p-3 pl-4 text-left text-sm shadow-e1">
              <p className="flex min-w-0 flex-1 basis-56 items-center gap-2 text-fg-muted">
                <Eye aria-hidden className="size-4 shrink-0" />
                {asGuest
                  ? t("Así lo ve quien no tiene cuenta.", "This is what people without an account see.")
                  : t("Así ve tu perfil quien tiene cuenta.", "This is what people with an account see.")}
              </p>
              <span className="flex flex-wrap gap-2">
                <Link href={asGuest ? path : `${path}?ver=${AS_GUEST}`} prefetch={false} className={buttonClasses({ size: "sm", variant: "secondary" })}>
                  {asGuest ? t("Ver con cuenta", "View with an account") : t("Ver sin cuenta", "View without one")}
                </Link>
                {!asGuest && (
                  <Link href={routes.profile} className={buttonClasses({ size: "sm", variant: "soft" })}>
                    {t("Editar", "Edit")}
                  </Link>
                )}
              </span>
            </aside>
          )}

          <header className="flex flex-col items-center">
            <AvatarFrame
              frameId={profile.frameId}
              size={160}
              name={name}
              src={photo}
              label={
                frame && profile.frameId !== "ninguno"
                  ? t(`Foto de ${name} con el marco ${frame.name}`, `${name}’s photo with the ${frameName(frame, lang)} frame`)
                  : t(`Foto de ${name}`, `${name}’s photo`)
              }
            />
            <h1 className="mt-5 break-words font-display text-[32px] font-extrabold leading-tight tracking-[-0.035em] text-fg sm:text-4xl">
              {name}
            </h1>
            <p className="mt-1 font-medium text-brand-fg">@{profile.handle}</p>
            <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-fg-muted">
              <CalendarDays aria-hidden className="size-4" />
              {t(`En ${site.name} desde ${formatYearMonth(profile.memberSince)}`, `On ${site.name} since ${formatYearMonth(profile.memberSince, lang)}`)}
            </p>
          </header>

          {failed && (
            <p role="status" className="text-fg-muted">
              {t("Ahora mismo no podemos cargar sus datos. Prueba en un rato.", "We can’t load their data right now. Try again in a while.")}
            </p>
          )}

          {(!user || asGuest) && (
            <section aria-labelledby="crear-cuenta" className="w-full rounded-blob border border-line bg-surface p-6 shadow-e2">
              <h2 id="crear-cuenta" className="font-display text-xl font-bold tracking-tight text-fg">
                {outline
                  ? t(`Crea tu cuenta para ver los números de ${name}`, `Create your account to see ${name}’s numbers`)
                  : t(`Controla tus gastos e inversiones con ${site.name}`, `Keep track of your expenses and investments with ${site.name}`)}
              </h2>
              <p className="mt-1.5 text-[15px] text-fg-muted">
                {outline
                  ? t("Es gratis y vuelves aquí al terminar.", "It’s free, and you’ll come back here when you’re done.")
                  : t("Escanea tickets y sigue tus inversiones en un solo sitio. Es gratis.", "Scan receipts and follow your investments in one place. It’s free.")}
              </p>
              <div className="mt-5 flex flex-col gap-2 min-[420px]:flex-row min-[420px]:justify-center">
                <Link
                  href={outline ? withReferral(`${routes.register}${back}`, profile.referralCode) : registerWithRef(profile.referralCode)}
                  className={buttonClasses({ size: "lg" })}
                >
                  {t("Crear mi cuenta", "Create my account")}
                </Link>
                <Link
                  href={withReferral(`${routes.login}${back}`, profile.referralCode)}
                  className={buttonClasses({ size: "lg", variant: "secondary" })}
                >
                  {t("Ya tengo cuenta", "I already have an account")}
                </Link>
              </div>
            </section>
          )}

          {outline && <SharedOutlineView outline={outline} />}
          {numbers && <SharedNumbersView numbers={numbers} handle={profile.handle} />}
          {(outline || numbers) && <SharedDisclaimer name={name} />}

          {profile.badges.length > 0 && (
            <section aria-labelledby="logros" className="w-full">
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

          {!isOwn && !asGuest && <ProfileSafety handle={profile.handle} canBlock={user !== null} />}
        </article>
      </div>
    </PublicShell>
  );
}

/** Un perfil que ha bloqueado quien mira: sin foto, nombre ni datos. */
async function BlockedProfile({ handle, blockKey }: { handle: string; blockKey: string }) {
  const { t } = await getI18n();
  return (
    <PublicShell>
      <div className="mx-auto flex w-full max-w-md flex-col items-center px-4 pb-16 pt-16 text-center sm:pt-24">
        <span className="grid size-14 place-items-center rounded-[18px] bg-surface-sunken text-fg-muted">
          <Ban aria-hidden className="size-6" />
        </span>
        <h1 className="mt-5 break-words font-display text-2xl font-extrabold tracking-tight text-fg">
          {t(`Has bloqueado a @${handle}`, `You blocked @${handle}`)}
        </h1>
        <p className="mt-2 text-fg-muted">{t("Mientras siga así, no ves su perfil.", "You won’t see their profile while it stays that way.")}</p>
        <div className="mt-6">
          <UnblockButton blockKey={blockKey} handle={handle} />
        </div>
        <div className="mt-4">
          <ReportProfile handle={handle} signedIn />
        </div>
      </div>
    </PublicShell>
  );
}
