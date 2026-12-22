"use client";

import { useTransition } from "react";
import { useI18n } from "@/components/i18n/provider";
import { Button, toast } from "@/components/ui";
import { hideGuideAction } from "../actions";

export function HideGuideButton({ className }: { className?: string }) {
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();

  const hide = () =>
    startTransition(async () => {
      const result = await hideGuideAction();
      if (!result.ok) toast.error(result.error);
    });

  return (
    <Button variant="ghost" size="sm" loading={pending} onClick={hide} aria-label={t("Ocultar la guía", "Hide the guide")} className={className}>
      {t("Ocultar", "Hide")}
    </Button>
  );
}
