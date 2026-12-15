"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { isAPIError } from "better-auth/api";
import { z } from "zod";
import { currentLang, tr } from "@/server/i18n";
import { authErrorMessage } from "@/features/auth/errors";
import { auth } from "@/lib/auth";
import { SUPPORTED_CURRENCIES } from "@/lib/money";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { ApiError, parseOrThrow, runAction } from "@/server/api";
import { requireUser } from "@/server/session";
import { updateUserSettings } from "@/server/settings";
import { isAiOcrAvailable } from "./ai";

const currencyCodes = SUPPORTED_CURRENCIES.map((c) => c.code) as [string, ...string[]];

const currencySchema = z.object({
  baseCurrency: z.enum(currencyCodes, { error: () => tr("Elige una de las monedas de la lista.", "Choose one of the currencies on the list.") }),
});

/** Cambia la moneda principal (en la que se muestran totales y patrimonio). */
export async function updateBaseCurrencyAction(input: unknown): Promise<ActionResult<{ baseCurrency: string }>> {
  return runAction(async () => {
    const user = await requireUser();
    const { baseCurrency } = parseOrThrow(currencySchema, input);
    const settings = await updateUserSettings(user.id, { baseCurrency });
    revalidatePath(routes.app, "layout");
    return { baseCurrency: settings.baseCurrency };
  });
}

const aiConsentSchema = z.object({ aiOcrConsent: z.boolean({ error: () => tr("Valor no válido.", "Invalid value.") }) });

/** Consentimiento para enviar la foto del ticket a la IA (solo se puede activar si el servidor tiene IA). */
export async function updateAiConsentAction(input: unknown): Promise<ActionResult<{ aiOcrConsent: boolean }>> {
  return runAction(async () => {
    const user = await requireUser();
    const { aiOcrConsent } = parseOrThrow(aiConsentSchema, input);
    if (aiOcrConsent && !isAiOcrAvailable()) {
      throw new ApiError(400, tr("La lectura con IA no está disponible en este servidor.", "AI reading isn't available on this server."));
    }
    const settings = await updateUserSettings(user.id, { aiOcrConsent });
    revalidatePath(routes.settings);
    revalidatePath(routes.scan);
    return { aiOcrConsent: settings.aiOcrConsent };
  });
}

const setPasswordSchema = z.object({
  newPassword: z
    .string({ error: () => tr("Elige una contraseña.", "Choose a password.") })
    .min(8, { error: () => tr("La contraseña debe tener al menos 8 caracteres.", "Your password must be at least 8 characters long.") })
    .max(128, {
      error: () => tr("La contraseña es demasiado larga: usa como máximo 128 caracteres.", "Your password is too long: use 128 characters at most."),
    }),
});

/**
 * Añade una contraseña a una cuenta sin ella (creada con un código por correo, Google o X).
 * better-auth 1.7 solo expone `setPassword` en el servidor (`auth.api.setPassword`, con la
 * cookie de sesión). Después se podrá entrar también con correo + contraseña.
 */
export async function setPasswordAction(input: unknown): Promise<ActionResult<{ ok: true }>> {
  return runAction(async () => {
    await requireUser();
    const { newPassword } = parseOrThrow(setPasswordSchema, input);
    try {
      await auth.api.setPassword({ body: { newPassword }, headers: await headers() });
    } catch (error) {
      if (isAPIError(error)) {
        const info = authErrorMessage({ code: error.body?.code, status: error.statusCode }, "setPassword", currentLang());
        throw new ApiError(error.statusCode >= 500 ? 500 : 400, info.message, info.field ? { newPassword: info.message } : undefined);
      }
      throw error;
    }
    revalidatePath(routes.settings);
    return { ok: true as const };
  });
}
