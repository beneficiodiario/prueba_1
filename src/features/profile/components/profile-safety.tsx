"use client";

import { useId, useState } from "react";
import { Ban, Flag } from "lucide-react";
import { useAction } from "@/components/host/host";
import { useRouter } from "@/components/host/navigation";
import { useI18n } from "@/components/i18n/provider";
import { Button, ConfirmDialog, Field, FieldError, Select, Sheet, Textarea, toast } from "@/components/ui";
import type { ActionResult } from "@/lib/result";
import { legal } from "@/lib/site";
import { blockProfileAction, reportAction, unblockProfileAction } from "../actions";
import { MAX_REPORT_DETAILS, REPORT_REASONS, needsDetails, type ReportReason, type ReportTarget } from "../report";

const quiet =
  "inline-flex min-h-11 items-center gap-1.5 rounded-pill px-3 text-sm text-fg-subtle underline-offset-4 hover:text-fg hover:underline";

/** El resultado de la acción o, sin conexión, un error que se puede enseñar. */
async function attempt<T>(action: Promise<ActionResult<T>>, offline: string): Promise<ActionResult<T>> {
  return action.catch(() => ({ ok: false, error: offline }));
}

/** Denunciar y, con cuenta, bloquear: al pie de un perfil público. */
export function ProfileSafety({ handle, canBlock }: { handle: string; canBlock: boolean }) {
  return (
    <div className="flex flex-wrap justify-center gap-x-2">
      <ReportProfile handle={handle} signedIn={canBlock} />
      {canBlock && <BlockProfile handle={handle} />}
    </div>
  );
}

export function ReportProfile({ handle, signedIn }: { handle: string; signedIn: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={quiet}>
        <Flag aria-hidden className="size-4" />
        {t("Denunciar este perfil", "Report this profile")}
      </button>
      <ReportSheet open={open} onClose={() => setOpen(false)} target={{ kind: "profile", handle }} signedIn={signedIn} />
    </>
  );
}

export interface ReportSheetProps {
  open: boolean;
  onClose: () => void;
  target: ReportTarget;
  signedIn: boolean;
}

