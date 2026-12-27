"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, KeyRound } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, CardTitle, Field, Input, SegmentedControl, toast } from "@/components/ui";
import type { I18n } from "@/lib/i18n";
import { createCaptureDeviceAction } from "../actions";
import { CAPTURE_PATH, DEVICE_NAME_MAX } from "../limits";
import { CopyField } from "./copy-field";

type Guide = "card" | "voice";

/**
 * Pasos en la app Atajos. Lo que va entre comillas son nombres de la guía de Apple (support.apple.com/guide/shortcuts,
 * leída el 27-dic-2026 en español y en inglés). Apple no documenta las cabeceras de «Obtener contenido de URL» ni qué
 * detalles trae «Transacción»: esos pasos se cuentan sin comillas y la pantalla lo avisa.
 */
function stepsOf(guide: Guide, t: I18n["t"]): string[] {
  const request = [
    t("En esa acción pon la dirección de Velora, pulsa «Mostrar más» y cambia GET por POST.", "In that action, enter Velora's address, tap “Show More” and change GET to POST."),
    t("Añade una cabecera: de nombre, Authorization; de valor, el código de este iPhone.", "Add a header: for its name, Authorization; for its value, this iPhone's code."),
  ];
  if (guide === "card") {
    return [
      t("En la app Atajos abre «Automatización». Si ya tienes alguna, pulsa +. Después, «Crear automatización personal».", "In the Shortcuts app, open “Automation”. If you already have one, tap +. Then “Create Personal Automation”."),
      t("Elige «Transacción». En «Cuando acerco el dispositivo», selecciona tu tarjeta y pulsa «Siguiente».", "Choose “Transaction”. Under “When I tap”, select your card and tap “Next”."),
      t("Crea una automatización en blanco, pulsa «Añadir acción» y busca «Obtener contenido de URL».", "Create a blank automation, tap “Add Action” and search for “Get Contents of URL”."),
      ...request,
      t("En «Cuerpo de la solicitud» deja JSON y añade dos campos de texto: amount y merchant.", "Under “Request Body”, keep JSON and add two text fields: amount and merchant."),
      t(
        "En cada campo pon la variable «Entrada de atajo». Tócala para elegir qué detalle usa: el importe en amount y el comercio en merchant.",
        "In each field, insert the “Shortcut Input” variable. Tap it to choose which detail it uses: the amount in amount and the merchant in merchant.",
      ),
      t("Guárdala, vuelve a abrirla, desactiva «Solicitar confirmación» y toca «No solicitar».", "Save it, open it again, turn off “Ask Before Running” and tap “Don't Ask”."),
    ];
  }
  return [
    t("En la app Atajos crea un atajo y llámalo Apuntar gasto.", "In the Shortcuts app, create a shortcut and call it Add expense."),
    t("Añade «Solicitar entrada», configúrala como «Número» y escribe la pregunta: ¿Cuánto?", "Add “Ask for Input”, set it to “Number” and type the question: How much?"),
    t("Añade otra «Solicitar entrada», esta de texto: ¿En qué?", "Add another “Ask for Input”, this one for text: On what?"),
    t("Añade la acción «Obtener contenido de URL».", "Add the “Get Contents of URL” action."),
    ...request,
    t("En «Cuerpo de la solicitud» deja JSON y añade dos campos de texto: amount y concept.", "Under “Request Body”, keep JSON and add two text fields: amount and concept."),
    t(
      "Con «Seleccionar variable», pon en amount la respuesta a la primera pregunta y en concept la de la segunda.",
      "With “Select Variable”, put the answer to the first question in amount and the second one in concept.",
    ),
    t("Activa Siri y di el nombre del atajo.", "Activate Siri and say the shortcut's name."),
  ];
}

