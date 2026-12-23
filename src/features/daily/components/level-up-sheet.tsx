"use client";

import { useState, useTransition } from "react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Sheet, toast } from "@/components/ui";
import { updateProfileAction } from "@/features/profile/actions";
import { findFrame, frameName } from "@/features/profile/catalog";
import { AvatarFrame } from "@/features/profile/components/avatar-frame";
import { useOwnPhoto } from "@/features/profile/components/own-avatar";
import type { CloseResult } from "../types";

/** Nivel con marco nuevo: se enseña puesto en su foto y se lo puede quedar con un toque. */
export function LevelUpSheet({ result, name, onDone }: { result: CloseResult; name: string; onDone: () => void }) {
  const { t, lang } = useI18n();
  const { src } = useOwnPhoto();
  const [open, setOpen] = useState(true);
  const [saving, startSaving] = useTransition();
  const frameId = result.frames[result.frames.length - 1];
  const frame = findFrame(frameId);
  if (!frame) return null;

  const close = () => {
    setOpen(false);
    // Deja terminar la animación antes de quitarla.
    setTimeout(onDone, 400);
  };

  const wear = () =>
    startSaving(async () => {
      const saved = await updateProfileAction({ frameId });
      if (!saved.ok) {
        toast.error(t("No se ha podido poner el marco", "We couldn’t apply the frame"), { description: saved.error });
        return;
      }
      close();
    });

  return (
    <Sheet
      open={open}
      onClose={close}
      title={t(`Has llegado al nivel ${result.level}`, `You’ve reached level ${result.level}`)}
      description={t(`Te llevas el marco ${frame.name} para tu foto.`, `You’ve earned the ${frameName(frame, lang)} frame for your photo.`)}
      footer={
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Button size="lg" fullWidth loading={saving} onClick={wear} data-autofocus="">
            {t("Ponérmelo", "Wear it")}
          </Button>
          <Button size="lg" variant="ghost" fullWidth onClick={close}>
            {t("Ahora no", "Not now")}
          </Button>
        </div>
      }
    >
      <div className="flex justify-center py-4">
        <AvatarFrame frameId={frameId} size={160} name={name} src={src} />
      </div>
    </Sheet>
  );
}
