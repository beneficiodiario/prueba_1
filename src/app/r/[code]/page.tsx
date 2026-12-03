import type { Metadata } from "next";
import Link from "next/link";
import { ScanLine, TrendingUp, Wallet } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { buttonClasses } from "@/components/ui";
import { PublicShell } from "@/components/marketing/public-shell";
import { loadInvite } from "@/features/profile/public-data";
import { registerWithRef, withReferral } from "@/features/profile/ui-logic";
import { routes, site, social } from "@/lib/site";

// El nombre de quien invita puede cambiar o desaparecer: sin caché de página (los datos, 45 s en
// memoria, ver `findReferrer`). Límite por IP en `src/proxy.ts`.
export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ code: string }>;
}

const POINTS = [
  { icon: ScanLine, text: "Apunta gastos en segundos y escanea tus tickets con la cámara." },
  { icon: TrendingUp, text: "Sigue tus inversiones en cripto, acciones y ETF a precio de hoy." },
  { icon: Wallet, text: "Consulta tus wallets en solo lectura, sin dar nunca tus claves." },
] as const;

function inviteTitle(referrer: string | null): string {
  return referrer ? `${referrer} te invita a ${site.name}` : `Te invitan a ${site.name}`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const { referrer } = await loadInvite(code);
  const title = inviteTitle(referrer);
  const description = `${site.name}, la app de BeneficioDiario para controlar gastos, tickets e inversiones. Gratis y sin publicidad.`;
  // La imagen la ponen `opengraph-image` y `twitter-image` de esta carpeta.
  return {
    title: { absolute: title },
    description,
    robots: { index: false, follow: false },
    alternates: { canonical: null },
    openGraph: { title, description, type: "website", siteName: site.name, locale: "es_ES" },
    twitter: { card: "summary_large_image", site: social.xHandle, title, description },
  };
}

export default async function InvitePage({ params }: Props) {
  const { code: raw } = await params;
  const { code, referrer } = await loadInvite(raw);
  const register = code ? registerWithRef(code) : routes.register;

  return (
    <PublicShell>
      <div className="relative isolate">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-96 overflow-hidden">
          <div className="grid-bg mask-radial absolute inset-0 opacity-70" />
        </div>
        <section className="mx-auto flex w-full max-w-xl flex-col items-center px-4 pb-16 pt-12 text-center sm:pt-20">
          <LogoMark size={64} className="animate-float motion-reduce:animate-none" />
          <h1 className="mt-6 break-words font-display text-[34px] font-extrabold leading-[1.08] tracking-[-0.04em] text-fg sm:text-5xl">
            {referrer ? (
              <>
                <span className="text-brand-fg">{referrer}</span> te invita a {site.name}
              </>
            ) : (
              <>Te invitan a {site.name}</>
            )}
          </h1>
          <p className="mt-3 text-lg text-fg-muted">Tu dinero, en un solo flujo. Gratis y sin publicidad.</p>

          <ul className="mt-8 flex w-full flex-col gap-2.5 text-left">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 rounded-card border border-line bg-surface p-3.5 shadow-e1">
                <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-brand-500/12 text-brand-fg">
                  <Icon aria-hidden className="size-5" />
                </span>
                <span className="text-[15px] text-fg">{text}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8 flex w-full flex-col gap-2">
            <Link href={register} className={buttonClasses({ size: "lg", fullWidth: true })}>
              Crear mi cuenta gratis
            </Link>
            <Link href={withReferral(routes.login, code)} className={buttonClasses({ size: "lg", variant: "ghost", fullWidth: true })}>
              Ya tengo cuenta
            </Link>
          </div>
          {code && (
            <p className="mt-4 text-sm text-fg-subtle">
              Si creas tu cuenta desde aquí y apuntas tu primer movimiento, {referrer ?? "quien te invita"} sumará una
              invitación para conseguir marcos. Solo verá cuántas personas se han unido, nunca quiénes.
            </p>
          )}
        </section>
      </div>
    </PublicShell>
  );
}
