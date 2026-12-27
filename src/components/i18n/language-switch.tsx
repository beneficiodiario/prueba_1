"use client";

import { useOptimistic, useTransition } from "react";
import { useAction } from "@/components/host/host";
import { SegmentedControl, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Lang } from "@/lib/i18n";
import { setLanguageAction } from "./actions";
import { useI18n } from "./provider";

function useLanguageChange() {
  const { lang, t } = useI18n();
  const setLanguage = useAction(setLanguageAction);
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(lang);

  function change(next: Lang) {
    if (next === shown || pending) return;
    startTransition(async () => {
      setShown(next);
      const result = await setLanguage({ lang: next }).catch(() => null);
      if (!result?.ok) {
        toast.error(t("No hemos podido cambiar el idioma. Inténtalo de nuevo.", "We couldn't change the language. Please try again."));
      }
    });
  }
  return { lang: shown, change, pending };
}

const OPTIONS = [
  { value: "es" as const, label: "Español" },
  { value: "en" as const, label: "English" },
];

/** Selector con los dos nombres completos: registro y Ajustes. */
export function LanguageControl({ className, fullWidth }: { className?: string; fullWidth?: boolean }) {
  const { lang, change } = useLanguageChange();
  return (
    <SegmentedControl<Lang>
      ariaLabel="Idioma / Language"
      options={OPTIONS}
      value={lang}
      onChange={change}
      fullWidth={fullWidth}
      className={className}
    />
  );
}

/** Interruptor compacto ES/EN para las cabeceras, junto al del tema. */
export function LanguageToggle({ className }: { className?: string }) {
  const { lang, change, pending } = useLanguageChange();
  // En el idioma al que se cambia: lo entiende quien no entiende el actual.
  const label = lang === "es" ? "Switch to English" : "Cambiar a español";
  return (
    <button
      type="button"
      lang={lang === "es" ? "en" : "es"}
      onClick={() => change(lang === "es" ? "en" : "es")}
      aria-label={label}
      aria-busy={pending || undefined}
      title={label}
      className={cn("group inline-flex h-11 shrink-0 items-center justify-center rounded-pill px-1", className)}
    >
      <span
        aria-hidden
        className="relative inline-flex h-8 items-center rounded-pill bg-surface-sunken p-0.5 text-xs font-bold transition-transform duration-200 group-active:scale-95"
      >
        <span
          className={cn(
            "absolute inset-y-0.5 left-0.5 w-7 rounded-pill bg-surface shadow-e1 transition-transform duration-300 ease-out-expo motion-reduce:transition-none",
            lang === "en" && "translate-x-7",
          )}
        />
        {(["es", "en"] as const).map((code) => (
          <span
            key={code}
            className={cn("relative w-7 text-center transition-colors duration-200", lang === code ? "text-fg" : "text-fg-muted")}
          >
            {code.toUpperCase()}
          </span>
        ))}
      </span>
    </button>
  );
}
