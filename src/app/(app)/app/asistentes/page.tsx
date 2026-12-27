import type { Metadata } from "next";
import Link from "next/link";
import { Bot } from "lucide-react";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { ConnectGuide } from "@/features/assistants/components/connect-guide";
import { ConnectedList } from "@/features/assistants/components/connected-list";
import { listAssistants } from "@/features/assistants/grants";
import { assistantUrls } from "@/features/assistants/oauth";
import { routes, site } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Asistentes", "Assistants") };
}

const HEADING = "px-1 text-sm font-semibold text-fg-muted";

export default async function AssistantsPage() {
  const [user, { t }] = await Promise.all([requireUser(), getI18n()]);
  const [assistants, { resource }] = await Promise.all([listAssistants(user.id), assistantUrls()]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col">
      <PageHeader
        back={{ href: routes.settings, label: t("Ajustes", "Settings") }}
        title={t("Asistentes", "Assistants")}
        subtitle={t("Pregunta por tus cuentas desde Claude, ChatGPT u otro asistente, sin abrir la aplicación.", "Ask about your accounts from Claude, ChatGPT or another assistant, without opening the app.")}
      />
      <div className="flex flex-col gap-9">
        <section aria-labelledby="asistentes-conectados" className="flex flex-col gap-3">
          <h2 id="asistentes-conectados" className={HEADING}>
            {t("Conectados", "Connected")}
          </h2>
          {assistants.length > 0 ? (
            <ConnectedList
              assistants={assistants.map(({ id, name, host, scopes, createdAt, lastUsedAt }) => ({ id, name, host, scopes, createdAt, lastUsedAt }))}
            />
          ) : (
            <Card>
              <EmptyState
                icon={<Bot />}
                title={t("Ninguno por ahora", "None yet")}
                description={t("Cuando conectes uno, verás aquí qué puede hacer y podrás quitarle el acceso.", "Once you connect one, you'll see here what it can do and you'll be able to remove its access.")}
              />
            </Card>
          )}
        </section>

        <section aria-labelledby="asistentes-conectar" className="flex flex-col gap-3">
          <h2 id="asistentes-conectar" className={HEADING}>
            {t("Cómo conectarlo", "How to connect it")}
          </h2>
          <ConnectGuide url={resource} />
        </section>

        <section aria-labelledby="asistentes-datos" className="flex flex-col gap-3">
          <h2 id="asistentes-datos" className={HEADING}>
            {t("Qué pasa con tus datos", "What happens to your data")}
          </h2>
          <Card className="p-4 sm:p-5">
            <ul className="flex list-disc flex-col gap-2 pl-5 text-[15px] text-fg marker:text-fg-subtle">
              <li>{t("Solo puede usar lo que marques al conectarlo. Apuntar movimientos es un permiso aparte.", "It can only use what you tick when you connect it. Adding transactions is a separate permission.")}</li>
              <li>{t("No puede cambiar ni borrar nada, compartir tus cuentas ni mover dinero.", "It can't change or delete anything, share your accounts or move money.")}</li>
              <li>
                {t(
                  "Lo que consulte se envía a la empresa del asistente, que lo trata según sus condiciones.",
                  "Whatever it looks up is sent to the company behind the assistant, which handles it under its own terms.",
                )}
              </li>
              <li>
                {t(
                  `Si le quitas el acceso deja de entrar en ese momento, pero ${site.name} no puede borrar lo que ya haya leído.`,
                  `If you remove its access it is cut off right away, but ${site.name} can't delete what it has already read.`,
                )}
              </li>
            </ul>
            <Link href={routes.legal.privacy} className="mt-4 inline-block text-sm font-medium text-brand-fg underline underline-offset-2">
              {t("Más en la política de privacidad", "More in the privacy policy")}
            </Link>
          </Card>
        </section>
      </div>
    </div>
  );
}
