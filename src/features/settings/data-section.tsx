"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Braces, FileSpreadsheet, ShieldCheck, Trash2, TriangleAlert } from "lucide-react";
import { Button, Field, IconTile, Input, ListGroup, ListRow, Sheet, Spinner, toast } from "@/components/ui";
import { CodeStep } from "@/features/auth/code-step";
import { authErrorMessage, callAuth } from "@/features/auth/errors";
import { FormAlert, focusFirstInvalid } from "@/features/auth/form-alert";
import { PasswordInput } from "@/features/auth/password-input";
import { useEmailCode } from "@/features/auth/use-email-code";
import { authClient } from "@/lib/auth-client";
import { routes, site } from "@/lib/site";

type ExportFormat = "json" | "csv";

/** Descarga `/api/export` como fichero, mostrando errores en español si falla. */
async function downloadExport(format: ExportFormat): Promise<string | null> {
  let response: Response;
  try {
    response = await fetch(`/api/export?format=${format}`, { cache: "no-store", credentials: "same-origin" });
  } catch {
    return "No hay conexión con el servidor. Comprueba tu conexión a internet e inténtalo de nuevo.";
  }
  if (!response.ok) {
    try {
      const body: unknown = await response.json();
      if (body && typeof body === "object" && "error" in body && typeof body.error === "string") return body.error;
    } catch {
      /* respuesta sin JSON */
    }
    return "No hemos podido preparar la descarga. Inténtalo de nuevo.";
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

  async function download(format: ExportFormat) {
    if (downloading) return;
    setDownloading(format);
    const error = await downloadExport(format);
    setDownloading(null);
    if (error) toast.error(error);
    else toast.success(format === "json" ? "Descarga de tus datos lista" : "Movimientos exportados");
  }

  return (
    <section aria-labelledby="ajustes-datos" className="flex flex-col gap-3">
      <h2 id="ajustes-datos" className="px-1 text-sm font-semibold text-fg-muted">
        Tus datos
      </h2>
      <ListGroup>
        <ListRow
          leading={<IconTile icon={Braces} size="sm" />}
          title="Descargar mis datos"
          subtitle="Todo lo que guardamos de ti, en un archivo JSON"
          trailing={downloading === "json" ? <Spinner size="sm" label="Preparando descarga" /> : undefined}
          onClick={() => void download("json")}
          chevron={downloading !== "json"}
        />
        <ListRow
          leading={<IconTile icon={FileSpreadsheet} size="sm" color="var(--success)" />}
          title="Exportar movimientos (CSV)"
          subtitle="Listo para abrir en Excel o Numbers"
          trailing={downloading === "csv" ? <Spinner size="sm" label="Preparando descarga" /> : undefined}
          onClick={() => void download("csv")}
          chevron={downloading !== "csv"}
        />
      </ListGroup>

      <div className="mt-2 rounded-card border border-danger/25 bg-danger/5 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <IconTile icon={Trash2} size="sm" color="var(--danger)" />
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] font-semibold text-fg">Eliminar mi cuenta</h3>
            <p className="mt-1 text-sm leading-relaxed text-fg-muted">
              Borra tu cuenta y todos tus datos para siempre. No se puede deshacer.
            </p>
          </div>
        </div>
        <Button variant="danger" className="mt-4 w-full sm:w-auto" onClick={() => setDeleteOpen(true)}>
          Eliminar mi cuenta
        </Button>
      </div>

      <DeleteAccountSheet open={deleteOpen} onClose={() => setDeleteOpen(false)} {...props} />
    </section>
  );
}

