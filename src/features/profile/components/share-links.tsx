"use client";

import { useId, useSyncExternalStore } from "react";
import { Copy, Share2 } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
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

export async function copyText(text: string, input: HTMLInputElement | null): Promise<boolean> {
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
  /** Nombre del enlace para los botones ("invitación", "tu perfil"; en inglés, "invite", "profile"). */
  what: string;
}

/** Enlace en un campo de solo lectura con "Copiar" y, si el sistema lo permite, "Compartir". */
export function ShareLink({ label, url, shareText, shareTitle, what }: ShareLinkProps) {
  const { t } = useI18n();
  const id = useId();
  const canShare = useCanShare();

  async function onCopy() {
    const input = document.getElementById(id) as HTMLInputElement | null;
    if (await copyText(url, input)) toast.success(t("Enlace copiado", "Link copied"));
    else toast.info(t("Selecciona el enlace y cópialo", "Select the link and copy it"), { description: t("Tu navegador no nos deja copiarlo por ti.", "Your browser won’t let us copy it for you.") });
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
        <Button variant="secondary" size="sm" leftIcon={<Copy aria-hidden />} onClick={onCopy} aria-label={t(`Copiar enlace de ${what}`, `Copy ${what} link`)}>
          {t("Copiar", "Copy")}
        </Button>
        {canShare && (
          <Button variant="soft" size="sm" leftIcon={<Share2 aria-hidden />} onClick={onShare} aria-label={t(`Compartir enlace de ${what}`, `Share ${what} link`)}>
            {t("Compartir", "Share")}
          </Button>
        )}
      </div>
    </div>
  );
}
