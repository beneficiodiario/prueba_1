import { describe, expect, it } from "vitest";
import { createTestUser, setupTestDb } from "@/test/db";
import { getUserSettings, updateUserSettings } from "@/server/settings";
import { GUIDE_SINCE, guideStatus, type GuideInput } from "./guide";

const NONE = { expense: false, investment: false, wallet: false };
const status = (input: Partial<GuideInput>) =>
  guideStatus({ done: false, accountCreatedAt: GUIDE_SINCE + 1, empty: false, loadFailed: false, steps: NONE, ...input });

describe("guideStatus", () => {
  it("en una cuenta vacía es lo principal, también si es anterior al estreno", () => {
    expect(status({ empty: true })).toBe("start");
    expect(status({ empty: true, accountCreatedAt: GUIDE_SINCE - 1 })).toBe("start");
  });

  it("una cuenta anterior con datos no ve nada nuevo", () => {
    expect(status({ accountCreatedAt: GUIDE_SINCE - 1, steps: { ...NONE, expense: true } })).toBe("hidden");
    expect(status({ accountCreatedAt: 0 })).toBe("hidden");
    expect(status({ accountCreatedAt: Number.NaN })).toBe("hidden");
  });

  it("tras el primer dato sigue en pequeño hasta completar los tres pasos", () => {
    expect(status({ steps: { ...NONE, expense: true } })).toBe("progress");
    expect(status({ steps: { expense: true, investment: true, wallet: false } })).toBe("progress");
    // Solo un ingreso o una cuenta: hay algo, pero el primer gasto sigue pendiente.
    expect(status({ steps: NONE })).toBe("progress");
    expect(status({ steps: { expense: true, investment: true, wallet: true } })).toBe("completed");
  });

  it("terminada u ocultada no vuelve, aunque la cuenta se quede vacía", () => {
    expect(status({ done: true, empty: true })).toBe("hidden");
    expect(status({ done: true, steps: { expense: true, investment: true, wallet: true } })).toBe("hidden");
  });

  it("si algo no se ha podido cargar no da la cuenta por vacía", () => {
    expect(status({ empty: true, loadFailed: true })).toBe("hidden");
  });
});

describe("onboardingDone", () => {
  it("se guarda sin tocar el resto de preferencias", async () => {
    await setupTestDb();
    const userId = await createTestUser();
    expect((await getUserSettings(userId)).onboardingDone).toBe(false);
    await updateUserSettings(userId, { baseCurrency: "USD" });
    await updateUserSettings(userId, { onboardingDone: true });
    expect(await getUserSettings(userId)).toMatchObject({ onboardingDone: true, baseCurrency: "USD" });
  });
});
