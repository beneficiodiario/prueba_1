"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, ConfirmDialog, Field, FieldError, Input, Select, Sheet, toast } from "@/components/ui";
import { CHART_COLORS } from "@/components/charts/palette";
import { ColorSwatches } from "@/features/transactions/components/color-swatches";
import type { ActionResult } from "@/lib/result";
import { createTagAction, deleteTagAction, mergeTagAction, updateTagAction } from "../actions";
import type { TagOption } from "../types";

/** Crear, renombrar, cambiar de color, juntar o borrar una etiqueta. Con una `key` distinta en cada apertura. */
export function TagSheet({
  open,
  onClose,
  tag,
  tags,
  usage,
}: {
  open: boolean;
  onClose: () => void;
  /** Etiqueta a cambiar. Si falta, se crea una nueva. */
  tag: TagOption | null;
  tags: readonly TagOption[];
  /** Movimientos que la llevan. */
  usage: number;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const formId = useId();
  const [name, setName] = useState(tag?.name ?? "");
  const [color, setColor] = useState(tag?.color ?? CHART_COLORS[tags.length % CHART_COLORS.length]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const [intoId, setIntoId] = useState("");
  const [confirm, setConfirm] = useState<"delete" | "merge" | null>(null);
  const [removing, setRemoving] = useState(false);
  const others = tags.filter((x) => x.id !== tag?.id);
  const into = others.find((x) => x.id === intoId);
  const movements = (n: number) => t(`${n} ${n === 1 ? "movimiento" : "movimientos"}`, `${n} ${n === 1 ? "transaction" : "transactions"}`);

  function submit() {
    if (!name.trim()) {
      setErrors({ name: t("Ponle un nombre.", "Give it a name.") });
      return;
    }
    startTransition(async () => {
      const result = tag ? await updateTagAction({ id: tag.id, name, color }) : await createTagAction({ name, color });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success(tag ? t("Etiqueta guardada", "Tag saved") : t("Etiqueta creada", "Tag created"), { description: result.data.name });
      onClose();
      router.refresh();
    });
  }

  async function finish(action: Promise<ActionResult<{ changed: number }>>, message: string) {
    setRemoving(true);
    const result = await action;
    setRemoving(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setConfirm(null);
    onClose();
    router.refresh();
    toast.success(message);
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={pending ? () => {} : onClose}
        title={tag ? t("Editar etiqueta", "Edit tag") : t("Nueva etiqueta", "New tag")}
        footer={
          <Button type="submit" form={formId} size="lg" fullWidth loading={pending}>
            {tag ? t("Guardar cambios", "Save changes") : t("Crear etiqueta", "Create tag")}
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
              onChange={(e) => {
                setName(e.target.value);
                setErrors({});
              }}
              maxLength={30}
              autoComplete="off"
              placeholder={t("Ej.: Vacaciones", "E.g. Holidays")}
              data-autofocus={tag ? undefined : ""}
            />
          </Field>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium text-fg">{t("Color", "Colour")}</legend>
            <ColorSwatches value={color} onChange={setColor} />
            {errors.color && <FieldError>{errors.color}</FieldError>}
          </fieldset>

          {tag && others.length > 0 && (
            <div className="flex flex-col gap-3 rounded-card bg-surface-sunken/60 p-4">
              <Field label={t("Juntarla con otra", "Merge into another")} hint={t("Sus movimientos y reglas pasan a la otra y esta desaparece.", "Its transactions and rules move to the other one and this tag goes away.")}>
                <Select value={intoId} onChange={(e) => setIntoId(e.target.value)} className="bg-surface">
                  <option value="">{t("Elige una etiqueta", "Choose a tag")}</option>
                  {others.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button variant="secondary" size="sm" disabled={!into} onClick={() => setConfirm("merge")}>
                {t("Juntar", "Merge")}
              </Button>
            </div>
          )}

          {tag && (
            <Button variant="ghost-danger" size="sm" leftIcon={<Trash2 />} onClick={() => setConfirm("delete")} className="self-center">
              {t("Eliminar etiqueta", "Delete tag")}
            </Button>
          )}
        </form>
      </Sheet>

      {tag && (
        <>
          <ConfirmDialog
            open={confirm === "delete"}
            onClose={() => setConfirm(null)}
            onConfirm={() => void finish(deleteTagAction(tag.id), t("Etiqueta eliminada", "Tag deleted"))}
            loading={removing}
            title={t(`¿Eliminar «${tag.name}»?`, `Delete “${tag.name}”?`)}
            description={
              usage > 0
                ? t(`Se quitará de ${movements(usage)}, que no se borran. No se puede deshacer.`, `It will be removed from ${movements(usage)}, which won't be deleted. This can't be undone.`)
                : t("Ningún movimiento la lleva. No se puede deshacer.", "No transactions use it. This can't be undone.")
            }
            confirmLabel={t("Eliminar", "Delete")}
          />
          <ConfirmDialog
            open={confirm === "merge" && into !== undefined}
            onClose={() => setConfirm(null)}
            onConfirm={() => void finish(mergeTagAction({ id: tag.id, intoId }), t("Etiquetas juntadas", "Tags merged"))}
            loading={removing}
            tone="brand"
            title={t(`¿Juntar «${tag.name}» con «${into?.name ?? ""}»?`, `Merge “${tag.name}” into “${into?.name ?? ""}”?`)}
            description={t(`${movements(usage)} pasarán a «${into?.name ?? ""}» y «${tag.name}» desaparecerá. No se puede deshacer.`, `${movements(usage)} will move to “${into?.name ?? ""}” and “${tag.name}” will go away. This can't be undone.`)}
            confirmLabel={t("Juntar", "Merge")}
          />
        </>
      )}
    </>
  );
}
