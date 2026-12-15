"use client";

import { useState, type ComponentPropsWithRef } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { controlClasses } from "@/components/ui";
import { cn } from "@/lib/cn";

export type PasswordInputProps = Omit<ComponentPropsWithRef<"input">, "type">;

/** Campo de contraseña con botón para mostrarla u ocultarla. Admite los atributos que inyecta `<Field>`. */
export function PasswordInput({ className, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const { t } = useI18n();
  return (
    <div className="relative w-full">
      <input
        type={visible ? "text" : "password"}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={cn(controlClasses, "h-12 pl-4 pr-14", className)}
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? t("Ocultar contraseña", "Hide password") : t("Mostrar contraseña", "Show password")}
        aria-pressed={visible}
        className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-fg-subtle transition-[color,background-color,transform] duration-200 hover:bg-surface hover:text-fg active:scale-90"
      >
        {visible ? <EyeOff aria-hidden className="size-[18px]" /> : <Eye aria-hidden className="size-[18px]" />}
      </button>
    </div>
  );
}
