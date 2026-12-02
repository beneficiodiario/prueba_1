"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Laptop, LogOut, Monitor, Smartphone, Tablet } from "lucide-react";
import { Badge, Button, Field, IconTile, ListGroup, ListRow, Sheet, toast } from "@/components/ui";
import { authErrorMessage, callAuth } from "@/features/auth/errors";
import { FormAlert, focusFirstInvalid } from "@/features/auth/form-alert";
import { PasswordInput } from "@/features/auth/password-input";
import { StrengthMeter } from "@/features/auth/strength-meter";
import { validateNewPassword } from "@/features/auth/validation";
import { authClient } from "@/lib/auth-client";
import { formatTimeAgo } from "@/lib/dates";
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

export function SecuritySection({ hasPassword, codeLogin, sessions }: SecuritySectionProps) {
  const router = useRouter();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const others = sessions.filter((s) => !s.current).length;

  async function revokeOthers() {
    setRevoking(true);
    const { error } = await callAuth(() => authClient.revokeOtherSessions());
    setRevoking(false);
    if (error) {
      toast.error(authErrorMessage(error, "revokeSessions").message);
      return;
    }
    toast.success("Has cerrado la sesión en tus otros dispositivos");
    router.refresh();
  }

  return (
    <section aria-labelledby="ajustes-seguridad" className="flex flex-col gap-3">
      <h2 id="ajustes-seguridad" className="px-1 text-sm font-semibold text-fg-muted">
        Seguridad
      </h2>
      <ListGroup>
        <ListRow
          leading={<IconTile icon={KeyRound} size="sm" />}
          title={hasPassword ? "Cambiar contraseña" : "Crear una contraseña"}
          subtitle={
            hasPassword
              ? "Necesitarás la actual. Se cerrarán tus otras sesiones."
              : codeLogin
                ? "Ahora entras con un código por correo. Con una contraseña podrás entrar también sin esperar el correo."
                : "Con una contraseña podrás entrar también con tu correo."
          }
          onClick={() => setPasswordOpen(true)}
          chevron
        />
      </ListGroup>

      <ListGroup label="Sesiones abiertas">
        {sessions.map((s) => {
          const Icon = DEVICE_ICONS[s.kind];
          return (
            <ListRow
              key={s.id}
              leading={<IconTile icon={Icon} size="sm" color={s.current ? "var(--brand-500)" : "var(--fg-subtle)"} />}
              title={s.label}
              subtitle={s.current ? "Activa ahora" : `Última actividad ${formatTimeAgo(s.lastActiveAt)}`}
              trailing={s.current ? <Badge tone="brand">Este dispositivo</Badge> : undefined}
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
          Cerrar las demás sesiones ({others})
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
      currentPassword: hasPassword && !current ? "Escribe tu contraseña actual." : undefined,
      newPassword: validateNewPassword(next),
      confirm: !confirm ? "Repite la contraseña nueva." : confirm !== next ? "Las contraseñas no coinciden." : undefined,
    };
    if (!found.newPassword && hasPassword && current && current === next) {
      found.newPassword = "La contraseña nueva debe ser distinta de la actual.";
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
        const info = authErrorMessage(error, "changePassword");
        if (info.field === "currentPassword" || info.field === "newPassword") {
          const fieldErrors = { [info.field]: info.message };
          setErrors(fieldErrors);
          focusFirstInvalid(PW_ORDER, fieldErrors, PW_ID);
        } else setFormError(info.message);
        return;
      }
      toast.success("Contraseña cambiada", { description: "Hemos cerrado la sesión en tus otros dispositivos." });
    } else {
      let result: Awaited<ReturnType<typeof setPasswordAction>>;
      try {
        result = await setPasswordAction({ newPassword: next });
      } catch {
        setSaving(false);
        setFormError("No hay conexión con el servidor. Comprueba tu conexión a internet e inténtalo de nuevo.");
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
      toast.success("Contraseña creada", { description: "Ya puedes entrar también con tu correo y esta contraseña." });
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
      title={hasPassword ? "Cambiar contraseña" : "Crear una contraseña"}
      description={
        hasPassword
          ? "Por seguridad, al cambiarla se cerrará la sesión en tus otros dispositivos."
          : "Podrás entrar con tu correo y esta contraseña, además de con los métodos que ya usas."
      }
      footer={
        <Button type="submit" form="password-form" size="lg" fullWidth loading={saving}>
          {hasPassword ? "Cambiar contraseña" : "Crear contraseña"}
        </Button>
      }
    >
      <form id="password-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormAlert>{formError}</FormAlert>
        {hasPassword && (
          <Field label="Contraseña actual" error={errors.currentPassword} id={`${PW_ID}-currentPassword`}>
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
          <Field label="Contraseña nueva" error={errors.newPassword} id={`${PW_ID}-newPassword`}>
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
        <Field label="Repite la contraseña nueva" error={errors.confirm} id={`${PW_ID}-confirm`}>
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
