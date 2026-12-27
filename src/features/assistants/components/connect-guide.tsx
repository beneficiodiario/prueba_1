"use client";

import { useRef, useState, type ReactNode } from "react";
import { Copy } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, Field, Input, SegmentedControl, toast } from "@/components/ui";
import type { Translate } from "@/lib/i18n";
import { site } from "@/lib/site";

type Guide = "claude" | "chatgpt" | "otro";

const OUTSIDE = "font-medium text-brand-fg underline underline-offset-2";

function Outside({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={OUTSIDE}>
      {children}
    </a>
  );
}

const lastStep = (t: Translate) => t(`Entra en ${site.name}, marca lo que quieras permitirle y pulsa «Permitir lo marcado».`, `Sign in to ${site.name}, tick what you want to allow and press “Allow what I've ticked”.`);

function stepsFor(guide: Guide, url: string, t: Translate): { steps: ReactNode[]; note: string } {
  switch (guide) {
    case "claude":
      return {
        steps: [
          <>
            {t("Abre los conectores en ", "Open the connectors at ")}
            <Outside href="https://claude.ai/customize/connectors">claude.ai/customize/connectors</Outside>.
          </>,
          t("Pulsa «+» y elige «Add custom connector» (añadir un conector propio).", "Press “+” and choose “Add custom connector”."),
          t(`Pega la dirección de arriba, ponle el nombre ${site.name} y añádelo.`, `Paste the address above, name it ${site.name} and add it.`),
          lastStep(t),
          t("En una conversación, abre «+», entra en «Connectors» y actívalo.", "In a conversation, open “+”, go to “Connectors” and turn it on."),
        ],
        note: t(
          "Después también funciona en la aplicación del móvil. En una cuenta de empresa lo tiene que añadir antes quien la administra.",
          "Afterwards it also works in the mobile app. In a company account, whoever manages it has to add it first.",
        ),
      };
    case "chatgpt":
      return {
        steps: [
          <>
            {t("En el ordenador, abre ", "On a computer, open ")}
            <Outside href="https://chatgpt.com/plugins">chatgpt.com/plugins</Outside>
            {t(", pulsa «+» y elige «Add custom MCP server».", ", press “+” and choose “Add custom MCP server”.")}
          </>,
          t(`Ponle el nombre ${site.name}, pega la dirección de arriba y elige «OAuth».`, `Name it ${site.name}, paste the address above and choose “OAuth”.`),
          t("Acepta el aviso de que es un servidor propio y créalo.", "Accept the notice that it's a custom server and create it."),
          lastStep(t),
        ],
        note: t("No todos los planes de ChatGPT lo permiten. Si no ves esa opción, el tuyo no la incluye.", "Not every ChatGPT plan allows it. If you don't see that option, yours doesn't include it."),
      };
    case "otro":
      return {
        steps: [
          t("Busca en sus ajustes cómo añadir un servidor MCP remoto (HTTP).", "Look in its settings for how to add a remote MCP server (HTTP)."),
          t("Pega la dirección de arriba. Si pregunta cómo identificarse, elige OAuth.", "Paste the address above. If it asks how to sign in, choose OAuth."),
          lastStep(t),
          <>
            {t("En Claude Code basta con este comando y después ", "In Claude Code, this command is enough, followed by ")}
            <code>/mcp</code>:
            <code className="mt-2 block rounded-field bg-surface-sunken px-3 py-2 text-sm [overflow-wrap:anywhere]">{`claude mcp add --transport http velora ${url}`}</code>
          </>,
        ],
        note: t("No hace falta ninguna clave: si un programa te la pide, no es compatible.", "No key is needed: if a program asks you for one, it isn't compatible."),
      };
  }
}

/** Dirección del servidor y pasos para conectarlo, según el asistente. */
export function ConnectGuide({ url }: { url: string }) {
  const { t } = useI18n();
  const [guide, setGuide] = useState<Guide>("claude");
  const input = useRef<HTMLInputElement>(null);
  const { steps, note } = stepsFor(guide, url, t);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("Dirección copiada", "Address copied"));
    } catch {
      // Sin permiso de portapapeles: se deja seleccionada para copiarla a mano.
      input.current?.focus();
      input.current?.select();
    }
  }

  return (
    <Card className="flex flex-col gap-5 p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field label={t("Dirección para tu asistente", "Address for your assistant")} className="min-w-0 flex-1">
          <Input ref={input} value={url} readOnly onFocus={(e) => e.target.select()} />
        </Field>
        <Button variant="secondary" leftIcon={<Copy aria-hidden />} onClick={() => void copy()}>
          {t("Copiar", "Copy")}
        </Button>
      </div>
      <SegmentedControl
        fullWidth
        ariaLabel={t("Asistente", "Assistant")}
        value={guide}
        onChange={setGuide}
        options={[
          { value: "claude", label: "Claude" },
          { value: "chatgpt", label: "ChatGPT" },
          { value: "otro", label: t("Otro", "Other") },
        ]}
      />
      <ol className="flex flex-col gap-3">
        {steps.map((step, i) => (
          <li key={i} className="flex gap-3 text-[15px] leading-snug text-fg">
            <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-500/12 text-[13px] font-semibold text-brand-fg">
              {i + 1}
            </span>
            <span className="min-w-0 flex-1 pt-0.5">{step}</span>
          </li>
        ))}
      </ol>
      <p className="text-sm text-fg-muted">{note}</p>
    </Card>
  );
}
