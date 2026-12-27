"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "@/components/host/navigation";
import { Check, Minus, Tags, X } from "lucide-react";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { Button, IconButton, Sheet, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { tagTransactionsAction } from "../actions";
import type { TagOption } from "../types";
import { NewTagField } from "./new-tag-field";
import { TagDot } from "./tag-dot";

interface SelectedTransaction {
  id: string;
  tagIds: readonly string[];
}

export interface SelectionBarProps {
  selected: readonly SelectedTransaction[];
  /** Movimientos a la vista. */
  total: number;
  tags: readonly TagOption[];
  onSelectAll: () => void;
  onClear: () => void;
  /** Sale del modo de selección. */
  onExit: () => void;
}

/** Barra del modo de selección: cuántos movimientos hay elegidos y qué se hace con ellos. */
export function SelectionBar({ selected, total, tags, onSelectAll, onClear, onExit }: SelectionBarProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const count = selected.length;
  const allSelected = count > 0 && count === total;

  return (
    <>
      <div
        role="toolbar"
        aria-label={t("Movimientos seleccionados", "Selected transactions")}
        className="glass sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+52px)] z-20 -mx-2 flex items-center gap-1 rounded-[26px] p-2 shadow-e3 lg:bottom-6 lg:mx-0"
      >
        <IconButton aria-label={t("Salir de la selección", "Exit selection")} onClick={onExit}>
          <X />
        </IconButton>
        <span aria-live="polite" className="min-w-0 flex-1 truncate text-sm font-semibold text-fg">
          {count} {count === 1 ? t("elegido", "selected") : t("elegidos", "selected")}
        </span>
        <Button variant="ghost" size="sm" onClick={allSelected ? onClear : onSelectAll} className="px-3">
          {allSelected ? t("Ninguno", "None") : t("Todos", "All")}
        </Button>
        <Button
          size="sm"
          leftIcon={<Tags />}
          disabled={count === 0}
          onClick={() => {
            setSession((s) => s + 1);
            setOpen(true);
          }}
        >
          {t("Etiquetar", "Tag")}
        </Button>
      </div>
      <BulkTagSheet key={session} open={open} onClose={() => setOpen(false)} onSaved={onExit} selected={selected} tags={tags} />
    </>
  );
}

type Coverage = "all" | "some" | "none";

function BulkTagSheet({
  open,
  onClose,
  onSaved,
  selected,
  tags,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  selected: readonly SelectedTransaction[];
  tags: readonly TagOption[];
}) {
  const tagTransactions = useAction(tagTransactionsAction);
  const { t } = useI18n();
  const router = useRouter();
  const titleId = useId();
  const [created, setCreated] = useState<TagOption[]>([]);
  /** Lo que se ha cambiado aquí: true = ponerla a todos, false = quitársela a todos. */
  const [changes, setChanges] = useState<Record<string, boolean>>({});
  const [pending, startTransition] = useTransition();
  const all = [...tags, ...created.filter((c) => !tags.some((tag) => tag.id === c.id))];
  const count = selected.length;

  const coverage = (id: string): Coverage => {
    if (id in changes) return changes[id] ? "all" : "none";
    const having = selected.filter((tx) => tx.tagIds.includes(id)).length;
    return having === 0 ? "none" : having === count ? "all" : "some";
  };

  function save() {
    const entries = Object.entries(changes);
    startTransition(async () => {
      const result = await tagTransactions({
        ids: selected.map((tx) => tx.id),
        add: entries.filter(([, on]) => on).map(([id]) => id),
        remove: entries.filter(([, on]) => !on).map(([id]) => id),
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const { changed, full } = result.data;
      toast.success(
        changed === 0
          ? t("Ya estaban así", "Nothing to change")
          : t(`${changed} ${changed === 1 ? "movimiento actualizado" : "movimientos actualizados"}`, `${changed} ${changed === 1 ? "transaction" : "transactions"} updated`),
        full > 0
          ? { description: t(`En ${full} no cabían más etiquetas.`, `${full} had no room for more tags.`) }
          : undefined,
      );
      onClose();
      onSaved();
      router.refresh();
    });
  }

  return (
    <Sheet
      open={open}
      onClose={pending ? () => {} : onClose}
      title={t("Etiquetar movimientos", "Tag transactions")}
      description={t(
        `Marca las etiquetas que quieres para ${count === 1 ? "el movimiento elegido" : `los ${count} elegidos`}.`,
        `Tick the tags you want on the ${count === 1 ? "selected transaction" : `${count} selected transactions`}.`,
      )}
      footer={
        <Button size="lg" fullWidth loading={pending} disabled={Object.keys(changes).length === 0} onClick={save}>
          {t("Guardar", "Save")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {all.length > 0 && (
          <ul className="flex flex-col gap-0.5">
            {all.map((tag) => {
              const state = coverage(tag.id);
              return (
                <li key={tag.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={state === "some" ? "mixed" : state === "all"}
                    onClick={() => setChanges((prev) => ({ ...prev, [tag.id]: state !== "all" }))}
                    className="flex min-h-12 w-full items-center gap-3 rounded-btn px-2 text-left transition-colors hover:bg-surface-sunken"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "grid size-[22px] shrink-0 place-items-center rounded-[8px] border-2 [&_svg]:size-4",
                        state === "none" ? "border-fg-subtle bg-surface" : "border-brand-600 bg-brand-600 text-white",
                      )}
                    >
                      {state === "all" ? <Check strokeWidth={3} /> : state === "some" ? <Minus strokeWidth={3} /> : null}
                    </span>
                    <TagDot color={tag.color} />
                    <span className="min-w-0 flex-1 truncate text-[15px] text-fg">{tag.name}</span>
                    {state === "some" && <span className="shrink-0 text-sm text-fg-subtle">{t("en algunos", "on some")}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex flex-col gap-2">
          <h3 id={titleId} className="text-sm font-medium text-fg">
            {t("Nueva etiqueta", "New tag")}
          </h3>
          <NewTagField
            onCreated={(tag) => {
              setCreated((prev) => [...prev, tag]);
              setChanges((prev) => ({ ...prev, [tag.id]: true }));
            }}
          />
        </div>
      </div>
    </Sheet>
  );
}
