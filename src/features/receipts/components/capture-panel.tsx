"use client";

import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { Camera, Images, LockKeyhole, ImageUp } from "lucide-react";
import { motion } from "motion/react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";

interface CapturePanelProps {
  onFile: (file: File) => void;
  /** Se llama cuando la persona va a elegir foto: buen momento para precargar el OCR. */
  onIntent: () => void;
  error?: string | null;
  aside?: ReactNode;
  /** La persona aceptó la IA: los tickets dudosos se envían para mejorarlos (el texto de privacidad lo dice). */
  aiAutoUpload?: boolean;
}

/** Captura: un botón grande que abre la cámara, galería y arrastrar/pegar en escritorio. */
export function CapturePanel({ onFile, onIntent, error, aside, aiAutoUpload = false }: CapturePanelProps) {
  const { t } = useI18n();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const reduced = useReducedMotion();

  // Pegar una imagen (Ctrl+V / Cmd+V) en escritorio.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (file) {
        e.preventDefault();
        onFile(file);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [onFile]);

  const pick = (input: HTMLInputElement | null) => {
    onIntent();
    input?.click();
  };

  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) onFile(file);
  };

  return (
    <section
      aria-label={t("Hacer foto del ticket", "Take a photo of the receipt")}
      onDragOver={(e) => {
        if ([...e.dataTransfer.items].some((i) => i.kind === "file")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) onFile(file);
      }}
      className={cn(
        "relative overflow-hidden rounded-blob border bg-surface p-5 shadow-e2 transition-[border-color,box-shadow] duration-300 sm:p-8",
        dragging ? "border-brand-500 shadow-glow" : "border-line",
      )}
    >
      {/* Visor: el elemento memorable de la pantalla. */}
      <div className="relative mx-auto flex aspect-[4/3] w-full max-w-sm items-center justify-center sm:aspect-[16/10]">
        <div aria-hidden className="absolute inset-4 rounded-[36px] bg-brand-gradient opacity-[0.10] blur-2xl" />
        <Corner className="left-0 top-0" />
        <Corner className="right-0 top-0 rotate-90" />
        <Corner className="bottom-0 right-0 rotate-180" />
        <Corner className="bottom-0 left-0 -rotate-90" />
        <motion.div
          aria-hidden
          className="relative flex h-[72%] w-[46%] flex-col gap-2 rounded-2xl bg-surface-sunken p-3 shadow-e1"
          initial={reduced ? false : { y: 8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        >
          <span className="mx-auto h-2 w-1/2 rounded-pill bg-fg-subtle/30" />
          {[80, 64, 72, 56, 68].map((w, i) => (
            <span key={i} className="flex justify-between gap-2">
              <span className="h-1.5 rounded-pill bg-fg-subtle/20" style={{ width: `${w - 30}%` }} />
              <span className="h-1.5 w-[18%] rounded-pill bg-fg-subtle/25" />
            </span>
          ))}
          <span className="mt-auto flex justify-between gap-2">
            <span className="h-2.5 w-[30%] rounded-pill bg-brand-500/40" />
            <span className="h-2.5 w-[26%] rounded-pill bg-brand-500/60" />
          </span>
          {!reduced && (
            <span
              className="pointer-events-none absolute inset-x-1 top-2 h-0.5 animate-scan rounded-pill bg-brand-500 shadow-[0_0_14px_2px_rgb(0_180_216/0.55)]"
              style={{ ["--scan-travel" as string]: "150px" }}
            />
          )}
        </motion.div>
      </div>

      <div className="mx-auto mt-4 flex max-w-sm flex-col gap-3">
        <Button
          size="lg"
          fullWidth
          leftIcon={<Camera aria-hidden />}
          onClick={() => pick(cameraRef.current)}
          className="shadow-glow"
        >
          {t("Hacer foto", "Take photo")}
        </Button>
        <Button variant="secondary" fullWidth leftIcon={<Images aria-hidden />} onClick={() => pick(galleryRef.current)}>
          {t("Elegir de la galería", "Choose from gallery")}
        </Button>
        <p className="hidden items-center justify-center gap-2 text-sm text-fg-subtle lg:flex">
          <ImageUp aria-hidden className="size-4" />
          {t("También puedes arrastrar la foto aquí o pegarla", "You can also drag the photo here or paste it")}
        </p>
      </div>

      {error && (
        <p role="alert" className="mx-auto mt-4 max-w-sm rounded-2xl bg-danger/10 px-4 py-3 text-sm text-danger-fg">
          {error}
        </p>
      )}

      <p className="mx-auto mt-5 flex max-w-sm items-start gap-2.5 text-[13px] leading-snug text-fg-muted">
        <LockKeyhole aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-fg" />
        {aiAutoUpload
          ? t(
            "La lectura se hace en tu dispositivo. Como tienes activada la lectura con IA, si un ticket no se lee bien enviaremos su foto para mejorarla. Puedes desactivarlo en Ajustes.",
            "Receipts are read on your device. As you’ve turned on AI reading, if a receipt isn’t read well we’ll send its photo to improve it. You can turn this off in Settings.",
          )
          : t(
            "La lectura se hace en tu dispositivo: la foto no sale de tu móvil hasta que guardas el gasto.",
            "Receipts are read on your device: the photo doesn’t leave your phone until you save the expense.",
          )}
      </p>
      {aside}

      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={onChange} />
      <input ref={galleryRef} type="file" accept="image/*,.heic,.heif" className="sr-only" tabIndex={-1} aria-hidden onChange={onChange} />
    </section>
  );
}

function Corner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("absolute size-10 rounded-tl-[22px] border-l-[3px] border-t-[3px] border-brand-500/70", className)}
    />
  );
}
