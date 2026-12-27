"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Laptop, LogOut, Monitor, Smartphone, Tablet } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Field, IconTile, ListGroup, ListRow, Sheet, toast } from "@/components/ui";
import { authErrorMessage, callAuth } from "@/features/auth/errors";
import { FormAlert, focusFirstInvalid } from "@/features/auth/form-alert";
import { PasswordInput } from "@/features/auth/password-input";
import { StrengthMeter } from "@/features/auth/strength-meter";
import { validateNewPassword } from "@/features/auth/validation";
import { releaseOtherDevices } from "@/features/notifications/push-client";
import { authClient } from "@/lib/auth-client";
import { formatTimeAgo } from "@/lib/dates";
import type { Translate } from "@/lib/i18n";
import type { SessionSummary } from "./account-data";
import { setPasswordAction } from "./actions";
import type { DeviceKind } from "./user-agent";

const DEVICE_ICONS: Record<DeviceKind, typeof Smartphone> = {
  mobile: Smartphone,
  tablet: Tablet,
  desktop: Laptop,
  unknown: Monitor,
};

export interface SecuritySectionProps {
  hasPassword: boolean;
  /** Se puede entrar con un código por correo (para describir cómo entra hoy quien no tiene contraseña). */
  codeLogin: boolean;
  sessions: SessionSummary[];
}

/** Lo principal está hecho, pero un móvil perdido seguiría enseñando avisos: hay que decirlo. */
const devicesStillNotified = (t: Translate) =>
  t(
    "La sesión está cerrada en tus otros dispositivos, pero quizá sigan recibiendo avisos. Quítalos en Avisos, en esta pantalla.",
    "You've been signed out on your other devices, but they may still get notifications. Turn them off under Notifications, on this screen.",
  );

