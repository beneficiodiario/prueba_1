"use client";

import { useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { Camera, CircleCheck, PartyPopper, Trash2, Upload, X } from "lucide-react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Field,
  FieldError,
  IconButton,
  Input,
  ProgressBar,
  toast,
} from "@/components/ui";
import type { ActionResult } from "@/lib/result";
import { DAILY_ENABLED } from "@/lib/site";
import { claimFrameAction, removeAvatarAction, updateProfileAction } from "../actions";
import { FRAME_UNLOCKS_OPEN, findFrame, frameName, type FrameId } from "../catalog";
import { applyShareChange, sharesSomething, type ShareChange } from "../share";
import { MAX_DISPLAY_NAME, ownPhotoUrl, type MyProfile, type ProfileOverview, type ProfileUpdateInput } from "../types";
import {
  HANDLE_MAX,
  displayNameError,
  handleError,
  normalizeHandleInput,
  photoFileError,
  profileFormChanges,
  profileUrl,
} from "../ui-logic";
import { AvatarFrame } from "./avatar-frame";
import { FramePicker } from "./frame-picker";
import { PhotoError, prepareAvatarUpload } from "./resize-photo";
import { InviteSection } from "./invite-section";
import { PublicSection } from "./public-section";

export interface ProfileViewProps {
  overview: ProfileOverview;
  /** Foto de la cuenta con la que entra (Google, X): se enseña mientras no suba otra. */
  accountImage: string | null;
  /** Origen público (https://app.beneficiodiario.com) para los enlaces que se comparten. */
  origin: string;
  /** Su plan, justo debajo de la foto. Solo lo ve la propia persona: no sale en el perfil público. */
  plan: ReactNode;
}

function isProfile(value: unknown): value is MyProfile {
  return typeof value === "object" && value !== null && "displayName" in value && "frameId" in value;
}

const sectionTitle = "px-1 font-display text-lg font-bold tracking-tight text-fg";

