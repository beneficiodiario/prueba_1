import type { Metadata } from "next";
import Link from "next/link";
import { getI18n } from "@/server/i18n";
import { buttonClasses } from "@/components/ui";
import { sectionIds } from "@/components/marketing/content";
import { Backdrop } from "@/components/marketing/hero";
import { PublicShell } from "@/components/marketing/public-shell";
import { routes, site } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: t("Página no encontrada", "Page not found"),
    description: t(`Esta dirección no existe en ${site.name}.`, `This address doesn't exist on ${site.name}.`),
    robots: { index: false, follow: true },
  };
}

/** Un río que pierde su cauce: el trazo fluye y se deshace en gotas. */
function LostRiver() {
  return (
    <svg viewBox="0 0 560 200" className="h-auto w-full max-w-[560px]" aria-hidden>
      <defs>
        <linearGradient id="nf-river" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#0077b6" />
          <stop offset="0.6" stopColor="#00b4d8" />
          <stop offset="1" stopColor="#22d3ee" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d="M-10 120 C 60 60, 110 170, 180 110 S 290 50, 340 105 S 400 150, 430 120"
        fill="none"
        stroke="url(#nf-river)"
        strokeWidth="18"
        strokeLinecap="round"
        className="[stroke-dasharray:640] [stroke-dashoffset:640] motion-safe:animate-[nf-draw_1.6s_cubic-bezier(0.16,1,0.3,1)_forwards] motion-reduce:[stroke-dashoffset:0]"
      />
      <path
        d="M-10 120 C 60 60, 110 170, 180 110 S 290 50, 340 105"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.45"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="10 18"
        className="motion-safe:animate-[nf-flow_1.8s_linear_infinite]"
      />
      {[
        [452, 112, 7],
        [478, 98, 5.5],
        [500, 116, 4.5],
        [520, 92, 3.5],
        [538, 108, 2.5],
      ].map(([cx, cy, r], i) => (
        <circle
          key={cx}
          cx={cx}
          cy={cy}
          r={r}
          fill="#00b4d8"
          fillOpacity={0.9 - i * 0.15}
          className="motion-safe:animate-[float_4s_ease-in-out_infinite]"
          style={{ animationDelay: `${i * -0.6}s` }}
        />
      ))}
      <style>{`@keyframes nf-draw{to{stroke-dashoffset:0}}@keyframes nf-flow{to{stroke-dashoffset:-56}}`}</style>
    </svg>
  );
}

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <PublicShell>
      <section aria-labelledby="nf-title" className="relative isolate overflow-hidden">
        <Backdrop />
        <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-4 pt-12 pb-24 text-center sm:pt-20">
          <p className="money bg-brand-gradient bg-clip-text text-[96px] leading-none font-extrabold tracking-[-0.06em] text-transparent sm:text-[140px]">
            404
          </p>
          <LostRiver />
          <h1 id="nf-title" className="mt-6 font-display text-4xl font-extrabold tracking-[-0.04em] text-fg sm:text-5xl">
            {t("El río se ha salido de su cauce", "The river has burst its banks")}
          </h1>
          <p className="mt-4 max-w-lg text-lg leading-relaxed text-fg-muted">
            {t("La página que buscas no existe o ha cambiado de sitio. Tus datos siguen donde los dejaste; solo hay que volver a la corriente.", "The page you're looking for doesn't exist or has moved. Your data is right where you left it; you just need to get back into the flow.")}
          </p>
          <div className="mt-8 flex w-full flex-col justify-center gap-3 min-[420px]:w-auto min-[420px]:flex-row">
            <Link href={routes.home} className={buttonClasses({ size: "lg" })}>
              {t("Volver al inicio", "Back to home")}
            </Link>
            <Link href={routes.app} className={buttonClasses({ size: "lg", variant: "secondary" })}>
              {t("Abrir la app", "Open the app")}
            </Link>
          </div>
          <p className="mt-6 text-[15px] text-fg-muted">
            {t("¿Tienes una duda?", "Got a question?")}{" "}
            <Link href={`${routes.home}#${sectionIds.faq}`} className="font-medium text-brand-fg underline underline-offset-4">
              {t("Consulta las preguntas frecuentes", "See the frequently asked questions")}
            </Link>
          </p>
        </div>
      </section>
    </PublicShell>
  );
}
