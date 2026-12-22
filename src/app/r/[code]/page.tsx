import type { Metadata } from "next";
import Link from "next/link";
import { ScanLine, TrendingUp, Wallet } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { buttonClasses } from "@/components/ui";
import { PublicShell } from "@/components/marketing/public-shell";
import { AvatarFrame } from "@/features/profile/components/avatar-frame";
import { loadInvite } from "@/features/profile/public-data";
import { publicAvatarUrl } from "@/features/profile/types";
import { profilePath, registerWithRef, withReferral } from "@/features/profile/ui-logic";
import type { Translate } from "@/lib/i18n";
import { routes, site, social } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import { getCurrentUser } from "@/server/session";

// El nombre de quien invita puede cambiar o desaparecer: sin caché de página (los datos, 45 s en
// memoria, ver `findReferrer`). Límite por IP en `src/proxy.ts`.
export const dynamic = "force-dynamic";

const POINTS = [
  {
    icon: ScanLine,
    text: {
      es: "Apunta gastos en segundos y escanea tus tickets con la cámara.",
      en: "Log expenses in seconds and scan your receipts with your camera.",
    },
  },
  {
    icon: TrendingUp,
    text: {
      es: "Sigue tus inversiones en cripto, acciones y ETF a precio de hoy.",
      en: "Follow your crypto, share and ETF investments at today’s price.",
    },
  },
  {
    icon: Wallet,
    text: {
      es: "Consulta tus wallets en solo lectura, sin dar nunca tus claves.",
      en: "Check your wallets in read-only mode, without ever sharing your keys.",
    },
  },
] as const;

function inviteTitle(referrer: string | null, t: Translate): string {
  return referrer
    ? t(`${referrer} te invita a ${site.name}`, `${referrer} invites you to ${site.name}`)
    : t(`Te invitan a ${site.name}`, `You’re invited to ${site.name}`);
}

export async function generateMetadata({ params }: PageProps<"/r/[code]">): Promise<Metadata> {
  const { t } = await getI18n();
  const { code } = await params;
  const { referrer } = await loadInvite(code);
  const title = inviteTitle(referrer, t);
  const description = t(
    `${site.name}, la app de BeneficioDiario para controlar gastos, tickets e inversiones. Gratis y sin rastreadores.`,
    `${site.name}, the BeneficioDiario app for keeping track of expenses, receipts and investments. Free, with no trackers.`,
  );
  // La imagen la ponen `opengraph-image` y `twitter-image` de esta carpeta.
  return {
    title: { absolute: title },
    description,
    robots: { index: false, follow: false },
    alternates: { canonical: null },
    openGraph: { title, description, type: "website", siteName: site.name, locale: t("es_ES", "en_GB") },
    twitter: { card: "summary_large_image", site: social.xHandle, title, description },
  };
}

export default async function InvitePage({ params }: PageProps<"/r/[code]">) {
  const { t, lang } = await getI18n();
  const { code: raw } = await params;
  const user = await getCurrentUser();
  const { code, referrer, profile, isOwn } = await loadInvite(raw, user?.id ?? null);
  const register = code ? registerWithRef(code) : routes.register;
  const who = referrer ?? t("quien te invita", "the person who invited you");
  const note = !code
    ? t(
        "Este enlace no es de nadie: puede estar mal copiado o haber cambiado. Puedes crear tu cuenta igual.",
        "This link doesn’t belong to anyone: it may have been copied wrong or changed. You can still create your account.",
      )
    : user && !isOwn
      ? t(
          "Ya tienes cuenta. Si la creaste hace menos de una semana, en tu perfil puedes decir quién te invitó.",
          "You already have an account. If you created it less than a week ago, you can say who invited you in your profile.",
        )
      : t(
          `Si creas tu cuenta desde aquí y apuntas tu primer movimiento, ${who} sumará una invitación para conseguir marcos. Solo verá cuántas personas se han unido, nunca quiénes.`,
          `If you create your account from here and log your first transaction, ${who} will get one more invitation towards unlocking frames. They will only see how many people have joined, never who.`,
        );

  return (
    <PublicShell referral={user ? null : code}>
      <div className="relative isolate">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-96 overflow-hidden">
          <div className="grid-bg mask-radial absolute inset-0 opacity-70" />
        </div>
        <section className="mx-auto flex w-full max-w-xl flex-col items-center px-4 pb-16 pt-12 text-center sm:pt-20">
          {isOwn && (
            <p className="mb-8 w-full rounded-card border border-line bg-surface p-4 text-sm text-fg-muted shadow-e1">
              {t("Este es tu enlace de invitación, y así lo ve quien lo abre.", "This is your invite link, and this is what people see when they open it.")}{" "}
              <Link href={routes.profile} className="font-semibold text-brand-fg hover:underline">
                {t("Volver a tu perfil", "Back to your profile")}
              </Link>
            </p>
          )}
          {profile ? (
            <AvatarFrame
              frameId={profile.frameId}
              size={120}
              name={referrer ?? profile.handle}
              src={profile.avatarVersion !== null ? publicAvatarUrl(profile.handle, profile.avatarVersion) : null}
              decorative
            />
          ) : (
            <LogoMark size={64} className="animate-float motion-reduce:animate-none" />
          )}
          <h1 className="mt-6 max-w-full font-display text-[34px] font-extrabold leading-[1.08] tracking-[-0.04em] text-fg [overflow-wrap:anywhere] sm:text-5xl">
            {referrer ? (
              <>
                <span className="text-brand-fg">{referrer}</span> {t("te invita a", "invites you to")} {site.name}
              </>
            ) : (
              inviteTitle(null, t)
            )}
          </h1>
          <p className="mt-3 text-lg text-fg-muted">
            {t("Tu dinero, en un solo flujo. Gratis y sin rastreadores.", "Your money, in one flow. Free, with no trackers.")}
          </p>

          <ul className="mt-8 flex w-full flex-col gap-2.5 text-left">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text.es} className="flex items-center gap-3 rounded-card border border-line bg-surface p-3.5 shadow-e1">
                <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-brand-500/12 text-brand-fg">
                  <Icon aria-hidden className="size-5" />
                </span>
                <span className="text-[15px] text-fg">{text[lang]}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8 flex w-full flex-col gap-2">
            {user && !isOwn ? (
              <Link href={routes.app} className={buttonClasses({ size: "lg", fullWidth: true })}>
                {t(`Abrir ${site.name}`, `Open ${site.name}`)}
              </Link>
            ) : (
              <>
                <Link href={register} className={buttonClasses({ size: "lg", fullWidth: true })}>
                  {t("Crear mi cuenta gratis", "Create my free account")}
                </Link>
                <Link href={withReferral(routes.login, code)} className={buttonClasses({ size: "lg", variant: "ghost", fullWidth: true })}>
                  {t("Ya tengo cuenta", "I already have an account")}
                </Link>
              </>
            )}
            {profile && (
              <Link href={profilePath(profile.handle)} prefetch={false} className={buttonClasses({ size: "lg", variant: "secondary", fullWidth: true })}>
                {t(`Ver el perfil de ${referrer ?? `@${profile.handle}`}`, `See ${referrer ?? `@${profile.handle}`}’s profile`)}
              </Link>
            )}
          </div>
          <p className="mt-4 text-sm text-fg-subtle">{note}</p>
        </section>
      </div>
    </PublicShell>
  );
}