/** Formulario de denuncia. Llega por correo a quien lleva la aplicación. */
export function ReportSheet({ open, onClose, target, signedIn }: ReportSheetProps) {
  const sendReport = useAction(reportAction);
  const { t, lang } = useI18n();
  const formId = useId();
  const [reason, setReason] = useState<ReportReason | "">("");
  const [details, setDetails] = useState("");
  const [errors, setErrors] = useState<{ reason?: string; details?: string; form?: string }>({});
  const [sending, setSending] = useState(false);
  const inAccount = target.kind === "account";
  const detailsRequired = needsDetails(target.kind, reason);

  function close() {
    setReason("");
    setDetails("");
    setErrors({});
    onClose();
  }

  async function submit() {
    if (sending) return;
    if (!reason) {
      setErrors({ reason: t("Elige un motivo.", "Choose a reason.") });
      return;
    }
    if (detailsRequired && !details.trim()) {
      setErrors({ details: t("Cuéntanos qué pasa.", "Tell us what’s wrong.") });
      return;
    }
    setErrors({});
    setSending(true);
    const result = await attempt(sendReport({ target, reason, details }), t("No hemos podido conectar. Inténtalo de nuevo.", "We couldn’t connect. Try again."));
    setSending(false);
    if (!result.ok) {
      setErrors({ ...result.fieldErrors, form: result.fieldErrors ? undefined : result.error });
      return;
    }
    close();
    toast.success(t("Denuncia enviada", "Report sent"), {
      description: t("La revisaremos lo antes posible.", "We’ll review it as soon as we can."),
    });
  }

  return (
    <Sheet
      open={open}
      onClose={sending ? () => {} : close}
      title={
        target.kind === "profile"
          ? t(`Denunciar a @${target.handle}`, `Report @${target.handle}`)
          : t("Denunciar a alguien de esta cuenta", "Report someone on this account")
      }
      description={t("No le diremos a la otra persona quién la ha denunciado.", "We won’t tell the other person who reported them.")}
      footer={
        <Button type="submit" form={formId} size="lg" fullWidth loading={sending}>
          {t("Enviar denuncia", "Send report")}
        </Button>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="flex flex-col gap-5"
      >
        <Field label={inAccount ? t("¿Qué ha pasado?", "What happened?") : t("¿Qué pasa con este perfil?", "What’s wrong with this profile?")} error={errors.reason}>
          <Select
            value={reason}
            onChange={(e) => {
              setReason(e.target.value as ReportReason | "");
              setErrors({});
            }}
          >
            <option value="" disabled>
              {t("Elige un motivo", "Choose a reason")}
            </option>
            {REPORT_REASONS.map((r) => (
              <option key={r.id} value={r.id}>
                {r[lang]}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label={detailsRequired ? t("Detalles", "Details") : t("Detalles (opcional)", "Details (optional)")}
          error={errors.details}
          hint={
            inAccount
              ? t("Di quién ha sido y qué ha hecho. No escribas contraseñas.", "Say who it was and what they did. Don’t include passwords.")
              : t("No escribas contraseñas ni datos privados.", "Don’t include passwords or private data.")
          }
        >
          <Textarea
            rows={4}
            maxLength={MAX_REPORT_DETAILS}
            value={details}
            onChange={(e) => {
              setDetails(e.target.value);
              setErrors({});
            }}
          />
        </Field>
        <p className="text-sm text-fg-muted">
          {inAccount
            ? t(
                "Nos llegará con tu correo, el nombre de la cuenta y quién participa. No enviamos los movimientos.",
                "It will reach us with your email address, the account’s name and who is on it. We don’t send the transactions.",
              )
            : signedIn
              ? t("Nos llegará con tu correo, por si tenemos que contestarte.", "It will reach us with your email address, in case we need to reply.")
              : t(
                  `Nos llegará sin tus datos. Si quieres que te contestemos, escríbenos a ${legal.email}.`,
                  `It will reach us without your details. If you’d like a reply, email us at ${legal.email}.`,
                )}
        </p>
        {errors.form && (
          <div role="alert">
            <FieldError>{errors.form}</FieldError>
          </div>
        )}
      </form>
    </Sheet>
  );
}

function BlockProfile({ handle }: { handle: string }) {
  const blockProfile = useAction(blockProfileAction);
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  async function block() {
    setSaving(true);
    const result = await attempt(blockProfile(handle), t("No hemos podido conectar. Inténtalo de nuevo.", "We couldn’t connect. Try again."));
    setSaving(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setOpen(false);
    toast.success(t(`Has bloqueado a @${handle}`, `You blocked @${handle}`));
    router.refresh();
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={quiet}>
        <Ban aria-hidden className="size-4" />
        {t("Bloquear", "Block")}
      </button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={() => void block()}
        title={t(`¿Bloquear a @${handle}?`, `Block @${handle}?`)}
        description={t(
          "No verás su perfil y, con su cuenta, tampoco verá el tuyo. No podréis uniros a cuentas compartidas de la otra persona; las que ya compartís siguen igual. No le avisamos. Si tu perfil es público, se sigue viendo sin iniciar sesión.",
          "You won’t see their profile and, when signed in, they won’t see yours. Neither of you will be able to join the other’s shared accounts; those you already share stay as they are. We won’t tell them. If your profile is public, it can still be seen when signed out.",
        )}
        confirmLabel={t("Bloquear", "Block")}
        loading={saving}
      />
    </>
  );
}

/** Deshace un bloqueo: en el perfil bloqueado y en la lista de «Mi perfil». */
export function UnblockButton({ blockKey, handle, size = "md" }: { blockKey: string; handle: string; size?: "sm" | "md" }) {
  const unblockProfile = useAction(unblockProfileAction);
  const { t } = useI18n();
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  async function unblock() {
    setSaving(true);
    const result = await attempt(unblockProfile(blockKey), t("No hemos podido conectar. Inténtalo de nuevo.", "We couldn’t connect. Try again."));
    setSaving(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(t(`Has desbloqueado a @${handle}`, `You unblocked @${handle}`));
    router.refresh();
  }

  return (
    <Button variant="secondary" size={size} loading={saving} onClick={() => void unblock()} aria-label={t(`Desbloquear a @${handle}`, `Unblock @${handle}`)}>
      {t("Desbloquear", "Unblock")}
    </Button>
  );
}
