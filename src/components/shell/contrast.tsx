"use client";

import { useId, useSyncExternalStore } from "react";
import { useI18n } from "@/components/i18n/provider";
import { Money, Switch } from "@/components/ui";
import { cn } from "@/lib/cn";

/**
 * Alto contraste: azul y naranja en vez de verde y rojo, y textos y bordes más marcados (globals.css).
 * Solo se guarda en este dispositivo, nunca en la cuenta: diría algo de la vista de cada persona.
 * El script de `src/app/layout.tsx` lo aplica antes del primer pintado.
 */
const STORAGE_KEY = "contrast";
const EVENT = "controldiario:contrast";

const isHigh = () => document.documentElement.dataset.contrast === "high";

function apply(high: boolean): void {
  if (high) document.documentElement.dataset.contrast = "high";
  else delete document.documentElement.dataset.contrast;
}

function setHighContrast(high: boolean): void {
  try {
    if (high) localStorage.setItem(STORAGE_KEY, "high");
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* almacenamiento no disponible: se aplica solo en esta sesión */
  }
  apply(high);
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(callback: () => void): () => void {
  // Cambiado en otra pestaña: aquí todavía no se ha aplicado. Sin clave es que se han borrado todos los datos.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== null && e.key !== STORAGE_KEY) return;
    apply(e.newValue === "high");
    callback();
  };
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", onStorage);
  };
}

/** Interruptor de alto contraste con dos importes de muestra que cambian al momento: Ajustes y registro. */
export function ContrastControl({ className }: { className?: string }) {
  const { t } = useI18n();
  const high = useSyncExternalStore(subscribe, isHigh, () => false);
  const titleId = useId();
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className="min-w-0">
        <p id={titleId} className="text-[15px] font-medium text-fg">
          {t("Alto contraste", "High contrast")}
        </p>
        <p className="mt-0.5 text-sm text-fg-muted">
          {t(
            "Para daltonismo o si te cuesta leer: ingresos en azul, gastos en naranja y textos más marcados. Se guarda en este dispositivo.",
            "For colour blindness or if you find it hard to read: income in blue, expenses in orange and stronger text. Saved on this device.",
          )}
        </p>
        <p aria-hidden className="mt-2 flex gap-4 text-[15px] font-semibold">
          <Money cents={185000} signed className="text-income" />
          <Money cents={-4218} signed className="text-expense" />
        </p>
      </div>
      <Switch checked={high} onCheckedChange={setHighContrast} aria-labelledby={titleId} className="mt-0.5" />
    </div>
  );
}
