"use client";

import { useId, useState } from "react";
import { useRouter } from "@/components/host/navigation";
import { Coins, Ellipsis, Pencil, Trash2 } from "lucide-react";
import { useAction, useAllows } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { Button, ConfirmDialog, IconButton, IconTile, Menu, Sheet, toast } from "@/components/ui";
import type { AccountOption } from "@/features/accounts/calc";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { deletePaymentAction, updatePaymentAction } from "../../actions";
import type { PaymentView } from "../calc";
import { PaymentForm, type PayingAsset } from "./payment-form";

/** Filas que se pintan de entrada; el resto, al pedirlas. */
const PAGE = 50;

/** Lista de cobros con su alta, corrección y borrado. El botón de alta lo pone la pantalla (`adding`). */
export function Payments({
  payments,
  assets,
  accounts,
  adding,
  onAddingChange,
  showAsset = false,
}: {
  payments: readonly PaymentView[];
  assets: readonly PayingAsset[];
  accounts: readonly AccountOption[];
  adding: boolean;
  onAddingChange: (adding: boolean) => void;
  showAsset?: boolean;
}) {
  const deletePayment = useAction(deletePaymentAction);
  const allows = useAllows();
  const { t, locale } = useI18n();
  const router = useRouter();
  const formId = useId();
  const [editing, setEditing] = useState<PaymentView | null>(null);
  const [toDelete, setToDelete] = useState<PaymentView | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const names = new Map(assets.map((a) => [a.id, a.name]));

  const close = () => {
    onAddingChange(false);
    setEditing(null);
  };

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    const res = await deletePayment(toDelete.id);
    setDeleting(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setToDelete(null);
    toast.success(t("Cobro borrado", "Payment deleted"));
    router.refresh();
  }

  return (
    <>
      {payments.length > 0 && (
        <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
          {payments.slice(0, shown).map((p) => {
            const taxes = p.originTaxCents + p.spainTaxCents;
            const type = p.type === "dividend" ? t("Dividendo", "Dividend") : t("Intereses", "Interest");
            const day = formatDate(p.date, "medium", locale);
            return (
              <li key={p.id} className="flex min-h-[64px] items-center gap-3 py-2.5 pl-4 pr-2">
                <IconTile icon={<Coins />} color="var(--brand-500)" size="sm" shape="circle" className="max-[359px]:hidden" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-medium leading-snug text-fg">{showAsset ? (names.get(p.assetId) ?? type) : type}</p>
                  <p className="break-words text-sm text-fg-muted">
                    {showAsset ? `${type} · ` : ""}
                    {day}
                    {taxes > 0 ? ` · ${t("retenido", "withheld")} ${formatMoney(taxes, p.currency, { locale })}` : ""}
                  </p>
                </div>
                <span className="money shrink-0 text-[15px] font-semibold text-fg">{formatMoney(p.netCents, p.currency, { signed: true, locale })}</span>
                <Menu
                  label={t("Opciones del cobro", "Payment options")}
                  trigger={(props) => (
                    <IconButton {...props} aria-label={t(`Opciones del cobro del ${day}`, `Options for the payment on ${day}`)}>
                      <Ellipsis />
                    </IconButton>
                  )}
                  items={[
                    { label: t("Editar", "Edit"), icon: <Pencil />, onSelect: () => allows(updatePaymentAction) && setEditing(p) },
                    { label: t("Borrar", "Delete"), icon: <Trash2 />, tone: "danger", onSelect: () => allows(deletePaymentAction) && setToDelete(p) },
                  ]}
                />
              </li>
            );
          })}
        </ul>
      )}
      {payments.length > shown && (
        <Button variant="secondary" onClick={() => setShown((n) => n + PAGE)} className="self-center">
          {t("Ver más cobros", "Show more payments")}
        </Button>
      )}

      <Sheet
        open={adding || editing !== null}
        onClose={() => !submitting && close()}
        title={editing ? t("Editar cobro", "Edit payment") : t("Apuntar cobro", "Record payment")}
        description={assets.length === 1 ? assets[0].name : t("Dividendos e intereses que ya has recibido.", "Dividends and interest you’ve already received.")}
        footer={
          <Button type="submit" form={formId} fullWidth loading={submitting}>
            {editing ? t("Guardar cambios", "Save changes") : t("Guardar cobro", "Save payment")}
          </Button>
        }
      >
        {(adding || editing) && (
          <PaymentForm
            key={editing?.id ?? "new"}
            formId={formId}
            assets={assets}
            accounts={accounts}
            editing={editing}
            onSubmittingChange={setSubmitting}
            onDone={() => {
              close();
              router.refresh();
            }}
          />
        )}
      </Sheet>

      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={() => void confirmDelete()}
        loading={deleting}
        title={t("¿Borrar este cobro?", "Delete this payment?")}
        description={
          toDelete?.receivedCents != null
            ? t("También se borrará el ingreso que creó en tu cuenta.", "The income it added to your account will be deleted too.")
            : t("Dejará de contar en la rentabilidad de la inversión.", "It will no longer count towards the investment’s return.")
        }
        confirmLabel={t("Borrar cobro", "Delete payment")}
      />
    </>
  );
}
