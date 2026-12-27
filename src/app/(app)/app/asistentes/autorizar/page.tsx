import type { Metadata } from "next";
import Link from "next/link";
import { Bot, TriangleAlert, Unplug } from "lucide-react";
import { EmptyState, IconTile, buttonClasses } from "@/components/ui";
import { AuthorizeForm } from "@/features/assistants/components/authorize-form";
import { listAssistants, readAssistantRequest, type AssistantRequest } from "@/features/assistants/grants";
import type { Translate } from "@/lib/i18n";
import { routes, site } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Conectar un asistente", "Connect an assistant"), robots: { index: false } };
}

/** La petición tal como la firmó el servidor, para poder comprobarla. */
function toQuery(params: Record<string, string | string[] | undefined>): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(name, item);
  }
  return query.toString();
}

/** El nombre que da un programa lo puede poner cualquiera; el dominio al que vuelve, no. */
function callerOf({ kind, known, host }: AssistantRequest, t: Translate): string {
  if (known) return known.product;
  return kind === "local" ? t("un programa de este dispositivo", "a program on this device") : host;
}

function warningFor({ kind, host }: AssistantRequest, t: Translate): string | null {
  switch (kind) {
    case "known":
      return null;
    case "local":
      return t(
        "Lo pide un programa instalado en este dispositivo y no podemos comprobar cuál es. Sigue solo si acabas de conectarlo tú.",
        "A program installed on this device is asking, and we can't check which one it is. Go on only if you've just connected it yourself.",
      );
    case "unknown":
      return t(
        `No conocemos ${host}. Sigue solo si acabas de conectarlo tú y te fías de quien lo lleva.`,
        `We don't know ${host}. Go on only if you've just connected it yourself and trust whoever runs it.`,
      );
  }
}

function destinationOf({ kind, known, host }: AssistantRequest, t: Translate): string {
  if (known) return t(`Lo que consulte se enviará a ${known.company}, que lo tratará según sus propias condiciones.`, `Whatever it looks up will be sent to ${known.company}, which will handle it under its own terms.`);
  if (kind === "local") {
    return t("Lo que consulte pasará a ese programa y a la empresa de inteligencia artificial que use.", "Whatever it looks up will go to that program and to the AI company it uses.");
  }
  return t(`Lo que consulte se enviará a ${host} y a la empresa de inteligencia artificial que use.`, `Whatever it looks up will be sent to ${host} and to the AI company it uses.`);
}

export default async function AuthorizeAssistantPage({ searchParams }: PageProps<"/app/asistentes/autorizar">) {
  const [user, params, { t }] = await Promise.all([requireUser(), searchParams, getI18n()]);
  const query = toQuery(params);
  const request = params.error === undefined ? await readAssistantRequest(query) : null;

  if (!request) {
    return (
      <EmptyState
        icon={<Unplug />}
        title={t("No se puede conectar", "Can't connect")}
        description={t(
          "La petición ha caducado o no es correcta. Vuelve a tu asistente y conéctalo otra vez.",
          "The request has expired or isn't valid. Go back to your assistant and connect it again.",
        )}
        action={
          <Link href={routes.assistants} className={buttonClasses({ variant: "secondary" })}>
            {t("Cómo conectarlo", "How to connect it")}
          </Link>
        }
        className="mx-auto max-w-md py-20"
      />
    );
  }

  const connected = (await listAssistants(user.id)).some((assistant) => assistant.clientId === request.clientId);
  const who = callerOf(request, t);
  const warning = warningFor(request, t);
  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-6 py-6 sm:py-10">
      <header className="flex flex-col items-center text-center">
        <IconTile icon={<Bot />} size="lg" />
        <h1 className="mt-5 max-w-full font-display text-[30px] font-extrabold leading-[1.08] tracking-[-0.035em] text-fg [overflow-wrap:anywhere] sm:text-[36px]">
          {t(`¿Conectar ${who} con ${site.name}?`, `Connect ${who} to ${site.name}?`)}
        </h1>
        <p className="mt-3 text-fg-muted">
          {request.known && `${t(`Sigue solo si acabas de pedirlo tú desde ${request.known.product}.`, `Go on only if you've just asked for it yourself from ${request.known.product}.`)} `}
          {t("Podrá usar solo lo que marques, y puedes retirarlo cuando quieras.", "It will only be able to use what you tick, and you can withdraw it whenever you like.")}
        </p>
      </header>

      {warning && (
        <p role="note" className="flex items-start gap-2 rounded-card border border-warning/40 bg-warning/10 p-3.5 text-sm text-warning-fg">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {warning}
        </p>
      )}

      <dl className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1 [&_dd]:font-semibold [&_dd]:text-fg [&_dd]:[overflow-wrap:anywhere] [&_div]:px-4 [&_div]:py-3 [&_dt]:text-sm [&_dt]:text-fg-muted">
        <div>
          <dt>{t("Tu cuenta", "Your account")}</dt>
          <dd>{user.email}</dd>
        </div>
        <div>
          <dt>{t("Nombre que da", "Name it gives")}</dt>
          <dd>{request.name}</dd>
        </div>
        <div>
          <dt>{t("Volverás a", "You'll go back to")}</dt>
          <dd>{request.host === "localhost" ? t("Este dispositivo (localhost)", "This device (localhost)") : request.host}</dd>
        </div>
      </dl>

      {connected && (
        <p className="text-sm text-fg-muted">
          {t("Ya está conectado. Lo que marques ahora sustituye a los permisos que tenía.", "It's already connected. What you tick now replaces the permissions it had.")}
        </p>
      )}

      <AuthorizeForm query={query} account={user.id} scopes={request.scopes} who={who} />

      <p className="text-sm text-fg-muted">
        {destinationOf(request, t)}{" "}
        {t(`${site.name} no puede borrar lo que ya haya leído.`, `${site.name} can't delete what it has already read.`)}{" "}
        <Link href={routes.legal.privacy} className="font-medium text-brand-fg underline underline-offset-2">
          {t("Privacidad", "Privacy")}
        </Link>
      </p>
    </section>
  );
}
