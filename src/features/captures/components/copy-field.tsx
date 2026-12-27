"use client";

import { useId } from "react";
import { Copy } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { IconButton, toast } from "@/components/ui";
import { copyText } from "@/features/profile/components/share-links";

/** Valor que hay que llevar a la app Atajos, con su botón de copiar. */
export function CopyField({ label, value }: { label: string; value: string }) {
  const { t } = useI18n();
  const id = useId();

  async function copy() {
    if (await copyText(value, document.getElementById(id) as HTMLInputElement | null)) toast.success(t("Copiado", "Copied"));
    else toast.info(t("Selecciónalo y cópialo", "Select it and copy it"), { description: t("Tu navegador no nos deja copiarlo por ti.", "Your browser won’t let us copy it for you.") });
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-fg">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          readOnly
          value={value}
          onFocus={(e) => e.currentTarget.select()}
          className="h-12 min-w-0 flex-1 truncate rounded-field border border-line bg-surface-sunken px-4 font-mono text-sm text-fg focus-visible:outline-2 focus-visible:outline-brand-500"
        />
        <IconButton variant="soft" aria-label={`${t("Copiar", "Copy")}: ${label}`} onClick={() => void copy()}>
          <Copy aria-hidden />
        </IconButton>
      </div>
    </div>
  );
}
