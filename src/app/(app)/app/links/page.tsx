import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { INTEREST_LINKS } from "@/features/links/catalog";
import { LinksGrid } from "@/features/links/components/links-grid";
import { ShareTile } from "@/features/links/components/share-tile";
import { SlotCard } from "@/features/links/components/slot-card";
import { canSimulate, getSlotView, isLinksAdmin } from "@/features/links/server";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Links de interés", "Useful links") };
}

export default async function LinksPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { t } = await getI18n();
  const user = await requireUser();
  const [slot, sp] = await Promise.all([getSlotView(user.id), searchParams]);
  const payment = typeof sp.pago === "string" ? sp.pago : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("Links de interés", "Useful links")}
        subtitle={t(
          "Bancos, brókers y carteras explicados en un minuto, con sus condiciones y sus riesgos",
          "Banks, brokers and wallets explained in a minute, with their terms and risks",
        )}
        className="pb-0"
      />
      {payment === "ok" && (
        <p role="status" className="rounded-card bg-success/12 px-4 py-3 text-sm font-medium text-success-fg">
          {t(
            "Pago recibido. Tu link aparecerá en unos segundos; si alguien pagó justo antes que tú, te devolvemos el dinero automáticamente.",
            "Payment received. Your link will appear in a few seconds; if someone paid just before you, we’ll refund you automatically.",
          )}
        </p>
      )}
      {payment === "cancelado" && (
        <p role="status" className="rounded-card bg-surface-sunken px-4 py-3 text-sm text-fg-muted">
          {t("Has cancelado el pago. No se ha cobrado nada.", "You cancelled the payment. You haven’t been charged.")}
        </p>
      )}

      <LinksGrid links={INTEREST_LINKS}>
        <ShareTile slot={slot} />
      </LinksGrid>

      <p className="text-xs text-fg-subtle">
        {t(
          "Algunos de estos enlaces son de invitación: si te das de alta con ellos, BeneficioDiario puede recibir una comisión sin coste para ti. Esto no es asesoramiento financiero; revisa siempre las condiciones en la web oficial.",
          "Some of these are referral links: if you sign up with them, BeneficioDiario may earn a commission at no cost to you. This isn’t financial advice; always check the terms on the official website.",
        )}
      </p>

      <SlotCard slot={slot} canSimulate={canSimulate(user.email)} canRemove={slot.mode === "stripe" && isLinksAdmin(user.email)} />
    </div>
  );
}
