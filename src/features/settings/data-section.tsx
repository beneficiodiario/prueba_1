"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Braces, FileSpreadsheet, ShieldCheck, Trash2, TriangleAlert } from "lucide-react";
import type { Lang, Translate } from "@/lib/i18n";
import { useI18n } from "@/components/i18n/provider";
import { Button, Field, IconTile, Input, ListGroup, ListRow, Sheet, Spinner, toast } from "@/components/ui";
import { CodeStep } from "@/features/auth/code-step";
import { authErrorMessage, callAuth } from "@/features/auth/errors";
import { FormAlert, focusFirstInvalid } from "@/features/auth/form-alert";
import { PasswordInput } from "@/features/auth/password-input";
import { useEmailCode } from "@/features/auth/use-email-code";
import { forgetTarget, releasePush } from "@/features/notifications/push-client";
import { authClient } from "@/lib/auth-client";
import { routes, site } from "@/lib/site";

type ExportFormat = "json" | "csv";

/** Descarga `/api/export` como fichero. Devuelve el mensaje de error, o null si ha ido bien. */
async function downloadExport(format: ExportFormat, t: Translate): Promise<string | null> {
  let response: Response;
  try {
    response = await fetch(`/api/export?format=${format}`, { cache: "no-store", credentials: "same-origin" });
  } catch {
    return t("No hay conexión con el servidor. Comprueba tu conexión a internet e inténtalo de nuevo.", "We can't reach the server. Check your internet connection and try again.");
  }
  if (!response.ok) {
    try {
      const body: unknown = await response.json();
      if (body && typeof body === "object" && "error" in body && typeof body.error === "string") return body.error;
    } catch {
      /* respuesta sin JSON */
    }
    return t("No hemos podido preparar la descarga. Inténtalo de nuevo.", "We couldn't prepare the download. Please try again.");
  }
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `datos.${format}`;
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return null;
}

export interface DataSectionProps {
  email: string;
  hasPassword: boolean;
  /** Sesión de menos de 24 h: sin contraseña, es lo que better-auth exige para borrar la cuenta. */
  sessionFresh: boolean;
  /** Se puede confirmar la identidad con un código por correo. */
  codeLogin: boolean;
  demo: boolean;
}

export function DataSection(props: DataSectionProps) {
  const [downloading, setDownloading] = useState<ExportFormat | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { t } = useI18n();

  async function download(format: ExportFormat) {
    if (downloading) return;
    setDownloading(format);
    const error = await downloadExport(format, t);
    setDownloading(null);
    if (error) toast.error(error);
    else toast.success(format === "json" ? t("Descarga de tus datos lista", "Your data download is ready") : t("Movimientos exportados", "Transactions exported"));
  }

  return (
    <section aria-labelledby="ajustes-datos" className="flex flex-col gap-3">
      <h2 id="ajustes-datos" className="px-1 text-sm font-semibold text-fg-muted">
        {t("Tus datos", "Your data")}
      </h2>
      <ListGroup>
        <ListRow
          leading={<IconTile icon={Braces} size="sm" />}
          title={t("Descargar mis datos", "Download my data")}
          subtitle={t("Todo lo que guardamos de ti, en un archivo JSON", "Everything we store about you, in a JSON file")}
          trailing={downloading === "json" ? <Spinner size="sm" label={t("Preparando descarga", "Preparing download")} /> : undefined}
          onClick={() => void download("json")}
          chevron={downloading !== "json"}
        />
        <ListRow
          leading={<IconTile icon={FileSpreadsheet} size="sm" color="var(--success)" />}
          title={t("Exportar movimientos (CSV)", "Export transactions (CSV)")}
          subtitle={t("Listo para abrir en Excel o Numbers", "Ready to open in Excel or Numbers")}
          trailing={downloading === "csv" ? <Spinner size="sm" label={t("Preparando descarga", "Preparing download")} /> : undefined}
          onClick={() => void download("csv")}
          chevron={downloading !== "csv"}
        />
      </ListGroup>

      <div className="mt-2 rounded-card border border-danger/25 bg-danger/5 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <IconTile icon={Trash2} size="sm" color="var(--danger)" />
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] font-semibold text-fg">{t("Eliminar mi cuenta", "Delete my account")}</h3>
            <p className="mt-1 text-sm leading-relaxed text-fg-muted">
              {t("Borra tu cuenta y todos tus datos para siempre. Si compartes alguna cuenta de dinero, quienes se unieron dejarán de verla. No se puede deshacer.", "Deletes your account and all your data for good. If you share a money account, the people who joined will lose access. This can't be undone.")}
            </p>
          </div>
        </div>
        <Button variant="danger" className="mt-4 w-full sm:w-auto" onClick={() => setDeleteOpen(true)}>
          {t("Eliminar mi cuenta", "Delete my account")}
        </Button>
      </div>

      <DeleteAccountSheet open={deleteOpen} onClose={() => setDeleteOpen(false)} {...props} />
    </section>
  );
}

