"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bot, Eye, PencilLine } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, ConfirmDialog, IconTile, toast } from "@/components/ui";
import { formatDate, formatTimeAgo, toISODate } from "@/lib/dates";
import { disconnectAssistantAction } from "../actions";
import { isWriteScope, knownScopes, scopeText } from "../scopes";

export interface ConnectedAssistant {
  id: string;
  name: string;
  host: string;
  scopes: string[];
  createdAt: number;
  lastUsedAt: number | null;
}

/** Los asistentes conectados: qué pueden hacer, cuándo se usaron y el botón para retirarles el acceso. */
export function ConnectedList({ assistants }: { assistants: ConnectedAssistant[] }) {
  const { t, lang, locale } = useI18n();
  const router = useRouter();
  const [removing, setRemoving] = useState<ConnectedAssistant | null>(null);
  const [open, setOpen] = useState(false);
  const [sending, startTransition] = useTransition();

  function remove() {
    if (!removing) return;
    startTransition(async () => {
      try {
        const result = await disconnectAssistantAction(removing.id);
        if (result.ok) toast.success(t(`${removing.name} ya no puede entrar`, `${removing.name} no longer has access`));
        else toast.error(result.error);
        setOpen(false);
        router.refresh();
      } catch {
        toast.error(t("No hay conexión con el servidor. Inténtalo de nuevo.", "We can't reach the server. Try again."));
      }
    });
  }

  return (
    <>
      <ul className="flex flex-col gap-3">
        {assistants.map((assistant) => {
          const headingId = `asistente-${assistant.id}`;
          return (
            <li key={assistant.id}>
              <Card role="group" aria-labelledby={headingId} className="flex flex-col gap-4 p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <IconTile icon={Bot} size="sm" />
                  <div className="min-w-0 flex-1">
                    <h3 id={headingId} className="font-semibold leading-snug text-fg [overflow-wrap:anywhere]">
                      {assistant.name}
                    </h3>
                    <p className="text-sm text-fg-muted [overflow-wrap:anywhere]">{assistant.host === "localhost" ? t("En un dispositivo tuyo", "On a device of yours") : assistant.host}</p>
                  </div>
                </div>
                <ul className="flex flex-col gap-1.5 text-[15px] text-fg">
                  {knownScopes(assistant.scopes).map((scope) => {
                    const Icon = isWriteScope(scope) ? PencilLine : Eye;
                    return (
                      <li key={scope} className="flex items-start gap-2">
                        <Icon aria-hidden className="mt-1 size-4 shrink-0 text-fg-subtle" />
                        {scopeText(scope, lang).title}
                      </li>
                    );
                  })}
                </ul>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/80 pt-4">
                  {/* El servidor y el navegador pueden caer en minutos distintos («hace 2» / «hace 3»). */}
                  <p suppressHydrationWarning className="text-sm text-fg-muted">
                    {assistant.lastUsedAt
                      ? `${t("Último uso", "Last used")} ${formatTimeAgo(assistant.lastUsedAt, undefined, locale)}`
                      : t("Sin usar todavía", "Not used yet")}
                    {" · "}
                    {t("conectado el", "connected on")} {formatDate(toISODate(new Date(assistant.createdAt)), "medium", locale)}
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={t(`Quitar el acceso a ${assistant.name}`, `Remove access for ${assistant.name}`)}
                    onClick={() => {
                      setRemoving(assistant);
                      setOpen(true);
                    }}
                  >
                    {t("Quitar acceso", "Remove access")}
                  </Button>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={remove}
        loading={sending}
        title={t(`¿Quitar el acceso a ${removing?.name ?? ""}?`, `Remove access for ${removing?.name ?? ""}?`)}
        description={t(
          "Dejará de poder consultar y apuntar en este momento. Lo que ya haya leído sigue en su conversación.",
          "It will stop being able to look things up or add anything right away. What it has already read stays in its conversation.",
        )}
        confirmLabel={t("Quitar acceso", "Remove access")}
      />
    </>
  );
}
