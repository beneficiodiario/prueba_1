"use client";

import { useRef, useState } from "react";
import { useRouter } from "@/components/host/navigation";
import { Link2 } from "lucide-react";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { Button, Field, Input, Sheet, Textarea, toast } from "@/components/ui";
import { ShareLink } from "@/features/profile/components/share-links";
import { dateInTimeZone, formatDate } from "@/lib/dates";
import { site } from "@/lib/site";
import { createSplitLinkAction, revokeSplitLinkAction } from "../actions";
import { LINK_NOTE_MAX, PAYER_NAME_MAX, type SplitView } from "../calc";

/** Crear, volver a crear o anular el enlace con el que cada persona ve su parte. */
export function SplitLinkSheet({ open, onClose, split, defaultPayerName }: { open: boolean; onClose: () => void; split: SplitView; defaultPayerName: string }) {
  const createSplitLink = useAction(createSplitLinkAction);
  const revokeSplitLink = useAction(revokeSplitLinkAction);
  const { t, locale } = useI18n();
  const router = useRouter();
  const [created, setCreated] = useState<{ url: string; expiresAt: number } | null>(null);
  const [payerName, setPayerName] = useState(split.link ? split.link.payerName : defaultPayerName);
  const [note, setNote] = useState(split.link?.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"create" | "revoke" | null>(null);
  const body = useRef<HTMLDivElement>(null);
  /** El botón que se acaba de pulsar desaparece: sin esto el foco sale de la hoja y Escape no la cierra. */
  const keepFocus = () => body.current?.focus({ preventScroll: true });
  const live = created !== null || Boolean(split.link?.live);
  const day = (ms: number) => formatDate(dateInTimeZone(new Date(ms)), "medium", locale);

  async function create() {
    setBusy("create");
    const result = await createSplitLink({ splitId: split.id, payerName, note });
    setBusy(null);
    if (!result.ok) {
      setErrors(result.fieldErrors ?? {});
      toast.error(result.error);
      return;
    }
    setErrors({});
    keepFocus();
    setCreated(result.data);
    router.refresh();
  }

  async function revoke() {
    setBusy("revoke");
    const result = await revokeSplitLink(split.id);
    setBusy(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    keepFocus();
    setCreated(null);
    toast.success(t("Enlace anulado", "Link cancelled"));
    router.refresh();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("Enviar a cada uno su parte", "Send everyone their share")}
      description={t(
        "Un solo enlace para todo el grupo, sin registrarse. Quien lo abra ve el concepto, la fecha, los nombres y la parte del nombre que elija. No ve el total, tu correo ni tus cuentas.",
        "One link for the whole group, with no sign-up. Anyone who opens it sees what it's for, the date, the names and the share of the name they choose. They don't see the total, your email or your accounts.",
      )}
    >
      <div ref={body} tabIndex={-1} className="flex flex-col gap-6 outline-none">
        {created ? (
          <div className="flex flex-col gap-3">
            <ShareLink
              label={t("Enlace del reparto", "Split link")}
              url={created.url}
              what={t("reparto", "split")}
              shareTitle={site.name}
              shareText={t("Mira aquí tu parte y avísame cuando hayas pagado:", "See your share here and let me know once you've paid:")}
            />
            <p className="text-sm text-fg-muted">
              {t(
                `Caduca el ${day(created.expiresAt)}. Cópialo ahora, porque no lo volveremos a enseñar. Cuando alguien diga que ha pagado, tendrás que confirmarlo aquí.`,
                `It expires on ${day(created.expiresAt)}. Copy it now: we won't show it again. When someone says they've paid, you'll have to confirm it here.`,
              )}
            </p>
          </div>
        ) : (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
            className="flex flex-col gap-5"
          >
            {split.link?.live && (
              <p className="rounded-field bg-surface-sunken px-4 py-3 text-sm text-fg-muted">
                {t(
                  `Hay un enlace activo hasta el ${day(split.link.expiresAt)}. Si lo has perdido o quieres cambiar algo, crea otro: el anterior dejará de valer.`,
                  `There's an active link until ${day(split.link.expiresAt)}. If you've lost it or want to change something, create another: the old one will stop working.`,
                )}
              </p>
            )}
            <Field label={t("Tu nombre (opcional)", "Your name (optional)")} hint={t("Para que sepan quién lo pagó.", "So they know who paid.")} error={errors.payerName}>
              <Input value={payerName} onChange={(e) => setPayerName(e.target.value)} maxLength={PAYER_NAME_MAX} autoComplete="given-name" />
            </Field>
            <Field
              label={t("Cómo pagarte (opcional)", "How to pay you (optional)")}
              hint={t("La verá cualquiera que tenga el enlace, aunque se lo reenvíen.", "Anyone with the link will see this, even if it's forwarded to them.")}
              error={errors.note}
            >
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={LINK_NOTE_MAX} rows={2} placeholder={t("Por Bizum, como siempre", "By bank transfer, as usual")} />
            </Field>
            <Button type="submit" size="lg" fullWidth leftIcon={<Link2 />} loading={busy === "create"}>
              {split.link?.live ? t("Crear otro enlace", "Create another link") : t("Crear enlace", "Create link")}
            </Button>
          </form>
        )}
        {live && (
          <Button variant="ghost-danger" size="sm" loading={busy === "revoke"} onClick={revoke} className="self-center">
            {t("Anular enlace", "Cancel link")}
          </Button>
        )}
      </div>
    </Sheet>
  );
}
