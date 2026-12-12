import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { INTEREST_LINKS } from "@/features/links/catalog";
import { LinksGrid } from "@/features/links/components/links-grid";
import { SlotCard } from "@/features/links/components/slot-card";
import { getSlotView, isLinksAdmin } from "@/features/links/server";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Links de interés" };

export default async function LinksPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const [slot, sp] = await Promise.all([getSlotView(user.id), searchParams]);
  const payment = typeof sp.pago === "string" ? sp.pago : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Links de interés"
        subtitle="Bancos, brókers y carteras que usamos y recomendamos, explicados en un minuto"
        className="pb-0"
      />
      {payment === "ok" && (
        <p role="status" className="rounded-card bg-success/12 px-4 py-3 text-sm font-medium text-success-fg">
          Pago recibido. Tu link aparecerá en unos segundos; si alguien pagó justo antes que tú, te devolvemos el dinero automáticamente.
        </p>
      )}
      {payment === "cancelado" && (
        <p role="status" className="rounded-card bg-surface-sunken px-4 py-3 text-sm text-fg-muted">
          Has cancelado el pago. No se ha cobrado nada.
        </p>
      )}

      <LinksGrid links={INTEREST_LINKS} />

      <p className="text-xs text-fg-subtle">
        Algunos de estos enlaces son de invitación: si te das de alta con ellos, BeneficioDiario puede recibir una comisión sin coste para ti.
        Esto no es asesoramiento financiero; revisa siempre las condiciones en la web oficial.
      </p>

      <SlotCard slot={slot} isAdmin={isLinksAdmin(user.email)} />
    </div>
  );
}
