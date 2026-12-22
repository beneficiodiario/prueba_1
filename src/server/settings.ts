import "server-only";
import { z } from "zod";
import { SETTINGS_KEY, kv, userKey } from "@/lib/db";
import type { UserSettings } from "@/lib/db/schema";
import { LOCALES } from "@/lib/i18n";
import { SUPPORTED_CURRENCIES } from "@/lib/money";
import { NOTIFICATION_TYPES } from "@/features/notifications/catalog";

const currencyCodes = SUPPORTED_CURRENCIES.map((c) => c.code) as [string, ...string[]];

export const settingsInputSchema = z.object({
  baseCurrency: z.enum(currencyCodes).optional(),
  locale: z.string().min(2).max(10).optional(),
  aiOcrConsent: z.boolean().optional(),
  onboardingDone: z.boolean().optional(),
  mutedNotifications: z.array(z.enum(NOTIFICATION_TYPES)).optional(),
});
export type SettingsInput = z.infer<typeof settingsInputSchema>;

function defaults(userId: string): UserSettings {
  const now = Date.now();
  return {
    userId,
    baseCurrency: "EUR",
    locale: LOCALES.es,
    aiOcrConsent: false,
    onboardingDone: false,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Preferencias del usuario. Si aún no existen se devuelven los valores por defecto
 * sin escribir nada: la fila se crea la primera vez que cambia algo.
 */
export async function getUserSettings(userId: string): Promise<UserSettings> {
  const stored = await kv.get<UserSettings>(userKey(userId, SETTINGS_KEY));
  return stored ? { ...defaults(userId), ...stored, userId } : defaults(userId);
}

export async function updateUserSettings(userId: string, input: SettingsInput): Promise<UserSettings> {
  const data = settingsInputSchema.parse(input);
  const current = await getUserSettings(userId);
  if (Object.keys(data).length === 0) return current;
  const next: UserSettings = { ...current, ...data, userId, updatedAt: Date.now() };
  await kv.set(userKey(userId, SETTINGS_KEY), next);
  return next;
}
