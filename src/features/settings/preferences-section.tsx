"use client";

import { useId, useState, useTransition } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { LanguageControl } from "@/components/i18n/language-switch";
import { useI18n } from "@/components/i18n/provider";
import { ListGroup, SegmentedControl, Select, toast } from "@/components/ui";
import { useTheme, type ThemePreference } from "@/components/shell/theme";
import { SUPPORTED_CURRENCIES, currencyName } from "@/lib/money";
import { updateBaseCurrencyAction } from "./actions";

export function PreferencesSection({ baseCurrency }: { baseCurrency: string }) {
  const { t, lang } = useI18n();
  const { preference, setTheme } = useTheme();
  const [currency, setCurrency] = useState(baseCurrency);
  const [pending, startTransition] = useTransition();
  const currencyId = useId();
  const currencyHintId = useId();
  const themeOptions = [
    { value: "light" as const, label: t("Claro", "Light"), icon: <Sun aria-hidden /> },
    { value: "dark" as const, label: t("Oscuro", "Dark"), icon: <Moon aria-hidden /> },
    { value: "system" as const, label: t("Sistema", "System"), icon: <Monitor aria-hidden /> },
  ];

  function changeCurrency(next: string) {
    const previous = currency;
    setCurrency(next);
    startTransition(async () => {
      const result = await updateBaseCurrencyAction({ baseCurrency: next });
      if (result.ok) {
        toast.success(`${t("Moneda principal", "Main currency")}: ${currencyName(result.data.baseCurrency, lang)}`);
      } else {
        setCurrency(previous);
        toast.error(result.error);
      }
    });
  }

  return (
    <section aria-labelledby="ajustes-preferencias" className="flex flex-col gap-3">
      <h2 id="ajustes-preferencias" className="px-1 text-sm font-semibold text-fg-muted">
        {t("Preferencias", "Preferences")}
      </h2>
      <ListGroup>
        <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[15px] font-medium text-fg">{t("Idioma", "Language")}</p>
            <p className="mt-0.5 text-sm text-fg-muted">
              {t("También el de los correos que te enviamos.", "Also used for the emails we send you.")}
            </p>
          </div>
          <LanguageControl fullWidth className="sm:w-auto" />
        </div>
        <div className="flex flex-col gap-3 px-4 py-4">
          <div>
            <label htmlFor={currencyId} className="text-[15px] font-medium text-fg">
              {t("Moneda principal", "Main currency")}
            </label>
            <p id={currencyHintId} className="mt-0.5 text-sm text-fg-muted">
              {t(
                "Los totales, el patrimonio y los gráficos se muestran en esta moneda. Cada movimiento conserva la suya.",
                "Totals, net worth and charts are shown in this currency. Each transaction keeps its own.",
              )}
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
                {currencyName(c.code, lang)} ({c.code})
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[15px] font-medium text-fg">{t("Tema", "Theme")}</p>
            <p className="mt-0.5 text-sm text-fg-muted">{t("Se guarda en este dispositivo.", "Saved on this device.")}</p>
          </div>
          <SegmentedControl<ThemePreference>
            ariaLabel={t("Tema de la aplicación", "App theme")}
            options={themeOptions}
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
