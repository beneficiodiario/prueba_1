"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { useI18n } from "@/components/i18n/provider";
import { isNativeShell } from "@/components/pwa";
import { Spinner } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/cn";
import { GoogleLogo, XLogo } from "./brand-logos";
import { authErrorMessage, callAuth } from "./errors";
import type { SocialProviders } from "./types";

type Provider = "google" | "x";

const META: Record<Provider, { name: string; logo: ReactNode; authId: "google" | "twitter" }> = {
  google: { name: "Google", logo: <GoogleLogo />, authId: "google" },
  x: { name: "X", logo: <XLogo />, authId: "twitter" },
};

const subscribeNever = () => () => undefined;

export interface SocialButtonsProps {
  /** Solo se pintan los proveedores con claves configuradas (true). */
  providers: SocialProviders;
  /** Destino tras entrar (ruta interna ya validada). */
  callbackURL: string;
  /** Página a la que better-auth vuelve con `?error=` si algo falla. */
  errorCallbackURL: string;
  /** Devuelve false para impedir el inicio (p. ej. faltan casillas obligatorias en el registro). */
  onBeforeStart?: () => boolean;
  onError: (message: string) => void;
  disabled?: boolean;
  /** Separador que se pinta debajo solo si hay algún botón visible. */
  divider?: ReactNode;
}

/** Botones "Continuar con Google / X". Sin claves configuradas no aparecen en absoluto. */
export function SocialButtons({
  providers,
  callbackURL,
  errorCallbackURL,
  onBeforeStart,
  onError,
  disabled,
  divider,
}: SocialButtonsProps) {
  const [pending, setPending] = useState<Provider | null>(null);
  const { t, lang } = useI18n();

  async function start(provider: Provider) {
    if (onBeforeStart && !onBeforeStart()) return;
    setPending(provider);
    const { error } = await callAuth(() =>
      authClient.signIn.social({ provider: META[provider].authId, callbackURL, errorCallbackURL }),
    );
    if (error) {
      onError(authErrorMessage(error, "signIn", lang).message);
      setPending(null);
    }
    // Si no hay error, el navegador ya está saliendo hacia el proveedor: se mantiene el spinner.
  }

  // Google bloquea su acceso dentro de la app nativa (WebView): allí se oculta ese botón.
  const native = useSyncExternalStore(subscribeNever, isNativeShell, () => false);
  const visible = (Object.keys(META) as Provider[]).filter((p) => providers[p] && !(native && p === "google"));
  if (visible.length === 0) return null;

  return (
    <>
      <div className="flex flex-col gap-2.5">
        {visible.map((provider) => {
          const meta = META[provider];
          return (
            <button
              key={provider}
              type="button"
              onClick={() => void start(provider)}
              disabled={disabled || pending !== null}
              aria-busy={pending === provider || undefined}
              className={cn(
                "relative inline-flex h-12 w-full items-center justify-center gap-3 rounded-btn border border-line bg-surface px-5",
                "font-display text-[15px] font-semibold text-fg shadow-e1",
                "transition-[transform,box-shadow,border-color,background-color] duration-300 ease-out-expo",
                "hover:-translate-y-0.5 hover:border-line-strong hover:shadow-e2 active:translate-y-0 active:scale-[0.98]",
                "disabled:pointer-events-none disabled:opacity-55",
              )}
            >
              <span className="grid size-5 place-items-center">{pending === provider ? <Spinner size="sm" /> : meta.logo}</span>
              {t("Continuar con", "Continue with")} {meta.name}
            </button>
          );
        })}
      </div>
      {divider}
    </>
  );
}

/** Separador "o con tu correo". */
export function AuthDivider({ children }: { children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="my-6 flex items-center gap-3 text-sm text-fg-subtle" role="separator">
      <span className="h-px flex-1 bg-line" />
      <span>{children ?? t("o con tu correo", "or with your email")}</span>
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}
