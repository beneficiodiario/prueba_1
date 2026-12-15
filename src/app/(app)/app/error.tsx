"use client";

import { useI18n } from "@/components/i18n/provider";

import { RotateCcw } from "lucide-react";
import { useEffect } from "react";

/** Límite de error de la zona privada: explica qué hacer y permite reintentar. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useI18n();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-20 text-center">
      <div className="flex size-16 items-center justify-center rounded-[24px] bg-danger/12 text-danger-fg">
        <RotateCcw className="size-7" />
      </div>
      <h1 className="text-2xl font-bold">{t("No se ha podido cargar esta pantalla", "This screen couldn't be loaded")}</h1>
      <p className="text-fg-muted">
        {t("Tus datos están a salvo. Vuelve a intentarlo; si el problema continúa, recarga la página.", "Your data is safe. Try again; if the problem continues, reload the page.")}
      </p>
      <button
        type="button"
        onClick={reset}
        className="bg-brand-gradient mt-2 inline-flex h-12 items-center gap-2 rounded-btn px-6 font-display font-bold text-white shadow-glow transition-transform active:scale-[0.97]"
      >
        {t("Reintentar", "Try again")}
      </button>
      {error.digest ? <p className="font-mono text-xs text-fg-subtle">Ref. {error.digest}</p> : null}
    </div>
  );
}
