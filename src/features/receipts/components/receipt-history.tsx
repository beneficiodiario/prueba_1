"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ReceiptText, Sparkles, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, ConfirmDialog, EmptyState, IconButton, toast } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";
import type { ReceiptListItem } from "../server/service";

interface ReceiptHistoryProps {
  items: ReceiptListItem[];
}

/** Tickets recientes: miniatura, comercio, fecha, importe y estado; enlazan a su gasto. */
export function ReceiptHistory({ items }: ReceiptHistoryProps) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const visible = items.filter((i) => !hidden.has(i.id));

  const remove = async () => {
    if (!confirmId) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/receipts/${encodeURIComponent(confirmId)}`, { method: "DELETE" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? t("No hemos podido borrar el ticket.", "We couldn’t delete the receipt."));
      }
      setHidden((prev) => new Set(prev).add(confirmId));
      toast.success(t("Ticket borrado", "Receipt deleted"), { description: t("El gasto se mantiene en tus movimientos.", "The expense stays in your transactions.") });
      setConfirmId(null);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("No hemos podido borrar el ticket.", "We couldn’t delete the receipt."));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section aria-labelledby="receipts-history" className="mt-10">
      <h2 id="receipts-history" className="mb-3 px-1 font-display text-xl font-bold tracking-[-0.02em] text-fg">
        {t("Tickets recientes", "Recent receipts")}
      </h2>
      {visible.length === 0 ? (
        <EmptyState
          icon={<ReceiptText aria-hidden />}
          title={t("Aún no has escaneado tickets", "You haven’t scanned any receipts yet")}
          description={t(
            "Haz una foto a tu próximo ticket y el gasto se rellenará solo.",
            "Take a photo of your next receipt and the expense will fill itself in.",
          )}
        />
      ) : (
        <ul className="overflow-hidden rounded-card border border-line bg-surface shadow-e1">
          {visible.map((item) => {
            const href = item.transactionId ? `${routes.transactions}?editar=${encodeURIComponent(item.transactionId)}` : null;
            const title = item.merchant || t("Ticket sin comercio", "Receipt with no merchant");
            const subtitle = item.date ? formatDate(item.date, "medium", locale) : new Date(item.createdAt).toLocaleDateString(locale);
            const body = (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element -- imagen privada servida por nuestra API con control de acceso. */}
                <img
                  src={`/api/receipts/${encodeURIComponent(item.id)}/image`}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="h-14 w-11 shrink-0 rounded-xl bg-surface-sunken object-cover"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium text-fg">{title}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-sm text-fg-muted">
                    {subtitle}
                    {item.engine === "claude" && <Sparkles aria-label={t("Leído con IA", "Read with AI")} className="size-3.5 text-brand-fg" />}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  {item.amountCents !== null && (
                    <span className="money text-[15px] font-bold text-fg">{formatMoney(item.amountCents, item.currency ?? "EUR", { locale })}</span>
                  )}
                  {item.status === "confirmed" && item.transactionId ? (
                    <Badge tone="success" size="sm">{t("Guardado", "Saved")}</Badge>
                  ) : (
                    <Badge tone="warning" size="sm">{t("Sin gasto", "No expense")}</Badge>
                  )}
                </span>
              </>
            );
            return (
              <li key={item.id} className="flex items-center border-b border-line last:border-b-0">
                {href ? (
                  <Link
                    href={href}
                    className="flex min-h-[72px] min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 pr-2 transition-colors hover:bg-surface-sunken/70 active:bg-surface-sunken"
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="flex min-h-[72px] min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 pr-2">{body}</div>
                )}
                <IconButton aria-label={t(`Borrar el ticket de ${title}`, `Delete receipt: ${title}`)} onClick={() => setConfirmId(item.id)} className="mr-2 text-fg-subtle hover:text-danger-fg">
                  <Trash2 aria-hidden />
                </IconButton>
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog
        open={confirmId !== null}
        onClose={() => setConfirmId(null)}
        onConfirm={remove}
        loading={deleting}
        title={t("¿Borrar este ticket?", "Delete this receipt?")}
        description={t(
          "Se borrará la foto. El gasto seguirá en tus movimientos, sin el ticket adjunto.",
          "The photo will be deleted. The expense will stay in your transactions, without the receipt attached.",
        )}
        confirmLabel={t("Borrar ticket", "Delete receipt")}
      />
    </section>
  );
}
