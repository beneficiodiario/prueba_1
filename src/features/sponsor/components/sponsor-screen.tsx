"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Sheet, buttonClasses } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { routes } from "@/lib/site";
import { claimSponsorAction } from "../actions";
import { SPONSOR_START_DATE, type Sponsor, type SponsorTurn } from "../catalog";

/** Espera tras abrir o cambiar de pantalla: deja que se pinte y que se abra lo que tenga que abrirse. */
const DELAY_MS = 1200;
/** Sin anuncio que enseñar no se vuelve a preguntar al servidor hasta pasado este rato. */
const RETRY_MS = 5 * 60 * 1000;
const SHOWN_MS = 60 * 60 * 1000;

/** Pantallas donde hay algo a medias: un ticket, una invitación. */
const QUIET_ROUTES = [routes.scan, routes.acceptAccountInvite];

/** Nunca encima de otra hoja abierta, de alguien escribiendo ni con la app en segundo plano. */
function isBusy(): boolean {
  if (document.visibilityState !== "visible") return true;
  if (document.querySelector('[role="dialog"]')) return true;
  return document.activeElement?.matches("input, textarea, select, [contenteditable]") ?? false;
}

/**
 * Anuncio a pantalla: al abrir la app, al volver a ella o al cambiar de sección, como mucho uno
 * por hora (lo decide el servidor, ver `claimSponsor`). Se cierra en cualquier momento. Antes de la
 * fecha de inicio enseña una vez el aviso de que habrá anuncios.
 */
export function SponsorScreen() {
  const pathname = usePathname();
  const [turn, setTurn] = useState<SponsorTurn | null>(null);
  const [open, setOpen] = useState(false);
  const nextAt = useRef(0);

  useEffect(() => {
    if (QUIET_ROUTES.some((route) => pathname.startsWith(route))) return;
    let timer = 0;
    let cancelled = false;

    const tryShow = async () => {
      if (Date.now() < nextAt.current || isBusy()) return;
      nextAt.current = Date.now() + RETRY_MS;
      // Sin red no hay anuncio: no es un error que haya que contar.
      const result = await claimSponsorAction().catch(() => null);
      if (!result?.ok || !result.data) return;
      nextAt.current = Date.now() + SHOWN_MS;
      if (cancelled || isBusy()) return;
      setTurn(result.data);
      setOpen(true);
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(tryShow, DELAY_MS);
    };

    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [pathname]);

  if (!turn) return null;
  const close = () => setOpen(false);
  return turn.kind === "ad" ? <AdSheet sponsor={turn.sponsor} open={open} onClose={close} /> : <NoticeSheet open={open} onClose={close} />;
}

interface TurnSheetProps {
  open: boolean;
  onClose: () => void;
}

function NoticeSheet({ open, onClose }: TurnSheetProps) {
  const { t, locale } = useI18n();
  const start = formatDate(SPONSOR_START_DATE, "long", locale);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("Velora tendrá anuncios", "Velora will show ads")}
      footer={
        <Button fullWidth onClick={onClose} data-autofocus="">
          {t("Entendido", "Got it")}
        </Button>
      }
    >
      <p className="text-[15px] leading-relaxed text-fg">
        {t(
          `A partir del ${start}, verás un anuncio al abrir la app, como mucho uno cada hora. Podrás cerrarlo en el momento.`,
          `From ${start}, you will see an ad when you open the app, one per hour at most. You can close it straight away.`,
        )}
      </p>
      <p className="mt-3 text-[15px] leading-relaxed text-fg">
        {t(
          "Velora sigue siendo gratis. No usamos tus datos para elegir los anuncios ni se los damos a los anunciantes.",
          "Velora is still free. We don’t use your data to choose the ads, and we don’t give it to advertisers.",
        )}
      </p>
      <p className="mt-3 text-sm text-fg-muted">
        {t("Hemos actualizado los", "We have updated the")}{" "}
        <Link href={routes.legal.terms} onClick={onClose} className="font-medium text-brand-fg underline underline-offset-2">
          {t("Términos y condiciones", "Terms and conditions")}
        </Link>
        .
      </p>
    </Sheet>
  );
}

function AdSheet({ sponsor, open, onClose }: TurnSheetProps & { sponsor: Sponsor }) {
  const { t, lang } = useI18n();
  const texts = sponsor.texts[lang];
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={texts.title}
      description={
        <span className="flex items-center gap-2">
          <Badge size="sm">{t("Publicidad", "Ad")}</Badge>
          {sponsor.advertiser}
        </span>
      }
      footer={
        <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
          <Button variant="secondary" onClick={onClose} data-autofocus="">
            {t("Seguir en Velora", "Continue to Velora")}
          </Button>
          <a href={sponsor.url} target="_blank" rel="sponsored noopener noreferrer" onClick={onClose} className={buttonClasses()}>
            {texts.cta}
            <ExternalLink aria-hidden />
          </a>
        </div>
      }
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- imagen local ya comprimida */}
      <img src={sponsor.image} alt="" width={1200} height={630} className="aspect-[1200/630] w-full rounded-card bg-surface-sunken object-cover" />
      <p className="mt-4 text-[15px] leading-relaxed text-fg">{texts.text}</p>
      {texts.notice && <p className="mt-3 rounded-card bg-surface-sunken p-3 text-sm text-fg">{texts.notice}</p>}
      <p className="mt-3 text-xs text-fg-subtle">
        {t("Los anuncios ayudan a que Velora siga siendo gratis. No usamos tus datos para elegirlos.", "Ads help keep Velora free. We don’t use your data to choose them.")}
      </p>
    </Sheet>
  );
}