export function ProfileView({ overview, accountImage, origin, plan }: ProfileViewProps) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const reduced = useReducedMotion();
  const [profile, setProfile] = useState<MyProfile>(overview.profile);
  const [nameDraft, setNameDraft] = useState(overview.profile.displayName);
  const [handleDraft, setHandleDraft] = useState(overview.profile.handle ?? "");
  const [fieldErrors, setFieldErrors] = useState<{ displayName?: string; handle?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [publicSaving, setPublicSaving] = useState(false);
  const [publicError, setPublicError] = useState<string | null>(null);
  const [frameBusy, setFrameBusy] = useState<FrameId | null>(null);
  const [photoBusy, setPhotoBusy] = useState<"upload" | "remove" | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [celebrate, setCelebrate] = useState<FrameId[]>(overview.newlyUnlocked);
  const fileRef = useRef<HTMLInputElement>(null);

  const photo = ownPhotoUrl(profile.avatarVersion, accountImage);
  const handle = normalizeHandleInput(handleDraft);
  const liveHandleError = handleError(handle, lang);
  const savedHandle = profile.handle;
  const dirty = nameDraft.trim() !== profile.displayName || handle !== (savedHandle ?? "");
  const frameLabel = (id: FrameId) => {
    const frame = findFrame(id);
    return frame ? frameName(frame, lang) : id;
  };

  /**
   * Guarda cambios; devuelve el perfil nuevo o null si falla. Los errores de campo se pintan en
   * su campo; el general, junto al formulario ("form") o junto al interruptor público ("public").
   */
  async function save(input: ProfileUpdateInput, errorsAt: "form" | "public" | "none" = "form"): Promise<MyProfile | null> {
    let result: ActionResult<unknown>;
    try {
      result = await updateProfileAction(input);
    } catch {
      result = { ok: false, error: t(
        "No hemos podido conectar. Revisa tu conexión e inténtalo de nuevo.",
        "We couldn’t connect. Check your connection and try again.",
      ) };
    }
    if (!result.ok) {
      if (errorsAt === "none") return null;
      const hasFieldError = Boolean(result.fieldErrors?.displayName || result.fieldErrors?.handle);
      setFieldErrors({ displayName: result.fieldErrors?.displayName, handle: result.fieldErrors?.handle });
      if (errorsAt === "form") setFormError(hasFieldError ? null : result.error);
      else setPublicError(hasFieldError ? t(
        "No se ha podido hacer público. Revisa tu dirección.",
        "We couldn’t make it public. Check your address.",
      ) : result.error);
      return null;
    }
    const { share, handle: newHandle = profile.handle, ...rest } = input;
    const next: MyProfile = isProfile(result.data)
      ? result.data
      : { ...profile, ...rest, handle: newHandle, share: share ? applyShareChange(profile.share, share) : profile.share };
    setProfile(next);
    router.refresh();
    return next;
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const errors = { displayName: displayNameError(nameDraft, lang) ?? undefined, handle: liveHandleError ?? undefined };
    if (!handle && profile.isPublic) errors.handle = t("Tu perfil es público: necesita una dirección.", "Your profile is public, so it needs an address.");
    setFieldErrors(errors);
    setFormError(null);
    if (errors.displayName || errors.handle) {
      document.getElementById(errors.displayName ? "perfil-nombre" : "perfil-direccion")?.focus();
      return;
    }
    if (!dirty) return;
    setSaving(true);
    // Solo lo que ha cambiado: el nombre no se envía si no lo ha tocado.
    const next = await save(profileFormChanges(nameDraft, profile.displayName, handle, savedHandle));
    setSaving(false);
    if (next) {
      setNameDraft(next.displayName);
      setHandleDraft(next.handle ?? "");
      toast.success(t("Perfil guardado", "Profile saved"));
    }
  }

  async function onPublicChange(on: boolean) {
    setPublicError(null);
    const input: ProfileUpdateInput = { isPublic: on };
    if (on) {
      const target = handle || savedHandle;
      if (!target || liveHandleError) {
        setPublicError(
          liveHandleError ? t("Corrige antes tu dirección pública.", "Fix your public address first.") : t(
            "Elige antes tu dirección pública (más arriba) para que tu perfil tenga enlace.",
            "Choose your public address first (above) so your profile has a link.",
          ),
        );
        document.getElementById("perfil-direccion")?.focus();
        return;
      }
      // Si ha escrito una dirección nueva sin guardarla, se guarda a la vez.
      if (handle && handle !== savedHandle) input.handle = handle;
    }
    setPublicSaving(true);
    const next = await save(input, "public");
    setPublicSaving(false);
    if (next) {
      setHandleDraft(next.handle ?? "");
      toast.success(on ? t("Tu perfil ya es público", "Your profile is now public") : t("Tu perfil vuelve a ser privado", "Your profile is private again"));
    }
  }

  async function onShareChange(change: ShareChange) {
    const previous = profile.share;
    setPublicError(null);
    setPublicSaving(true);
    setProfile((p) => ({ ...p, share: applyShareChange(p.share, change) }));
    const next = await save({ share: change }, "public");
    setPublicSaving(false);
    if (!next) setProfile((p) => ({ ...p, share: previous }));
  }

  async function applyFrame(id: FrameId) {
    const previous = profile.frameId;
    setFrameBusy(id);
    setProfile((p) => ({ ...p, frameId: id }));
    const next = await save({ frameId: id }, "none");
    setFrameBusy(null);
    if (!next) {
      setProfile((p) => ({ ...p, frameId: previous }));
      toast.error(t("No se ha podido cambiar el marco", "We couldn’t change the frame"), { description: t("Inténtalo de nuevo.", "Try again.") });
      return;
    }
    toast.success(t(`Marco «${frameLabel(id)}» puesto`, `You’re now using the “${frameLabel(id)}” frame`));
  }

  async function claim(id: FrameId) {
    setFrameBusy(id);
    let result: ActionResult<unknown>;
    try {
      result = await claimFrameAction(id);
    } catch {
      result = { ok: false, error: t("No hemos podido conectar. Inténtalo de nuevo.", "We couldn’t connect. Try again.") };
    }
    setFrameBusy(null);
    if (!result.ok) {
      toast.error(t("No se ha podido conseguir el marco", "We couldn’t get you the frame"), { description: result.error });
      return;
    }
    toast.success(t(`¡El marco «${frameLabel(id)}» ya es tuyo!`, `The “${frameLabel(id)}” frame is yours!`));
    await applyFrame(id);
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoError(null);
    const invalid = photoFileError(file, lang);
    if (invalid) {
      setPhotoError(invalid);
      return;
    }
    setPhotoBusy("upload");
    try {
      const blob = await prepareAvatarUpload(file);
      const body = new FormData();
      body.append("image", blob, blob.type === "image/jpeg" ? "foto.jpg" : blob.type === "image/webp" ? "foto.webp" : file.name);
      const res = await fetch("/api/profile/avatar", { method: "POST", body, credentials: "same-origin" });
      const data = (await res.json().catch(() => null)) as { avatarVersion?: unknown; error?: unknown } | null;
      if (!res.ok || typeof data?.avatarVersion !== "number") {
        const message =
          typeof data?.error === "string"
            ? data.error
            : res.status === 413
              ? t("La foto es demasiado grande. Prueba con otra.", "The photo is too large. Try another one.")
              : res.status === 429
                ? t(
                  "Has cambiado la foto muchas veces seguidas. Espera un poco.",
                  "You’ve changed your photo too many times in a row. Wait a little while.",
                )
                : t("No hemos podido subir la foto. Inténtalo de nuevo.", "We couldn’t upload the photo. Try again.");
        setPhotoError(message);
        return;
      }
      const version = data.avatarVersion;
      setProfile((p) => ({ ...p, avatarVersion: version }));
      toast.success(t("Foto actualizada", "Photo updated"));
      router.refresh();
    } catch (error) {
      setPhotoError(error instanceof PhotoError ? error.text(lang) : t(
        "No hemos podido subir la foto. Revisa tu conexión.",
        "We couldn’t upload the photo. Check your connection.",
      ));
    } finally {
      setPhotoBusy(null);
    }
  }

  async function removePhoto() {
    setPhotoBusy("remove");
    let result: ActionResult<unknown>;
    try {
      result = await removeAvatarAction();
    } catch {
      result = { ok: false, error: t("No hemos podido conectar. Inténtalo de nuevo.", "We couldn’t connect. Try again.") };
    }
    setPhotoBusy(null);
    setConfirmRemove(false);
    if (!result.ok) {
      setPhotoError(result.error);
      return;
    }
    setProfile((p) => ({ ...p, avatarVersion: null }));
    toast.success(t("Foto quitada", "Photo removed"));
    router.refresh();
  }

  const celebrated = celebrate.map((id) => findFrame(id)).filter((f) => f !== undefined);
  const preview = handle && !liveHandleError ? profileUrl(origin, handle).replace(/^https?:\/\//, "") : null;

  return (
    <div className="flex flex-col gap-9">
      {/* ───── Celebración ───── */}
      {celebrated.length > 0 && (
        <motion.div
          initial={reduced ? false : { opacity: 0, y: 12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 320, damping: 24 }}
        >
          <Card variant="brand" padding="md" className="overflow-hidden" role="status">
            <IconButton
              aria-label={t("Cerrar aviso", "Dismiss")}
              onClick={() => setCelebrate([])}
              className="absolute right-2 top-2 text-white/90 hover:bg-white/15 hover:text-white"
            >
              <X aria-hidden />
            </IconButton>
            <div className="flex items-center gap-4 pr-8">
              <div className="flex -space-x-5">
                {celebrated.slice(0, 3).map((f) => (
                  <AvatarFrame key={f.id} frameId={f.id} size={64} name={profile.displayName} src={photo} decorative />
                ))}
              </div>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 font-display text-lg font-bold leading-tight">
                  <PartyPopper aria-hidden className="size-5 shrink-0" />
                  {celebrated.length === 1 ? t("¡Marco nuevo conseguido!", "New frame unlocked!") : t(`¡${celebrated.length} marcos nuevos!`, `${celebrated.length} new frames!`)}
                </p>
                <p className="mt-0.5 text-sm text-white/90">
                  {celebrated.map((f) => t(`«${f.name}»`, `“${frameName(f, lang)}”`)).join(", ")}{" "}
                  {celebrated.length === 1 ? t("ya es tuyo", "is now yours") : t("ya son tuyos", "are now yours")}.
                </p>
              </div>
            </div>
            {celebrated.length === 1 && celebrated[0].id !== profile.frameId && (
              <Button
                variant="secondary"
                size="sm"
                className="mt-4"
                loading={frameBusy === celebrated[0].id}
                onClick={() => {
                  void applyFrame(celebrated[0].id);
                  setCelebrate([]);
                }}
              >
                {t("Ponérmelo ahora", "Use it now")}
              </Button>
            )}
          </Card>
        </motion.div>
      )}

      {/* ───── Foto y vista previa ───── */}
      <section aria-labelledby="perfil-foto" className="flex flex-col gap-3">
        <h2 id="perfil-foto" className="sr-only">
          {t("Foto y vista previa", "Photo and preview")}
        </h2>
        <Card padding="lg" className="flex flex-col items-center gap-4 text-center">
          <AvatarFrame frameId={profile.frameId} size={160} name={profile.displayName} src={photo} />
          <div className="min-w-0">
            <p className="truncate font-display text-2xl font-bold tracking-tight text-fg">{profile.displayName}</p>
            <p className="mt-0.5 text-sm text-fg-muted">
              {profile.handle ? `@${profile.handle}` : t("Sin dirección pública", "No public address")} ·{" "}
              {t(`Marco «${frameLabel(profile.frameId)}»`, profile.frameId === "ninguno" ? "No frame" : `“${frameLabel(profile.frameId)}” frame`)}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={onFile}
              data-testid="perfil-foto-input"
            />
            <Button
              variant="soft"
              size="sm"
              leftIcon={photo ? <Camera aria-hidden /> : <Upload aria-hidden />}
              loading={photoBusy === "upload"}
              onClick={() => fileRef.current?.click()}
            >
              {photo ? t("Cambiar foto", "Change photo") : t("Subir foto", "Upload photo")}
            </Button>
            {profile.avatarVersion !== null && (
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Trash2 aria-hidden />}
                disabled={photoBusy !== null}
                onClick={() => setConfirmRemove(true)}
              >
                {t("Quitar foto", "Remove photo")}
              </Button>
            )}
          </div>
          <div aria-live="polite" className="w-full">
            {photoError ? (
              <FieldError className="justify-center">{photoError}</FieldError>
            ) : (
              <p className="text-xs text-fg-subtle">
                {t(
                  "JPG, PNG o WebP. La recortamos en cuadrado y guardamos una copia pequeña, sin datos de ubicación.",
                  "JPG, PNG or WebP. We crop it to a square and keep a small copy with no location data.",
                )}
              </p>
            )}
          </div>
        </Card>
      </section>

      {plan}

      {/* ───── Datos ───── */}
      <section aria-labelledby="perfil-datos" className="flex flex-col gap-3">
        <h2 id="perfil-datos" className={sectionTitle}>
          {t("Tus datos públicos", "Your public details")}
        </h2>
        <Card padding="md">
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
            <Field
              label={t("Nombre público", "Public name")}
              id="perfil-nombre"
              error={fieldErrors.displayName}
              hint={t(
                "Así te verán si compartes tu perfil. Tu correo nunca se muestra.",
                "This is how people will see you if you share your profile. Your email is never shown.",
              )}
            >
              <Input
                name="displayName"
                autoComplete="nickname"
                maxLength={MAX_DISPLAY_NAME}
                value={nameDraft}
                onChange={(e) => {
                  setNameDraft(e.target.value);
                  if (fieldErrors.displayName) setFieldErrors((f) => ({ ...f, displayName: undefined }));
                }}
              />
            </Field>
            <Field
              label={t("Dirección pública", "Public address")}
              id="perfil-direccion"
              error={fieldErrors.handle ?? liveHandleError ?? undefined}
              hint={
                preview ? (
                  <>
                    {savedHandle === handle && profile.isPublic
                      ? t("Tu enlace es", "Your link is")
                      : t("Con el perfil público activado, tu enlace será", "Once your profile is public, your link will be")}{" "}
                    <span className="break-all font-medium text-fg">{preview}</span>
                  </>
                ) : (
                  t(
                    `De 3 a ${HANDLE_MAX} caracteres: letras sin tilde, números, punto o guion.`,
                    `3 to ${HANDLE_MAX} characters: unaccented letters, numbers, full stops or hyphens.`,
                  )
                )
              }
            >
              <Input
                name="handle"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                inputMode="url"
                placeholder={t("tu-nombre", "your-name")}
                maxLength={HANDLE_MAX + 2}
                value={handleDraft}
                leftIcon={<span className="font-semibold">@</span>}
                onChange={(e) => {
                  setHandleDraft(e.target.value);
                  if (fieldErrors.handle) setFieldErrors((f) => ({ ...f, handle: undefined }));
                }}
              />
            </Field>
            {formError && <FieldError>{formError}</FieldError>}
            <Button type="submit" loading={saving} disabled={!dirty} className="self-start">
              {t("Guardar cambios", "Save changes")}
            </Button>
          </form>
          {savedHandle && !profile.isPublic && !dirty && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
              <p className="min-w-0 flex-1 basis-56 text-sm text-fg-muted">
                {t("Tu perfil es privado: ese enlace aún no se abre para nadie.", "Your profile is private: that link doesn’t open for anyone yet.")}
                {sharesSomething(profile.share) &&
                  ` ${t("Al hacerlo público enseñará los datos que tienes encendidos abajo.", "Once public, it will show the data you have switched on below.")}`}
              </p>
              <Button variant="soft" size="sm" loading={publicSaving} onClick={() => void onPublicChange(true)}>
                {t("Hacer público", "Make it public")}
              </Button>
            </div>
          )}
        </Card>
      </section>

      <PublicSection
        profile={profile}
        shareable={overview.shareable}
        origin={origin}
        saving={publicSaving}
        error={publicError}
        onPublicChange={(on) => void onPublicChange(on)}
        onShareChange={(change) => void onShareChange(change)}
      />

      {/* ───── Marcos ───── */}
      <section aria-labelledby="perfil-marcos" className="flex flex-col gap-3">
        <div className="px-1">
          <h2 id="perfil-marcos" className="font-display text-lg font-bold tracking-tight text-fg">
            {t("Marcos", "Frames")}
          </h2>
          <p className="text-sm text-fg-muted">
            {FRAME_UNLOCKS_OPEN
              ? t(
                  "Toca uno disponible para ponértelo. Los demás te dicen cómo conseguirlos.",
                  "Tap an available one to use it. The others tell you how to get them.",
                )
              : DAILY_ENABLED
                ? t(
                    "Toca uno disponible para ponértelo. Los de nivel se consiguen cerrando cada día en el inicio; el resto llegará próximamente.",
                    "Tap an available one to use it. Level frames are earned by closing each day on the home screen; the rest are coming soon.",
                  )
                : t(
                    "Toca uno gratis para ponértelo. Los demás llegarán próximamente.",
                    "Tap a free one to use it. The rest are coming soon.",
                  )}
          </p>
        </div>
        <FramePicker
          frames={overview.frames}
          current={profile.frameId}
          milestones={overview.milestones}
          name={profile.displayName}
          photo={photo}
          busy={frameBusy}
          onUse={(id) => void applyFrame(id)}
          onClaim={(id) => void claim(id)}
        />
      </section>

      {/* ───── Hitos ───── */}
      <section aria-labelledby="perfil-hitos" className="flex flex-col gap-3">
        <div className="px-1">
          <h2 id="perfil-hitos" className="font-display text-lg font-bold tracking-tight text-fg">
            {t("Hitos", "Milestones")}
          </h2>
          <p className="text-sm text-fg-muted">
            {FRAME_UNLOCKS_OPEN
              ? t(
                  "Cuentan lo que haces, nunca cuánto dinero. Cada uno te da un marco.",
                  "They track what you do, never how much money. Each one earns you a frame.",
                )
              : t(
                  "Cuentan lo que haces, nunca cuánto dinero. Sus marcos llegarán próximamente.",
                  "They track what you do, never how much money. Their frames are coming soon.",
                )}
          </p>
        </div>
        <ul className="flex flex-col gap-2">
          {overview.milestones.map((m) => {
            const frame = findFrame(m.frameId);
            return (
              <li key={m.id}>
                <Card padding="sm" className="flex items-center gap-3">
                  <span className={m.done ? undefined : "opacity-60 grayscale-[35%]"}>
                    <AvatarFrame frameId={m.frameId} size={48} name={profile.displayName} src={photo} decorative />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-display text-[15px] font-bold text-fg">{m.title}</p>
                      {m.done ? (
                        <Badge tone="success" size="sm" icon={<CircleCheck aria-hidden />}>
                          {t("Conseguido", "Unlocked")}
                        </Badge>
                      ) : (
                        <span className="tabular shrink-0 text-sm font-medium text-fg-muted">
                          {m.current} / {m.goal}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-fg-muted">
                      {m.description}
                      {frame && (
                        <span className="text-fg-subtle">
                          {FRAME_UNLOCKS_OPEN
                            ? t(` Marco «${frame.name}».`, ` “${frameName(frame, lang)}” frame.`)
                            : t(` Marco «${frame.name}», próximamente.`, ` “${frameName(frame, lang)}” frame, coming soon.`)}
                        </span>
                      )}
                    </p>
                    {!m.done && (
                      <ProgressBar
                        value={m.goal > 0 ? m.current / m.goal : 0}
                        size="sm"
                        className="mt-2"
                        ariaLabel={t(
                          `Progreso de «${m.title}»: ${m.current} de ${m.goal}`,
                          `Progress on “${m.title}”: ${m.current} of ${m.goal}`,
                        )}
                      />
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      </section>

      <InviteSection
        profile={profile}
        origin={origin}
        referrals={overview.referrals}
        pending={overview.pendingReferrals}
        canClaim={overview.canClaimInvite}
      />

      <ConfirmDialog
        open={confirmRemove}
        onClose={() => photoBusy === null && setConfirmRemove(false)}
        onConfirm={() => void removePhoto()}
        title={t("¿Quitar tu foto?", "Remove your photo?")}
        description={t(
          "Volverán a verse tus iniciales. Si tu perfil es público, la foto deja de verse en unos minutos.",
          "Your initials will show again. If your profile is public, the photo will disappear within a few minutes.",
        )}
        confirmLabel={t("Quitar foto", "Remove photo")}
        loading={photoBusy === "remove"}
      />
    </div>
  );
}
