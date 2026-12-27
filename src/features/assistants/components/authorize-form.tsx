"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useI18n } from "@/components/i18n/provider";
import { Button, Checkbox, FieldError, buttonClasses, toast } from "@/components/ui";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { allowAssistantAction, denyAssistantAction } from "../actions";
import { isWriteScope, scopeText, type AssistantScope } from "../scopes";

export interface AuthorizeFormProps {
  /** Petición firmada que ha llegado en la dirección. */
  query: string;
  account: string;
  scopes: AssistantScope[];
  /** Cómo se llama en esta pantalla a quien pide acceso. */
  who: string;
}

const ERROR_ID = "asistente-permisos-error";

/** Los permisos, uno a uno y sin marcar ninguno, y la decisión. */
export function AuthorizeForm({ query, account, scopes, who }: AuthorizeFormProps) {
  const { t, lang } = useI18n();
  const [chosen, setChosen] = useState<readonly AssistantScope[]>([]);
  const [missing, setMissing] = useState(false);
  const [leaving, setLeaving] = useState<"allowed" | "denied" | null>(null);
  const [pressed, setPressed] = useState<"allow" | "deny" | null>(null);
  const [sending, startTransition] = useTransition();

  const reading = scopes.filter((scope) => !isWriteScope(scope));
  const writing = scopes.filter(isWriteScope);

  function toggle(scope: AssistantScope, on: boolean) {
    setMissing(false);
    setChosen((now) => (on ? [...now, scope] : now.filter((s) => s !== scope)));
  }

  function decide(button: "allow" | "deny", send: () => Promise<ActionResult<{ url: string }>>) {
    setPressed(button);
    startTransition(async () => {
      try {
        const result = await send();
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        setLeaving(button === "allow" ? "allowed" : "denied");
        window.location.assign(result.data.url);
      } catch {
        toast.error(t("No hay conexión con el servidor. Inténtalo de nuevo.", "We can't reach the server. Try again."));
      }
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (chosen.length === 0) {
      setMissing(true);
      document.getElementById(fieldId(scopes[0]))?.focus();
      return;
    }
    decide("allow", () => allowAssistantAction({ query, scopes: chosen, account }));
  }

  // El navegador ya está volviendo. Si quien lo pidió es una aplicación, esta pantalla se queda abierta.
  if (leaving) {
    return (
      <div role="status" className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5 shadow-e1">
        <p className="text-[15px] text-fg">
          {leaving === "allowed"
            ? t(`Hecho. Vuelve a ${who} para seguir.`, `Done. Go back to ${who} to continue.`)
            : t("No se le ha dado acceso a nada.", "It hasn't been given access to anything.")}
        </p>
        <Link href={routes.assistants} className={buttonClasses({ variant: "secondary" })}>
          {t("Ver mis asistentes", "See my assistants")}
        </Link>
      </div>
    );
  }

  const group = (title: string, list: AssistantScope[]) =>
    list.length > 0 && (
      <fieldset className="rounded-card border border-line bg-surface px-4 pb-2 pt-4 shadow-e1">
        <legend className="float-left mb-1 w-full text-sm font-semibold text-fg-muted">{title}</legend>
        <div className="clear-both flex flex-col">
          {list.map((scope) => {
            const { title: label, detail } = scopeText(scope, lang);
            return (
              <Checkbox
                key={scope}
                id={fieldId(scope)}
                checked={chosen.includes(scope)}
                onCheckedChange={(on) => toggle(scope, on)}
                label={label}
                description={detail}
                aria-invalid={missing}
                aria-describedby={missing ? ERROR_ID : undefined}
              />
            );
          })}
        </div>
      </fieldset>
    );

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      {group(t("Podrá consultar", "It will be able to see"), reading)}
      {group(t("Podrá apuntar", "It will be able to add"), writing)}
      {missing && <FieldError id={ERROR_ID}>{t("Marca al menos un permiso.", "Tick at least one permission.")}</FieldError>}
      <div className="mt-2 flex flex-col gap-2">
        <Button type="submit" size="lg" fullWidth loading={sending && pressed === "allow"} disabled={sending}>
          {t("Permitir lo marcado", "Allow what I've ticked")}
        </Button>
        <Button
          variant="secondary"
          size="lg"
          fullWidth
          loading={sending && pressed === "deny"}
          disabled={sending}
          onClick={() => decide("deny", () => denyAssistantAction(query))}
        >
          {t("No permitir", "Don't allow")}
        </Button>
      </div>
    </form>
  );
}

const fieldId = (scope: AssistantScope) => `permiso-${scope.replace(":", "-")}`;
