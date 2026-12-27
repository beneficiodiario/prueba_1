"use client";

import { useState, useTransition } from "react";
import { Ellipsis, KeyRound, RefreshCw, TriangleAlert, Unplug } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Card, IconButton, Menu, Sheet, toast } from "@/components/ui";
import { formatTimeAgo } from "@/lib/dates";
import { decideAction, disconnectAction } from "../actions";
import { rowsLabel } from "../labels";
import { providerInfo } from "../providers";
import { needsNewKey, problemText } from "../text";
import type { ConnectionView, Decision } from "../types";
import { ProviderTile } from "./provider-tile";
import { ConnectionReviews } from "./review-list";

/** Una conexión: cómo está, qué ha traído, lo que queda por decidir y lo que se puede hacer con ella. */
export function ConnectionCard({ connection, progress, onRead, onChangeKey }: { connection: ConnectionView; /** Lo leído hasta ahora, si se está leyendo. */ progress: number | undefined; onRead: () => void; onChangeKey: () => void }) {
  const { t, locale } = useI18n();
  const { name } = providerInfo(connection.provider, t);
  const [leaving, setLeaving] = useState(false);
  const [deciding, startDeciding] = useTransition();
  const reading = progress !== undefined;
  const { problem, operations, payments, skipped, lastReadAt } = connection;

  const decide = (decisions: Decision[]) =>
    startDeciding(async () => {
      const result = await decideAction(connection.id, decisions).catch(() => null);
      if (!result?.ok) toast.error(result?.error ?? t("No hemos podido guardarlo. Comprueba tu conexión y vuelve a intentarlo.", "We couldn’t save it. Check your connection and try again."));
    });

  const status = reading
    ? progress > 0
      ? t(`Leyendo… ${rowsLabel(progress, 0, t, locale)}`, `Reading… ${rowsLabel(progress, 0, t, locale)}`)
      : t("Leyendo…", "Reading…")
    : lastReadAt
      ? t(`Leído ${formatTimeAgo(lastReadAt, undefined, locale)}`, `Updated ${formatTimeAgo(lastReadAt, undefined, locale)}`)
      : t("Sin leer todavía", "Not read yet");

  return (
    <Card as="article" aria-label={name} className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <ProviderTile provider={connection.provider} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-bold leading-tight tracking-tight text-fg">{name}</h2>
          <p role="status" suppressHydrationWarning className="mt-0.5 text-sm text-fg-muted">
            {status}
          </p>
        </div>
        <Menu
          label={t(`Opciones de ${name}`, `${name} options`)}
          trigger={(p) => (
            <IconButton {...p} aria-label={t(`Opciones de ${name}`, `${name} options`)}>
              <Ellipsis />
            </IconButton>
          )}
          items={[
            { label: t("Cambiar la clave", "Change key"), icon: <KeyRound />, onSelect: onChangeKey, disabled: reading },
            { label: t("Desconectar", "Disconnect"), icon: <Unplug />, tone: "danger", onSelect: () => setLeaving(true), disabled: reading },
          ]}
        />
      </div>

      {problem && !reading && (
        <div className="flex flex-col gap-3 rounded-2xl bg-warning/12 p-4 text-sm text-fg sm:flex-row sm:items-center">
          <p className="flex min-w-0 flex-1 items-start gap-2.5">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning-fg" />
            {problemText(problem, name, t)}
          </p>
          {needsNewKey(problem) && (
            <Button variant="secondary" size="sm" onClick={onChangeKey} leftIcon={<KeyRound />}>
              {t("Cambiar la clave", "Change key")}
            </Button>
          )}
        </div>
      )}

      {reading ? (
        <p className="text-sm text-fg-muted">
          {t("La primera vez puede tardar unos minutos. Si sales de aquí, seguirá por donde iba cuando vuelvas.", "The first time can take a few minutes. If you leave this page, it’ll carry on from the same point when you come back.")}
        </p>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 text-sm text-fg-muted">
            {lastReadAt && <p className="font-medium text-fg">{rowsLabel(operations, payments, t, locale)}</p>}
            {skipped > 0 && (
              <p className="mt-0.5">
                {t(
                  `Sin contar ${skipped.toLocaleString(locale)} de un tipo que Velora no apunta: traspasos, opciones, divisas…`,
                  `Not counting ${skipped.toLocaleString(locale)} of a kind Velora doesn’t record: transfers, options, currency exchanges…`,
                )}
              </p>
            )}
          </div>
          {!needsNewKey(problem) && (
            <Button variant="secondary" size="sm" onClick={onRead} disabled={deciding} leftIcon={<RefreshCw />}>
              {t("Actualizar", "Update")}
            </Button>
          )}
        </div>
      )}

      {connection.reviews.length > 0 && !reading && (
        <div className="flex flex-col gap-5 border-t border-line pt-5" aria-busy={deciding}>
          <Badge tone="warning" className="self-start">
            {t(`Por decidir: ${connection.reviews.length.toLocaleString(locale)}`, `To decide: ${connection.reviews.length.toLocaleString(locale)}`)}
          </Badge>
          <ConnectionReviews connection={connection} name={name} disabled={deciding} onDecide={decide} />
        </div>
      )}

      <DisconnectSheet connection={connection} name={name} open={leaving} onClose={() => setLeaving(false)} />
    </Card>
  );
}

function DisconnectSheet({ connection, name, open, onClose }: { connection: ConnectionView; name: string; open: boolean; onClose: () => void }) {
  const { t, locale } = useI18n();
  const [pending, startTransition] = useTransition();
  const [choice, setChoice] = useState<boolean | null>(null);
  const { operations, payments } = connection;
  const brought = operations + payments;

  const disconnect = (keep: boolean) => {
    setChoice(keep);
    startTransition(async () => {
      const result = await disconnectAction(connection.id, keep).catch(() => null);
      if (!result?.ok) {
        toast.error(result?.error ?? t("No hemos podido desconectar. Comprueba tu conexión y vuelve a intentarlo.", "We couldn’t disconnect. Check your connection and try again."));
        return;
      }
      toast.success(t(`${name} desconectado`, `${name} disconnected`), { description: t("La clave se ha borrado.", "The key has been deleted.") });
    });
  };

  return (
    <Sheet
      open={open}
      onClose={() => !pending && onClose()}
      title={t(`¿Desconectar ${name}?`, `Disconnect ${name}?`)}
      description={t(`Borraremos la clave de Velora. Si no la usas en otro sitio, bórrala también en ${name}.`, `We’ll delete the key from Velora. If you don’t use it anywhere else, delete it in ${name} too.`)}
    >
      <div className="flex flex-col gap-3">
        {brought > 0 && (
          <p className="text-sm text-fg-muted">
            {t(
              `Ha traído ${rowsLabel(operations, payments, t, locale)}. ¿Qué hacemos con lo que hay apuntado?`,
              `It brought in ${rowsLabel(operations, payments, t, locale)}. What should we do with them?`,
            )}
          </p>
        )}
        <Button fullWidth disabled={pending} loading={pending && choice === true} onClick={() => disconnect(true)}>
          {brought > 0 ? t("Desconectar y conservarlo", "Disconnect and keep them") : t("Desconectar", "Disconnect")}
        </Button>
        {brought > 0 && (
          <Button variant="danger" fullWidth disabled={pending} loading={pending && choice === false} onClick={() => disconnect(false)}>
            {t("Desconectar y quitarlo de Velora", "Disconnect and remove them from Velora")}
          </Button>
        )}
      </div>
    </Sheet>
  );
}
