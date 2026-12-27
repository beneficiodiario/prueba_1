"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "@/components/host/navigation";
import { Trash2 } from "lucide-react";
import { CurrencyOptions } from "@/components/currency-options";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Button, ConfirmDialog, Field, Input, Select, Sheet, toast } from "@/components/ui";
import { todayISO } from "@/lib/dates";
import type { Property, PropertyKind } from "@/lib/db/schema";
import { rescaleCents } from "@/lib/money";
import { routes } from "@/lib/site";
import { deletePropertyAction, savePropertyAction } from "../actions";
import { PROPERTY_KINDS, propertyKind } from "../calc";
import { REGIONS } from "../regions";
import { parsePercentText, percentText } from "./bits";

export interface PropertySheetProps {
  open: boolean;
  onClose: () => void;
  /** Inmueble a editar. Si es null, se crea uno nuevo. */
  property: Property | null;
  baseCurrency: string;
  /** Al crearlo, la ficha ocupa el sitio de esta página en el historial (se llegó con la hoja ya abierta). */
  replaceOnCreate?: boolean;
}

const PLACEHOLDERS: Record<PropertyKind, { es: string; en: string }> = {
  home: { es: "Mi casa", en: "My home" },
  rental: { es: "Piso alquilado", en: "Rented-out flat" },
  second: { es: "Casa de la playa", en: "Beach house" },
  commercial: { es: "Local del centro", en: "City centre unit" },
  garage: { es: "Plaza de garaje", en: "Parking space" },
  land: { es: "Finca", en: "Plot of land" },
};

