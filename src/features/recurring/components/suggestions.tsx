"use client";

import { use, useState } from "react";
import { Plus, Sparkles, X } from "lucide-react";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, IconButton, toast } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { dismissSuggestionAction } from "../actions";
import type { Suggestion } from "../detect";
import { everyLabel } from "../labels";

/** Lo que parece repetirse en Movimientos. No crea nada: abre el formulario ya relleno. */
export function Suggestions({ suggestions, onAdd }: { suggestions: Promise<Suggestion[]>; onAdd: (suggestion: Suggestion) => void }) {
  const dismissSuggestion = useAction(dismissSuggestionAction);
  const { t, locale } = useI18n();
  const found = use(suggestions);
  const [hidden, setHidden] = useState<readonly string[]>([]);
  const visible = found.filter((s) => !hidden.includes(s.key));
  if (visible.length === 0) return null;

  async function dismiss(key: string) {
    setHidden((keys) => [...keys, key]);
    const result = await dismissSuggestion(key);
    if (result.ok) return;
    setHidden((keys) => keys.filter((k) => k !== key));
    toast.error(result.error);
  }

  return (
    <Card padding="none" className="overflow-hidden">
      <h2 className="flex items-center gap-2 px-4 pt-4 text-sm font-semibold text-fg sm:px-5">
        <Sparkles aria-hidden className="size-4 text-brand-fg" />
        {t("Parece que esto se repite", "These look like they repeat")}
      </h2>
      <p className="px-4 pt-1 text-sm text-fg-muted sm:px-5">{t("Lo hemos visto en tus movimientos. Tú decides si añadirlo.", "We spotted them in your transactions. It’s up to you to add them.")}</p>
      <ul className="mt-2 divide-y divide-line/80">
        {visible.map((s) => (
          <li key={s.key} className="flex items-center gap-2 py-2 pl-4 pr-2 sm:pl-5 sm:pr-3">
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium leading-snug text-fg [overflow-wrap:anywhere]">{s.name}</span>
              <span className="mt-0.5 block text-sm text-fg-muted">
                <span className="money">{formatMoney(s.amountCents, s.currency, { locale })}</span> {everyLabel(s.frequency, t)} · {t(`${s.times} veces`, `${s.times} times`)}
              </span>
            </span>
            <Button size="sm" variant="soft" leftIcon={<Plus />} onClick={() => onAdd(s)} aria-label={t(`Añadir ${s.name}`, `Add ${s.name}`)}>
              {t("Añadir", "Add")}
            </Button>
            <IconButton size="sm" onClick={() => void dismiss(s.key)} aria-label={t(`Descartar ${s.name}`, `Dismiss ${s.name}`)}>
              <X />
            </IconButton>
          </li>
        ))}
      </ul>
    </Card>
  );
}