/** Código del iPhone y guía para la app Atajos. El código se enseña una vez y no se puede volver a ver. */
export function IphonePanel({ appUrl, onIphone }: { appUrl: string; onIphone: boolean }) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [name, setName] = useState("iPhone");
  const [error, setError] = useState<string | undefined>();
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useState<Guide>("card");

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const result = await createCaptureDeviceAction({ name, platform: "iphone", timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }).catch(() => null);
    setBusy(false);
    if (!result?.ok) {
      setError(result?.fieldErrors?.name);
      toast.error(result?.error ?? t("No hemos podido crearlo. Comprueba tu conexión.", "We couldn't create it. Check your connection."));
      return;
    }
    setError(undefined);
    setToken(result.data.token);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <Card as="section" className="flex flex-col gap-4">
        <CardTitle>{t("1. El código de tu iPhone", "1. Your iPhone's code")}</CardTitle>
        {token ? (
          <>
            <p role="status" className="rounded-2xl bg-warning/14 px-4 py-3 text-sm text-warning-fg">
              {t("Cópialo ahora: al salir de esta pantalla no se vuelve a enseñar. No se lo des a nadie.", "Copy it now: it won't be shown again once you leave this screen. Don't give it to anyone.")}
            </p>
            <CopyField label={t("Valor de la cabecera", "Header value")} value={`Bearer ${token}`} />
          </>
        ) : (
          <>
            <p className="text-[15px] text-fg-muted">
              {t(
                "Con él, la app Atajos deja tus pagos en la bandeja. No sirve para entrar en tu cuenta ni para ver nada, y puedes quitarlo cuando quieras.",
                "With it, the Shortcuts app leaves your payments in the inbox. It can't be used to sign in to your account or see anything, and you can remove it at any time.",
              )}
              {!onIphone && ` ${t("Ábrelo en el iPhone para copiarlo sin escribirlo.", "Open this on your iPhone so you can copy it instead of typing it.")}`}
            </p>
            <form noValidate onSubmit={(e) => void create(e)} className="flex flex-col gap-4">
              <Field label={t("Nombre del móvil", "Phone name")} error={error}>
                <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={DEVICE_NAME_MAX} autoComplete="off" enterKeyHint="done" />
              </Field>
              <Button type="submit" loading={busy} leftIcon={<KeyRound aria-hidden />} className="self-start">
                {t("Crear código", "Create code")}
              </Button>
            </form>
          </>
        )}
      </Card>

      <Card as="section" className="flex flex-col gap-5">
        <CardTitle>{t("2. La app Atajos", "2. The Shortcuts app")}</CardTitle>
        <SegmentedControl<Guide>
          ariaLabel={t("Qué quieres preparar", "What you want to set up")}
          fullWidth
          value={guide}
          onChange={setGuide}
          options={[
            { value: "card", label: t("Al pagar", "When you pay") },
            { value: "voice", label: t("Con Siri", "With Siri") },
          ]}
        />
        <CopyField label={t("Dirección de Velora", "Velora's address")} value={`${appUrl}${CAPTURE_PATH}`} />
        <ol className="flex flex-col gap-3.5">
          {stepsOf(guide, t).map((step, i) => (
            <li key={i} className="flex gap-3 text-[15px] leading-relaxed">
              <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-500/12 font-display text-sm font-semibold text-brand-fg">
                {i + 1}
              </span>
              <span className="min-w-0 pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
        <div className="flex flex-col gap-2 border-t border-line pt-4 text-sm leading-relaxed text-fg-muted">
          <p>
            {guide === "card"
              ? t(
                  "Pruébalo con un pago pequeño. Apple no explica qué datos trae cada transacción ni el paso de la cabecera, así que en tu versión pueden llamarse de otra forma. También puede avisar de un pago que al final se rechaza: confirma solo los que se hayan cobrado.",
                  "Try it with a small payment. Apple doesn't document what data each transaction carries or the header step, so names may differ in your version. It may also report a payment that ends up declined: only confirm the ones that went through.",
                )
              : t(
                  "Apple no explica el paso de la cabecera ni si Siri lee las preguntas en voz alta: si no lo hace, contesta en la pantalla.",
                  "Apple doesn't document the header step or whether Siri reads the questions aloud: if it doesn't, answer on the screen.",
                )}
          </p>
          <a
            href={`https://support.apple.com/${lang === "es" ? "es-es" : "en-gb"}/guide/shortcuts/${guide === "card" ? "apd65c67538a" : "apd07c25bb38"}/ios`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 self-start font-medium text-brand-fg underline-offset-2 hover:underline"
          >
            {t("Ayuda de Apple", "Apple's guide")}
            <ExternalLink aria-hidden className="size-4" />
          </a>
        </div>
      </Card>
    </div>
  );
}
