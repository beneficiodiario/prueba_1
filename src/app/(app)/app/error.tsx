"use client";

import { RotateCcw } from "lucide-react";
import { useEffect } from "react";

/** Límite de error de la zona privada: explica qué hacer y permite reintentar. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-20 text-center">
      <div className="flex size-16 items-center justify-center rounded-[24px] bg-danger/12 text-danger-fg">
        <RotateCcw className="size-7" />
      </div>
      <h1 className="text-2xl font-bold">No se ha podido cargar esta pantalla</h1>
      <p className="text-fg-muted">
        Tus datos están a salvo. Vuelve a intentarlo; si el problema continúa, recarga la página.
      </p>
      <button
        type="button"
        onClick={reset}
        className="bg-brand-gradient mt-2 inline-flex h-12 items-center gap-2 rounded-btn px-6 font-display font-bold text-white shadow-glow transition-transform active:scale-[0.97]"
      >
        Reintentar
      </button>
      {error.digest ? <p className="font-mono text-xs text-fg-subtle">Ref. {error.digest}</p> : null}
    </div>
  );
}
