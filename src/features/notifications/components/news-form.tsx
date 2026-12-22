"use client";

import { useState, useTransition } from "react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, ConfirmDialog, Field, Input, SegmentedControl, Select, Textarea, toast } from "@/components/ui";
import { sendNewsAction } from "../actions";
import { NEWS_BODY_MAX, NEWS_TARGETS, NEWS_TITLE_MAX, type NewsAudience } from "../catalog";

const EMPTY = { titleEs: "", bodyEs: "", titleEn: "", bodyEn: "", target: "inicio" };
type Texts = typeof EMPTY;

export function NewsForm({ counts }: { counts: { web: number; android: number } }) {
  const { t } = useI18n();
  const [texts, setTexts] = useState<Texts>(EMPTY);
  const [audience, setAudience] = useState<NewsAudience>("all");
  /** Identifica este aviso: si se pulsa dos veces o se reintenta, el servidor no lo repite. */
  const [id, setId] = useState(() => crypto.randomUUID());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const reach = audience === "all" ? counts.web + counts.android : counts[audience];

  const field = (name: keyof Texts) => ({
    value: texts[name],
    onChange: (e: { target: { value: string } }) => setTexts((prev) => ({ ...prev, [name]: e.target.value })),
  });

  function send(mode: "test" | "send") {
    setConfirming(false);
    startTransition(async () => {
      const result = await sendNewsAction({ ...texts, audience, id }, mode);
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      setErrors({});
      const { sent, failed, pending: left } = result.data;
      const missed = failed + left;
      toast.success(t(`Enviado a ${sent} dispositivos`, `Sent to ${sent} devices`), {
        description: missed > 0 ? t(`${missed} no se han podido avisar. Mira los registros de Vercel.`, `${missed} couldn’t be reached. Check the Vercel logs.`) : undefined,
      });
      if (mode === "send") {
        setTexts(EMPTY);
        setId(crypto.randomUUID());
      }
    });
  }

  return (
    <form
      className="flex flex-col gap-6"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setConfirming(true);
      }}
    >
      {(["Es", "En"] as const).map((lang) => (
        <Card key={lang} className="flex flex-col gap-4">
          <h2 className="text-[15px] font-semibold text-fg">{lang === "Es" ? t("En español", "In Spanish") : t("En inglés", "In English")}</h2>
          <Field label={t("Título", "Title")} error={errors[`title${lang}`]} hint={`${texts[`title${lang}`].length}/${NEWS_TITLE_MAX}`}>
            <Input lang={lang.toLowerCase()} maxLength={NEWS_TITLE_MAX} autoComplete="off" {...field(`title${lang}`)} />
          </Field>
          <Field label={t("Texto", "Text")} error={errors[`body${lang}`]} hint={`${texts[`body${lang}`].length}/${NEWS_BODY_MAX}`}>
            <Textarea lang={lang.toLowerCase()} maxLength={NEWS_BODY_MAX} {...field(`body${lang}`)} />
          </Field>
        </Card>
      ))}
      <Field label={t("Qué abre al tocarlo", "What it opens when tapped")}>
        <Select {...field("target")}>
          {NEWS_TARGETS.map((target) => (
            <option key={target.id} value={target.id}>
              {target.label}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-fg">{t("Quién lo recibe", "Who gets it")}</p>
        <SegmentedControl<NewsAudience>
          ariaLabel={t("Quién lo recibe", "Who gets it")}
          fullWidth
          value={audience}
          onChange={setAudience}
          options={[
            { value: "all", label: t("Todos", "Everyone") },
            { value: "web", label: t("Web", "Web") },
            { value: "android", label: "Android" },
          ]}
        />
        <p className="text-sm text-fg-muted">
          {t(
            `${reach === 1 ? "Hasta 1 dispositivo" : `Hasta ${reach} dispositivos`}. Quien haya apagado «Novedades de Velora» no lo recibe.`,
            `${reach === 1 ? "Up to 1 device" : `Up to ${reach} devices`}. People who turned off “Velora news” won’t get it.`,
          )}
        </p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" variant="secondary" disabled={pending} onClick={() => send("test")}>
          {t("Probar en mis dispositivos", "Test on my devices")}
        </Button>
        <Button type="submit" disabled={reach === 0} loading={pending}>
          {t("Enviar", "Send")}
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => send("send")}
        title={t(`¿Enviar a ${reach} dispositivos?`, `Send to ${reach} devices?`)}
        description={t("Un aviso enviado no se puede retirar.", "A notification can’t be taken back once sent.")}
        confirmLabel={t("Enviar", "Send")}
        tone="brand"
      />
    </form>
  );
}