/** Hoja para crear o editar los datos de un inmueble. Móntala con una `key` nueva en cada apertura. */
export function PropertySheet({ open, onClose, property, baseCurrency, replaceOnCreate = false }: PropertySheetProps) {
  const saveProperty = useAction(savePropertyAction);
  const deleteProperty = useAction(deletePropertyAction);
  const { t, lang } = useI18n();
  const router = useRouter();
  const formId = useId();
  const today = todayISO();
  const [name, setName] = useState(property?.name ?? "");
  const [kind, setKind] = useState<PropertyKind>(property?.kind ?? "home");
  const [region, setRegion] = useState(property?.region ?? "");
  const [currency, setCurrency] = useState(property?.currency ?? baseCurrency);
  const [purchaseCents, setPurchaseCents] = useState<number | null>(property?.purchaseCents ?? null);
  const [purchaseCostsCents, setPurchaseCostsCents] = useState<number | null>(property?.purchaseCostsCents || null);
  const [purchaseDate, setPurchaseDate] = useState(property?.purchaseDate ?? "");
  const [ownership, setOwnership] = useState(percentText(property?.ownershipPercent ?? 100, lang));
  const [currentCents, setCurrentCents] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, startTransition] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const canEstimate = propertyKind(kind).dwelling && currency === "EUR";

  function submit() {
    startTransition(async () => {
      const result = await saveProperty(property?.id ?? null, {
        name,
        kind,
        region: region || null,
        currency,
        purchaseCents,
        purchaseCostsCents: purchaseCostsCents ?? 0,
        purchaseDate,
        ownershipPercent: parsePercentText(ownership),
        currentCents: property ? undefined : currentCents,
      });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success(property ? t("Inmueble actualizado", "Property updated") : t("Inmueble añadido", "Property added"), { description: result.data.name });
      if (property) {
        onClose();
        router.refresh();
      } else {
        // A su ficha: lo siguiente es la hipoteca o el alquiler.
        const href = `${routes.properties}/${encodeURIComponent(result.data.id)}`;
        if (replaceOnCreate) router.replace(href);
        else router.push(href);
      }
    });
  }

  async function remove() {
    if (!property) return;
    setDeleting(true);
    const result = await deleteProperty(property.id);
    setDeleting(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setConfirm(false);
    onClose();
    toast.success(t("Inmueble eliminado", "Property deleted"));
    router.replace(routes.properties);
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={saving ? () => {} : onClose}
        title={property ? t("Editar inmueble", "Edit property") : t("Nuevo inmueble", "New property")}
        footer={
          <Button type="submit" form={formId} size="lg" fullWidth loading={saving}>
            {property ? t("Guardar cambios", "Save changes") : t("Añadir inmueble", "Add property")}
          </Button>
        }
      >
        <form
          id={formId}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex flex-col gap-5"
        >
          <Field label={t("Nombre", "Name")} error={errors.name}>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              autoComplete="off"
              placeholder={`${t("Ej.:", "E.g.")} ${PLACEHOLDERS[kind][lang]}`}
              data-autofocus={property ? undefined : ""}
            />
          </Field>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field label={t("Tipo", "Type")}>
              <Select value={kind} onChange={(e) => setKind(e.target.value as PropertyKind)}>
                {PROPERTY_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label[lang]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label={t("Comunidad autónoma", "Region of Spain")}
              hint={canEstimate ? t("Para estimar cuánto vale hoy. No hace falta la dirección.", "Used to estimate today's value. We don't need the address.") : undefined}
              error={errors.region}
            >
              <Select value={region} onChange={(e) => setRegion(e.target.value)}>
                <option value="">{t("Sin indicar o fuera de España", "Not set or outside Spain")}</option>
                {REGIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label[lang]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("Precio de compra", "Purchase price")} hint={t("Del inmueble entero, sin gastos.", "For the whole property, without costs.")} error={errors.purchaseCents}>
              <AmountInput currency={currency} valueCents={purchaseCents} onChangeCents={setPurchaseCents} />
            </Field>
            <Field label={t("Fecha de compra", "Purchase date")} error={errors.purchaseDate}>
              <Input type="date" value={purchaseDate} max={today} onChange={(e) => setPurchaseDate(e.target.value)} />
            </Field>
            <Field label={t("Gastos de compra (opcional)", "Purchase costs (optional)")} hint={t("Impuestos, notaría, registro…", "Taxes, notary, registry…")} error={errors.purchaseCostsCents}>
              <AmountInput currency={currency} valueCents={purchaseCostsCents} onChangeCents={setPurchaseCostsCents} />
            </Field>
            <Field label={t("Qué parte es tuya (%)", "Your share (%)")} hint={t("100 si es solo tuyo; 50 si es a medias.", "100 if it's all yours; 50 if you own half.")} error={errors.ownershipPercent}>
              <Input inputMode="decimal" autoComplete="off" value={ownership} onChange={(e) => setOwnership(e.target.value)} />
            </Field>
          </div>
          {property ? null : (
            <Field
              label={t("Cuánto crees que vale hoy (opcional)", "What you think it's worth today (optional)")}
              hint={
                canEstimate
                  ? t("Si lo dejas vacío, lo estimamos desde la compra con el índice de precios del INE.", "Leave it empty and we'll estimate it from the purchase using Spain's official house price index.")
                  : t("Si lo dejas vacío, cuenta el precio de compra.", "Leave it empty and the purchase price is used.")
              }
              error={errors.currentCents}
            >
              <AmountInput currency={currency} valueCents={currentCents} onChangeCents={setCurrentCents} />
            </Field>
          )}
          <Field label={t("Moneda", "Currency")} error={errors.currency} hint={property ? t("No se puede cambiar.", "This can't be changed.") : undefined}>
            <Select
              value={currency}
              disabled={Boolean(property)}
              onChange={(e) => {
                const next = e.target.value;
                setCurrency(next);
                setPurchaseCents((cents) => rescaleCents(cents, currency, next));
                setPurchaseCostsCents((cents) => rescaleCents(cents, currency, next));
                setCurrentCents((cents) => rescaleCents(cents, currency, next));
              }}
            >
              <CurrencyOptions current={currency} />
            </Select>
          </Field>

          {property ? (
            <Button variant="ghost-danger" size="sm" leftIcon={<Trash2 />} onClick={() => setConfirm(true)} className="self-center">
              {t("Eliminar inmueble", "Delete property")}
            </Button>
          ) : null}
        </form>
      </Sheet>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={remove}
        loading={deleting}
        title={t("¿Eliminar este inmueble?", "Delete this property?")}
        description={t(
          "Se borran sus valoraciones, su alquiler y la hipoteca que hayas apuntado en él. Lo que tengas en Recurrentes no se toca. No se puede deshacer.",
          "Its valuations, rental details and any mortgage added here will be deleted. Anything in Recurring stays as it is. This can't be undone.",
        )}
        confirmLabel={t("Eliminar", "Delete")}
        tone="danger"
      />
    </>
  );
}
