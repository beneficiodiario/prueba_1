"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { runAction } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";
import { requireUser } from "@/server/session";
import type { FrameId } from "./catalog";
import { applyReferral, claimFrame, claimInvite, removeAvatar, updateProfile } from "./server/service";
import type { MyProfile, ProfileUpdateInput } from "./types";

const PROFILE_PATH = `${routes.app}/perfil`;

/** Cambia nombre público, dirección, visibilidad o marco. */
export async function updateProfileAction(input: ProfileUpdateInput): Promise<ActionResult<MyProfile>> {
  return runAction(async () => {
    const user = await requireUser();
    // En Redis (compartido): cambiar de dirección reserva y suelta claves globales.
    await assertRateLimit(`profile:update:${user.id}`, { limit: 30, windowMs: 10 * 60_000 });
    const profile = await updateProfile(user.id, { name: user.name, email: user.email }, input);
    revalidatePath(routes.app, "layout");
    return profile;
  });
}

/** Consigue un marco de evento mientras está abierto. */
export async function claimFrameAction(frameId: FrameId): Promise<ActionResult<{ frameId: FrameId }>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`profile:claim:${user.id}`, { limit: 20, windowMs: 60_000, shared: false });
    await claimFrame(user.id, frameId);
    revalidatePath(PROFILE_PATH);
    return { frameId };
  });
}

/** Quita la foto de perfil. */
export async function removeAvatarAction(): Promise<ActionResult<{ ok: true }>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`profile:avatar-remove:${user.id}`, { limit: 20, windowMs: 60_000, shared: false });
    await removeAvatar(user.id);
    revalidatePath(routes.app, "layout");
    return { ok: true as const };
  });
}

/**
 * Aplica un código de invitación justo después de entrar o crear la cuenta (el código llega en
 * la URL, sin cookies). Si no vale (propio, cuenta antigua, ya usado…), `{ applied: false }`.
 */
export async function applyReferralAction(code: string): Promise<ActionResult<{ applied: boolean }>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`profile:referral:${user.id}`, { limit: 10, windowMs: 60 * 60_000 });
    return applyReferral(user.id, typeof code === "string" ? code.slice(0, 64) : "");
  });
}

/** Dice quién le invitó (enlace, @dirección o código) si llegó sin el enlace. Con el motivo si no se puede. */
export async function claimInviteAction(invite: string): Promise<ActionResult<{ ok: true }>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`profile:referral:${user.id}`, { limit: 10, windowMs: 60 * 60_000 });
    await claimInvite(user.id, typeof invite === "string" ? invite : "");
    revalidatePath(PROFILE_PATH);
    return { ok: true as const };
  });
}
