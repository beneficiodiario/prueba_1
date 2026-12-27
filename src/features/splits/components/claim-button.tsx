"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/components/i18n/provider";
import { Button, toast } from "@/components/ui";
import { claimPaidAction } from "../public-actions";

/** «Ya he pagado» en la página pública. Al responder el servidor, la página se vuelve a pintar con el estado nuevo. */
export function ClaimButton({ token, personId, again }: { token: string; personId: string; again: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [sending, startTransition] = useTransition();

  function claim() {
    startTransition(async () => {
      const result = await claimPaidAction(token, personId).catch(() => null);
      if (!result) {
        toast.error(t("No hemos podido conectar. Inténtalo de nuevo.", "We couldn't connect. Try again."));
        return;
      }
      if (!result.ok) toast.error(result.error);
      router.refresh();
    });
  }

  return (
    <Button size="lg" fullWidth loading={sending} onClick={claim}>
      {again ? t("Volver a avisar", "Tell them again") : t("Ya he pagado", "I've paid")}
    </Button>
  );
}
