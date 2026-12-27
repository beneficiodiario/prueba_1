"use server";

import { revalidatePath } from "next/cache";
import type { TransactionDTO } from "@/features/transactions/types";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { runAction } from "@/server/api";
import { requireUser } from "@/server/session";
import { createCaptureDevice, removeCaptureDevice } from "./devices";
import { confirmPayments, discardPayments, restorePayments, type ConfirmInput } from "./inbox";
import type { CaptureDeviceDTO } from "./types";

/** Server Actions de los pagos con el móvil: sesión y revalidación. La lógica está en `devices.ts` e `inbox.ts`. */

/** `movements` refresca también lo que enseña movimientos. */
function run<T>(movements: boolean, fn: (userId: string) => Promise<T>): Promise<ActionResult<T>> {
  return runAction(async () => {
    const user = await requireUser();
    const result = await fn(user.id);
    revalidatePath(routes.phonePayments);
    revalidatePath(routes.transactions);
    if (movements) {
      revalidatePath(routes.app);
      revalidatePath(routes.accounts, "layout");
    }
    return result;
  });
}

/** Devuelve el código del móvil: es la única vez que se puede ver. */
export async function createCaptureDeviceAction(input: { name: string; platform: "android" | "iphone"; timeZone: string | null }): Promise<ActionResult<{ device: CaptureDeviceDTO; token: string }>> {
  return run(false, (userId) => createCaptureDevice(userId, input));
}

export async function removeCaptureDeviceAction(id: string): Promise<ActionResult> {
  return run(false, (userId) => removeCaptureDevice(userId, id));
}

export async function confirmPaymentsAction(items: ConfirmInput): Promise<ActionResult<TransactionDTO[]>> {
  return run(true, (userId) => confirmPayments(userId, items));
}

export async function discardPaymentsAction(ids: string[]): Promise<ActionResult<number>> {
  return run(false, (userId) => discardPayments(userId, ids));
}

export async function restorePaymentsAction(ids: string[]): Promise<ActionResult<number>> {
  return run(false, (userId) => restorePayments(userId, ids));
}
