"use client";

import { useId, useSyncExternalStore } from "react";
import { Copy, Share2 } from "lucide-react";
import { Button, toast } from "@/components/ui";

const noopSubscribe = () => () => {};

/** ¿Tiene el navegador la hoja nativa de compartir? (false en el servidor y al hidratar). */
function useCanShare(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => typeof navigator !== "undefined" && typeof navigator.share === "function",
    () => false,
  );
}

async function copyText(text: string, input: HTMLInputElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Sin permiso de portapapeles: se deja el texto seleccionado para copiarlo a mano.
    input?.focus();
    input?.select();
    return false;
  }
}

export interface ShareLinkProps {
  label: string;
  url: string;
  /** Texto que acompaña al enlace en la hoja de compartir. */
  shareText: string;
  shareTitle: string;
  /** Nombre del enlace para los botones ("invitación", "perfil"). */
  what: string;
}

/** Enlace en un campo de solo lectura con "Copiar" y, si el sistema lo permite, "Compartir". */
export function ShareLink({ label, url, shareText, shareTitle, what }: ShareLinkProps) {
  const id = useId();
  const canShare = useCanShare();

  async function onCopy() {
    const input = document.getElementById(id) as HTMLInputElement | null;
    if (await copyText(url, input)) toast.success("Enlace copiado");
    else toast.info("Selecciona el enlace y cópialo", { description: "Tu navegador no nos deja copiarlo por ti." });
  }

  async function onShare() {
    try {
      await navigator.share({ title: shareTitle, text: shareText, url });
    } catch (error) {
      // Cancelar la hoja de compartir no es un error.
      if (error instanceof DOMException && error.name === "AbortError") return;
      await onCopy();
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-fg">
        {label}
      </label>
      <input
        id={id}
        readOnly
        value={url}
        onFocus={(e) => e.currentTarget.select()}
        className="h-12 w-full truncate rounded-field border border-line bg-surface-sunken px-4 font-mono text-sm text-fg focus-visible:outline-2 focus-visible:outline-brand-500"
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" leftIcon={<Copy aria-hidden />} onClick={onCopy} aria-label={`Copiar enlace de ${what}`}>
          Copiar
        </Button>
        {canShare && (
          <Button variant="soft" size="sm" leftIcon={<Share2 aria-hidden />} onClick={onShare} aria-label={`Compartir enlace de ${what}`}>
            Compartir
          </Button>
        )}
      </div>
    </div>
  );
}