const CONFIRM_WORDS: Record<Lang, string> = { es: "ELIMINAR", en: "DELETE" };
type DelField = "confirm" | "currentPassword";
const DEL_ORDER: readonly DelField[] = ["confirm", "currentPassword"];
const DEL_ID = "baja";

/**
 * Cómo se confirma la baja:
 * - "password": con la contraseña actual;
 * - "fresh": sin contraseña y con sesión reciente (< 24 h), basta con escribir ELIMINAR;
 * - "code": sin contraseña y sesión antigua: primero un código por correo (deja la sesión reciente);
 * - "relogin": sin contraseña ni correo disponible: volver a iniciar sesión.
 */
type Confirmation = "password" | "fresh" | "code" | "relogin";

function initialConfirmation({ hasPassword, sessionFresh, codeLogin }: DataSectionProps): Confirmation {
  if (hasPassword) return "password";
  if (sessionFresh) return "fresh";
  return codeLogin ? "code" : "relogin";
}

function DeleteAccountSheet({
  open,
  onClose,
  ...props
}: DataSectionProps & { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [confirmation, setConfirmation] = useState<Confirmation>(() => initialConfirmation(props));
  const [word, setWord] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Partial<Record<DelField, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [verifiedNotice, setVerifiedNotice] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { t, lang } = useI18n();
  const confirmWord = CONFIRM_WORDS[lang];

  const code = useEmailCode({
    onSignedIn: () => {
      // Entrar con el código crea una sesión nueva (reciente) para esta misma cuenta.
      code.reset();
      setConfirmation("fresh");
      setFormError(null);
      setVerifiedNotice(t("Identidad confirmada. Ya puedes eliminar la cuenta.", "Identity confirmed. You can now delete the account."));
      router.refresh();
      focusFirstInvalid(DEL_ORDER, { confirm: word.trim() === confirmWord ? undefined : "x" }, DEL_ID);
    },
  });

  function close() {
    if (deleting) return;
    setWord("");
    setPassword("");
    setErrors({});
    setFormError(null);
    setVerifiedNotice(null);
    code.reset();
    onClose();
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (deleting) return;
    const found: Partial<Record<DelField, string>> = {
      confirm: word.trim() !== confirmWord ? t(`Escribe ${confirmWord} en mayúsculas para confirmar.`, `Type ${confirmWord} in capitals to confirm.`) : undefined,
      currentPassword: confirmation === "password" && !password ? t("Escribe tu contraseña actual.", "Enter your current password.") : undefined,
    };
    setErrors(found);
    setFormError(null);
    if (Object.values(found).some(Boolean)) {
      focusFirstInvalid(DEL_ORDER, found, DEL_ID);
      return;
    }
    if (confirmation === "code") {
      setFormError(t("Antes de eliminar la cuenta, confirma que eres tú con el código que te enviamos por correo.", "Before deleting the account, confirm it's you with the code we email you."));
      return;
    }
    if (confirmation === "relogin") {
      setFormError(t("Antes de eliminar la cuenta, vuelve a iniciar sesión.", "Before deleting the account, sign in again."));
      return;
    }

    setDeleting(true);
    const { error } = await callAuth(() =>
      authClient.deleteUser(
        confirmation === "password" ? { password, callbackURL: routes.home } : { callbackURL: routes.home },
      ),
    );
    if (error) {
      setDeleting(false);
      const info = authErrorMessage(error, "deleteUser", lang);
      const errorCode = (error.code ?? "").toUpperCase();
      if (errorCode === "SESSION_EXPIRED" || errorCode === "SESSION_NOT_FRESH") {
        // La sesión dejó de ser reciente: se pide confirmar la identidad en vez de dejar un callejón sin salida.
        setVerifiedNotice(null);
        setConfirmation(props.codeLogin ? "code" : "relogin");
        setFormError(
          props.codeLogin
            ? t("Por seguridad, confirma que eres tú con un código que te enviamos por correo.", "For security, confirm it's you with a code we'll email you.")
            : info.message,
        );
        return;
      }
      if (info.field === "currentPassword") {
        setErrors({ currentPassword: info.message });
        focusFirstInvalid(DEL_ORDER, { currentPassword: "x" }, DEL_ID);
      } else setFormError(info.message);
      return;
    }
    // La cuenta ya no existe: el servidor ha borrado los datos y caducado las cookies.
    await forgetTarget().catch(() => undefined);
    await callAuth(() => authClient.signOut());
    toast.success(t("Tu cuenta se ha eliminado", "Your account has been deleted"), {
      description: t(`Hemos borrado todos tus datos. Gracias por haber usado ${site.name}.`, `We've erased all your data. Thank you for using ${site.name}.`),
      duration: 7000,
    });
    router.replace(routes.home);
    router.refresh();
  }

  async function reauthenticate() {
    await releasePush();
    await callAuth(() => authClient.signOut());
    router.replace(`${routes.login}?next=${encodeURIComponent(routes.settings)}`);
    router.refresh();
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      title={t("Eliminar mi cuenta", "Delete my account")}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={close} disabled={deleting} data-autofocus="">
            {t("Cancelar", "Cancel")}
          </Button>
          <Button
            type="submit"
            form="delete-form"
            variant="danger"
            loading={deleting}
            disabled={confirmation === "code" || confirmation === "relogin"}
          >
            {t("Eliminar para siempre", "Delete for good")}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <form id="delete-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <div className="flex items-start gap-3 rounded-field bg-danger/8 px-4 py-3 text-sm text-danger-fg">
            <TriangleAlert aria-hidden className="mt-0.5 size-[18px] shrink-0" />
            <p>{t("Esta acción es inmediata e irreversible. No podemos recuperar nada después.", "This is immediate and irreversible. We can't recover anything afterwards.")}</p>
          </div>
          <div className="text-sm leading-relaxed text-fg-muted">
            <p className="font-medium text-fg">{t("Se borrará todo, sin excepciones:", "Everything will be deleted, no exceptions:")}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>{t("Tu perfil, preferencias, dispositivos con avisos y métodos de acceso.", "Your profile, preferences, devices with notifications and sign-in methods.")}</li>
              <li>{t("Todos tus gastos, ingresos, categorías y presupuestos.", "All your expenses, income, categories and budgets.")}</li>
              <li>{t("Los tickets escaneados, incluidas sus fotos.", "Scanned receipts, including their photos.")}</li>
              <li>{t("Tus inversiones, operaciones y wallets vinculadas.", "Your investments, trades and linked wallets.")}</li>
              <li>{t("Tus sesiones abiertas en todos los dispositivos.", "Your open sessions on every device.")}</li>
            </ul>
            <p className="mt-3">{t("Si quieres conservar una copia, descarga antes tus datos.", "If you want to keep a copy, download your data first.")}</p>
          </div>

          <FormAlert>{formError}</FormAlert>
          <FormAlert tone="success">{verifiedNotice}</FormAlert>

          <Field label={t(`Escribe ${confirmWord} para confirmar`, `Type ${confirmWord} to confirm`)} error={errors.confirm} id={`${DEL_ID}-confirm`}>
            <Input
              name="confirm"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              value={word}
              onChange={(e) => setWord(e.target.value)}
            />
          </Field>
          {confirmation === "password" && (
            <Field label={t("Tu contraseña actual", "Your current password")} error={errors.currentPassword} id={`${DEL_ID}-currentPassword`}>
              <PasswordInput
                name="current-password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
          )}
        </form>

        {confirmation === "code" && (
          <div className="flex flex-col gap-3 rounded-card border border-line bg-surface-sunken/60 p-4">
            <div className="flex items-start gap-3">
              <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-fg" />
              <p className="text-sm leading-relaxed text-fg-muted">
                {t(
                  "Tu cuenta no tiene contraseña y entraste hace más de un día. Por seguridad, confirma que eres tú con un código que te enviamos a",
                  "Your account has no password and you signed in more than a day ago. For security, confirm it's you with a code we'll send to",
                )}{" "}
                <strong className="font-semibold text-fg [overflow-wrap:anywhere]">{props.email}</strong>.
              </p>
            </div>
            {code.state.sentTo ? (
              <CodeStep controller={code} demo={props.demo} idPrefix={`${DEL_ID}-codigo`} submitLabel={t("Confirmar que soy yo", "Confirm it's me")} />
            ) : (
              <>
                <FormAlert>{code.state.formError}</FormAlert>
                <Button
                  variant="soft"
                  loading={code.state.sending}
                  onClick={() => void code.send(props.email.trim().toLowerCase())}
                  className="self-start"
                >
                  {t("Enviarme un código", "Send me a code")}
                </Button>
              </>
            )}
          </div>
        )}

        {confirmation === "relogin" && (
          <div className="flex flex-col gap-3 rounded-card border border-line bg-surface-sunken/60 p-4">
            <p className="text-sm leading-relaxed text-fg-muted">
              {t("Tu cuenta no tiene contraseña y entraste hace más de un día. Por seguridad, vuelve a iniciar sesión y repite la baja desde Ajustes.", "Your account has no password and you signed in more than a day ago. For security, sign in again and repeat the deletion from Settings.")}
            </p>
            <Button variant="secondary" onClick={() => void reauthenticate()} className="self-start">
              {t("Volver a iniciar sesión", "Sign in again")}
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