const CONFIRM_WORD = "ELIMINAR";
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

  const code = useEmailCode({
    onSignedIn: () => {
      // Entrar con el código crea una sesión nueva (reciente) para esta misma cuenta.
      code.reset();
      setConfirmation("fresh");
      setFormError(null);
      setVerifiedNotice("Identidad confirmada. Ya puedes eliminar la cuenta.");
      router.refresh();
      focusFirstInvalid(DEL_ORDER, { confirm: word.trim() === CONFIRM_WORD ? undefined : "x" }, DEL_ID);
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
      confirm: word.trim() !== CONFIRM_WORD ? `Escribe ${CONFIRM_WORD} en mayúsculas para confirmar.` : undefined,
      currentPassword: confirmation === "password" && !password ? "Escribe tu contraseña actual." : undefined,
    };
    setErrors(found);
    setFormError(null);
    if (Object.values(found).some(Boolean)) {
      focusFirstInvalid(DEL_ORDER, found, DEL_ID);
      return;
    }
    if (confirmation === "code") {
      setFormError("Antes de eliminar la cuenta, confirma que eres tú con el código que te enviamos por correo.");
      return;
    }
    if (confirmation === "relogin") {
      setFormError("Antes de eliminar la cuenta, vuelve a iniciar sesión.");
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
      const info = authErrorMessage(error, "deleteUser");
      const errorCode = (error.code ?? "").toUpperCase();
      if (errorCode === "SESSION_EXPIRED" || errorCode === "SESSION_NOT_FRESH") {
        // La sesión dejó de ser reciente: se pide confirmar la identidad en vez de dejar un callejón sin salida.
        setVerifiedNotice(null);
        setConfirmation(props.codeLogin ? "code" : "relogin");
        setFormError(
          props.codeLogin
            ? "Por seguridad, confirma que eres tú con un código que te enviamos por correo."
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
    await callAuth(() => authClient.signOut());
    toast.success("Tu cuenta se ha eliminado", {
      description: `Hemos borrado todos tus datos. Gracias por haber usado ${site.name}.`,
      duration: 7000,
    });
    router.replace(routes.home);
    router.refresh();
  }

  async function reauthenticate() {
    await callAuth(() => authClient.signOut());
    router.replace(`${routes.login}?next=${encodeURIComponent(routes.settings)}`);
    router.refresh();
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Eliminar mi cuenta"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={close} disabled={deleting} data-autofocus="">
            Cancelar
          </Button>
          <Button
            type="submit"
            form="delete-form"
            variant="danger"
            loading={deleting}
            disabled={confirmation === "code" || confirmation === "relogin"}
          >
            Eliminar para siempre
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <form id="delete-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <div className="flex items-start gap-3 rounded-field bg-danger/8 px-4 py-3 text-sm text-danger-fg">
            <TriangleAlert aria-hidden className="mt-0.5 size-[18px] shrink-0" />
            <p>Esta acción es inmediata e irreversible. No podemos recuperar nada después.</p>
          </div>
          <div className="text-sm leading-relaxed text-fg-muted">
            <p className="font-medium text-fg">Se borrará todo, sin excepciones:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Tu perfil, preferencias y métodos de acceso.</li>
              <li>Todos tus gastos, ingresos, categorías y presupuestos.</li>
              <li>Los tickets escaneados, incluidas sus fotos.</li>
              <li>Tus inversiones, operaciones y wallets vinculadas.</li>
              <li>Tus sesiones abiertas en todos los dispositivos.</li>
            </ul>
            <p className="mt-3">Si quieres conservar una copia, descarga antes tus datos.</p>
          </div>

          <FormAlert>{formError}</FormAlert>
          <FormAlert tone="success">{verifiedNotice}</FormAlert>

          <Field label={`Escribe ${CONFIRM_WORD} para confirmar`} error={errors.confirm} id={`${DEL_ID}-confirm`}>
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
            <Field label="Tu contraseña actual" error={errors.currentPassword} id={`${DEL_ID}-currentPassword`}>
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
                Tu cuenta no tiene contraseña y entraste hace más de un día. Por seguridad, confirma que eres tú con un
                código que te enviamos a <strong className="font-semibold text-fg [overflow-wrap:anywhere]">{props.email}</strong>.
              </p>
            </div>
            {code.state.sentTo ? (
              <CodeStep controller={code} demo={props.demo} idPrefix={`${DEL_ID}-codigo`} submitLabel="Confirmar que soy yo" />
            ) : (
              <>
                <FormAlert>{code.state.formError}</FormAlert>
                <Button
                  variant="soft"
                  loading={code.state.sending}
                  onClick={() => void code.send(props.email.trim().toLowerCase())}
                  className="self-start"
                >
                  Enviarme un código
                </Button>
              </>
            )}
          </div>
        )}

        {confirmation === "relogin" && (
          <div className="flex flex-col gap-3 rounded-card border border-line bg-surface-sunken/60 p-4">
            <p className="text-sm leading-relaxed text-fg-muted">
              Tu cuenta no tiene contraseña y entraste hace más de un día. Por seguridad, vuelve a iniciar sesión y
              repite la baja desde Ajustes.
            </p>
            <Button variant="secondary" onClick={() => void reauthenticate()} className="self-start">
              Volver a iniciar sesión
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