export function SecuritySection({ hasPassword, codeLogin, sessions }: SecuritySectionProps) {
  const router = useRouter();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const { t, lang, locale } = useI18n();
  const others = sessions.filter((s) => !s.current).length;

  async function revokeOthers() {
    setRevoking(true);
    const { error } = await callAuth(() => authClient.revokeOtherSessions());
    setRevoking(false);
    if (error) {
      toast.error(authErrorMessage(error, "revokeSessions", lang).message);
      return;
    }
    if (await releaseOtherDevices()) toast.success(t("Has cerrado la sesión en tus otros dispositivos", "You've been signed out on your other devices"), { description: t("Los asistentes conectados siguen teniendo acceso. Puedes quitarlos en esta pantalla.", "Connected assistants still have access. You can remove them on this screen.") });
    else toast.error(devicesStillNotified(t));
    router.refresh();
  }

  return (
    <section aria-labelledby="ajustes-seguridad" className="flex flex-col gap-3">
      <h2 id="ajustes-seguridad" className="px-1 text-sm font-semibold text-fg-muted">
        {t("Seguridad", "Security")}
      </h2>
      <ListGroup>
        <ListRow
          leading={<IconTile icon={KeyRound} size="sm" />}
          title={hasPassword ? t("Cambiar contraseña", "Change password") : t("Crear una contraseña", "Create a password")}
          subtitle={
            hasPassword
              ? t("Necesitarás la actual. Se cerrarán tus otras sesiones y se desconectarán tus asistentes.", "You'll need the current one. Your other sessions will be closed and your assistants disconnected.")
              : codeLogin
                ? t("Ahora entras con un código por correo. Con una contraseña podrás entrar también sin esperar el correo.", "You currently sign in with an email code. With a password you can also sign in without waiting for the email.")
                : t("Con una contraseña podrás entrar también con tu correo.", "With a password you can also sign in with your email.")
          }
          onClick={() => setPasswordOpen(true)}
          chevron
        />
      </ListGroup>

      <ListGroup label={t("Sesiones abiertas", "Open sessions")}>
        {sessions.map((s) => {
          const Icon = DEVICE_ICONS[s.kind];
          return (
            <ListRow
              key={s.id}
              leading={<IconTile icon={Icon} size="sm" color={s.current ? "var(--brand-500)" : "var(--fg-subtle)"} />}
              title={s.label}
              subtitle={
                s.current ? (
                  t("Activa ahora", "Active now")
                ) : (
                  // El servidor y el navegador pueden caer en minutos distintos ("hace 2" / "hace 3").
                  <span suppressHydrationWarning>{`${t("Última actividad", "Last active")} ${formatTimeAgo(s.lastActiveAt, undefined, locale)}`}</span>
                )
              }
              trailing={s.current ? <Badge tone="brand">{t("Este dispositivo", "This device")}</Badge> : undefined}
            />
          );
        })}
      </ListGroup>
      {others > 0 && (
        <Button
          variant="secondary"
          leftIcon={<LogOut aria-hidden />}
          onClick={() => void revokeOthers()}
          loading={revoking}
          className="self-start"
        >
          {t("Cerrar las demás sesiones", "Sign out of other sessions")} ({others})
        </Button>
      )}

      <PasswordSheet
        open={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        hasPassword={hasPassword}
        onDone={() => {
          setPasswordOpen(false);
          router.refresh();
        }}
      />
    </section>
  );
}

type PwField = "currentPassword" | "newPassword" | "confirm";
const PW_ORDER: readonly PwField[] = ["currentPassword", "newPassword", "confirm"];
const PW_ID = "seguridad";

function PasswordSheet({
  open,
  onClose,
  hasPassword,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  hasPassword: boolean;
  onDone: () => void;
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Partial<Record<PwField, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { t, lang } = useI18n();

  function reset() {
    setCurrent("");
    setNext("");
    setConfirm("");
    setErrors({});
    setFormError(null);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const found: Partial<Record<PwField, string>> = {
      currentPassword: hasPassword && !current ? t("Escribe tu contraseña actual.", "Enter your current password.") : undefined,
      newPassword: validateNewPassword(next, lang),
      confirm: !confirm ? t("Repite la contraseña nueva.", "Repeat the new password.") : confirm !== next ? t("Las contraseñas no coinciden.", "The passwords don't match.") : undefined,
    };
    if (!found.newPassword && hasPassword && current && current === next) {
      found.newPassword = t("La contraseña nueva debe ser distinta de la actual.", "The new password must be different from the current one.");
    }
    setErrors(found);
    setFormError(null);
    if (Object.values(found).some(Boolean)) {
      focusFirstInvalid(PW_ORDER, found, PW_ID);
      return;
    }

    setSaving(true);
    if (hasPassword) {
      const { error } = await callAuth(() =>
        authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true }),
      );
      setSaving(false);
      if (error) {
        const info = authErrorMessage(error, "changePassword", lang);
        if (info.field === "currentPassword" || info.field === "newPassword") {
          const fieldErrors = { [info.field]: info.message };
          setErrors(fieldErrors);
          focusFirstInvalid(PW_ORDER, fieldErrors, PW_ID);
        } else setFormError(info.message);
        return;
      }
      if (await releaseOtherDevices()) {
        toast.success(t("Contraseña cambiada", "Password changed"), { description: t("Hemos cerrado la sesión en tus otros dispositivos. Si usabas algún asistente, conéctalo de nuevo.", "We've signed you out on your other devices. If you used an assistant, connect it again.") });
      } else toast.error(devicesStillNotified(t));
    } else {
      let result: Awaited<ReturnType<typeof setPasswordAction>>;
      try {
        result = await setPasswordAction({ newPassword: next });
      } catch {
        setSaving(false);
        setFormError(t("No hay conexión con el servidor. Comprueba tu conexión a internet e inténtalo de nuevo.", "We can't reach the server. Check your internet connection and try again."));
        return;
      }
      setSaving(false);
      if (!result.ok) {
        if (result.fieldErrors?.newPassword) {
          setErrors({ newPassword: result.fieldErrors.newPassword });
          focusFirstInvalid(PW_ORDER, { newPassword: "x" }, PW_ID);
        } else setFormError(result.error);
        return;
      }
      toast.success(t("Contraseña creada", "Password created"), { description: t("Ya puedes entrar también con tu correo y esta contraseña.", "You can now also sign in with your email and this password.") });
    }
    reset();
    onDone();
  }

  return (
    <Sheet
      open={open}
      onClose={() => {
        if (saving) return;
        reset();
        onClose();
      }}
      title={hasPassword ? t("Cambiar contraseña", "Change password") : t("Crear una contraseña", "Create a password")}
      description={
        hasPassword
          ? t("Por seguridad, al cambiarla se cerrará la sesión en tus otros dispositivos.", "For security, changing it will sign you out on your other devices.")
          : t("Podrás entrar con tu correo y esta contraseña, además de con los métodos que ya usas.", "You'll be able to sign in with your email and this password, as well as with the methods you already use.")
      }
      footer={
        <Button type="submit" form="password-form" size="lg" fullWidth loading={saving}>
          {hasPassword ? t("Cambiar contraseña", "Change password") : t("Crear contraseña", "Create password")}
        </Button>
      }
    >
      <form id="password-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormAlert>{formError}</FormAlert>
        {hasPassword && (
          <Field label={t("Contraseña actual", "Current password")} error={errors.currentPassword} id={`${PW_ID}-currentPassword`}>
            <PasswordInput
              name="current-password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              data-autofocus=""
            />
          </Field>
        )}
        <div className="flex flex-col gap-2.5">
          <Field label={t("Contraseña nueva", "New password")} error={errors.newPassword} id={`${PW_ID}-newPassword`}>
            <PasswordInput
              name="new-password"
              autoComplete="new-password"
              maxLength={128}
              aria-describedby={`${PW_ID}-strength`}
              value={next}
              onChange={(e) => setNext(e.target.value)}
              data-autofocus={hasPassword ? undefined : ""}
            />
          </Field>
          <StrengthMeter id={`${PW_ID}-strength`} password={next} />
        </div>
        <Field label={t("Repite la contraseña nueva", "Repeat the new password")} error={errors.confirm} id={`${PW_ID}-confirm`}>
          <PasswordInput
            name="confirm-password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </Field>
      </form>
    </Sheet>
  );
}
