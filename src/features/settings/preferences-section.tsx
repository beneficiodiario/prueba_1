"use client";

import { useId, useState, useTransition } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { ListGroup, SegmentedControl, Select, toast } from "@/components/ui";
import { useTheme, type ThemePreference } from "@/components/shell/theme";
import { SUPPORTED_CURRENCIES } from "@/lib/money";
import { updateBaseCurrencyAction } from "./actions";

const THEME_OPTIONS = [
  { value: "light" as const, label: "Claro", icon: <Sun aria-hidden /> },
  { value: "dark" as const, label: "Oscuro", icon: <Moon aria-hidden /> },
  { value: "system" as const, label: "Sistema", icon: <Monitor aria-hidden /> },
];

export function PreferencesSection({ baseCurrency }: { baseCurrency: string }) {
  const { preference, setTheme } = useTheme();
  const [currency, setCurrency] = useState(baseCurrency);
  const [pending, startTransition] = useTransition();
  const currencyId = useId();
  const currencyHintId = useId();
  const themeLabelId = useId();

  function changeCurrency(next: string) {
    const previous = currency;
    setCurrency(next);
    startTransition(async () => {
      const result = await updateBaseCurrencyAction({ baseCurrency: next });
      if (result.ok) {
        const name = SUPPORTED_CURRENCIES.find((c) => c.code === result.data.baseCurrency)?.name ?? next;
        toast.success(`Moneda principal: ${name}`);
      } else {
        setCurrency(previous);
        toast.error(result.error);
      }
    });
  }

  return (
    <section aria-labelledby="ajustes-preferencias" className="flex flex-col gap-3">
      <h2 id="ajustes-preferencias" className="px-1 text-sm font-semibold text-fg-muted">
        Preferencias
      </h2>
      <ListGroup>
        <div className="flex flex-col gap-3 px-4 py-4">
          <div>
            <label htmlFor={currencyId} className="text-[15px] font-medium text-fg">
              Moneda principal
            </label>
            <p id={currencyHintId} className="mt-0.5 text-sm text-fg-muted">
              Los totales, el patrimonio y los gráficos se muestran en esta moneda. Cada movimiento conserva la suya.
            </p>
          </div>
          <Select
            id={currencyId}
            aria-describedby={currencyHintId}
            value={currency}
            disabled={pending}
            aria-busy={pending || undefined}
            onChange={(e) => changeCurrency(e.target.value)}
          >
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name} ({c.code})
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p id={themeLabelId} className="text-[15px] font-medium text-fg">
              Tema
            </p>
            <p className="mt-0.5 text-sm text-fg-muted">Se guarda en este dispositivo.</p>
          </div>
          <SegmentedControl<ThemePreference>
            ariaLabel="Tema de la aplicación"
            options={THEME_OPTIONS}
            value={preference}
            onChange={setTheme}
            fullWidth
            className="sm:w-auto"
          />
        </div>
      </ListGroup>
    </section>
  );
}
