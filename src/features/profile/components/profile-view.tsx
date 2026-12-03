"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { Camera, CircleCheck, Eye, EyeOff, PartyPopper, Trash2, Upload, Users, X } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardTitle,
  ConfirmDialog,
  Field,
  FieldError,
  IconButton,
  Input,
  ProgressBar,
  Switch,
  toast,
} from "@/components/ui";
import type { ActionResult } from "@/lib/result";
import { claimFrameAction, removeAvatarAction, updateProfileAction } from "../actions";
import { findFrame, type FrameId } from "../catalog";
import { MAX_DISPLAY_NAME, avatarUrl, type MyProfile, type ProfileOverview, type ProfileUpdateInput } from "../types";
import {
  HANDLE_MAX,
  displayNameError,
  handleError,
  inviteUrl,
  invitedLabel,
  normalizeHandleInput,
  photoFileError,
  profileFormChanges,
  profileUrl,
} from "../ui-logic";
import { AvatarFrame } from "./avatar-frame";
import { FramePicker } from "./frame-picker";
import { PhotoError, prepareAvatarUpload } from "./resize-photo";
import { ShareLink } from "./share-links";

export interface ProfileViewProps {
  overview: ProfileOverview;
  /** Origen público (https://app.beneficiodiario.com) para los enlaces que se comparten. */
  origin: string;
}

function isProfile(value: unknown): value is MyProfile {
  return typeof value === "object" && value !== null && "displayName" in value && "frameId" in value;
}

const sectionTitle = "px-1 font-display text-lg font-bold tracking-tight text-fg";

export function ProfileView({ overview, origin }: ProfileViewProps) {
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

  const photo = profile.avatarVersion !== null ? avatarUrl(profile.avatarVersion) : null;
  const handle = normalizeHandleInput(handleDraft);
  const liveHandleError = handleError(handle);
  const savedHandle = profile.handle;
  const dirty = nameDraft.trim() !== profile.displayName || handle !== (savedHandle ?? "");
  const currentFrame = findFrame(profile.frameId);

  /**
   * Guarda cambios; devuelve el perfil nuevo o null si falla. Los errores de campo se pintan en
   * su campo; el general, junto al formulario ("form") o junto al interruptor público ("public").
   */
  async function save(input: ProfileUpdateInput, errorsAt: "form" | "public" | "none" = "form"): Promise<MyProfile | null> {
    let result: ActionResult<unknown>;
    try {
      result = await updateProfileAction(input);
    } catch {
      result = { ok: false, error: "No hemos podido conectar. Revisa tu conexión e inténtalo de nuevo." };
    }
    if (!result.ok) {
      if (errorsAt === "none") return null;
      const hasFieldError = Boolean(result.fieldErrors?.displayName || result.fieldErrors?.handle);
      setFieldErrors({ displayName: result.fieldErrors?.displayName, handle: result.fieldErrors?.handle });
      if (errorsAt === "form") setFormError(hasFieldError ? null : result.error);
      else setPublicError(hasFieldError ? "No se ha podido hacer público. Revisa tu dirección." : result.error);
      return null;
    }
    const next: MyProfile = isProfile(result.data) ? result.data : { ...profile, ...input, handle: input.handle === undefined ? profile.handle : input.handle };
    setProfile(next);
    router.refresh();
    return next;
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const errors = { displayName: displayNameError(nameDraft) ?? undefined, handle: liveHandleError ?? undefined };
    if (!handle && profile.isPublic) errors.handle = "Tu perfil es público: necesita una dirección.";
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
      toast.success("Perfil guardado");
    }
  }

  async function onPublicChange(on: boolean) {
    setPublicError(null);
    const input: ProfileUpdateInput = { isPublic: on };
    if (on) {
      const target = handle || savedHandle;
      if (!target || liveHandleError) {
        setPublicError(
          liveHandleError ? "Corrige antes tu dirección pública." : "Elige antes tu dirección pública (más arriba) para que tu perfil tenga enlace.",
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
      toast.success(on ? "Tu perfil ya es público" : "Tu perfil vuelve a ser privado");
    }
  }

  async function applyFrame(id: FrameId) {
    const previous = profile.frameId;
    setFrameBusy(id);
    setProfile((p) => ({ ...p, frameId: id }));
    const next = await save({ frameId: id }, "none");
    setFrameBusy(null);
    if (!next) {
      setProfile((p) => ({ ...p, frameId: previous }));
      toast.error("No se ha podido cambiar el marco", { description: "Inténtalo de nuevo." });
      return;
    }
    toast.success(`Marco «${findFrame(id)?.name ?? id}» puesto`);
  }

  async function claim(id: FrameId) {
    setFrameBusy(id);
    let result: ActionResult<unknown>;
    try {
      result = await claimFrameAction(id);
    } catch {
      result = { ok: false, error: "No hemos podido conectar. Inténtalo de nuevo." };
    }
    setFrameBusy(null);
    if (!result.ok) {
      toast.error("No se ha podido conseguir el marco", { description: result.error });
      return;
    }
    toast.success(`¡El marco «${findFrame(id)?.name ?? id}» ya es tuyo!`);
    await applyFrame(id);
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoError(null);
    const invalid = photoFileError(file);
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
              ? "La foto es demasiado grande. Prueba con otra."
              : res.status === 429
                ? "Has cambiado la foto muchas veces seguidas. Espera un poco."
                : "No hemos podido subir la foto. Inténtalo de nuevo.";
        setPhotoError(message);
        return;
      }
      const version = data.avatarVersion;
      setProfile((p) => ({ ...p, avatarVersion: version }));
      toast.success("Foto actualizada");
      router.refresh();
    } catch (error) {
      setPhotoError(error instanceof PhotoError ? error.message : "No hemos podido subir la foto. Revisa tu conexión.");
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
      result = { ok: false, error: "No hemos podido conectar. Inténtalo de nuevo." };
    }
    setPhotoBusy(null);
    setConfirmRemove(false);
    if (!result.ok) {
      setPhotoError(result.error);
      return;
    }
    setProfile((p) => ({ ...p, avatarVersion: null }));
    toast.success("Foto quitada");
    router.refresh();
  }

  const celebrated = celebrate.map((id) => findFrame(id)).filter((f) => f !== undefined);
  const publicLink = profile.isPublic && profile.handle ? profileUrl(origin, profile.handle) : null;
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
              aria-label="Cerrar aviso"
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
                  {celebrated.length === 1 ? "¡Marco nuevo conseguido!" : `¡${celebrated.length} marcos nuevos!`}
                </p>
                <p className="mt-0.5 text-sm text-white/90">
                  {celebrated.map((f) => `«${f.name}»`).join(", ")} {celebrated.length === 1 ? "ya es tuyo" : "ya son tuyos"}.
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
                Ponérmelo ahora
              </Button>
            )}
          </Card>
        </motion.div>
      )}

      {/* ───── Foto y vista previa ───── */}
      <section aria-labelledby="perfil-foto" className="flex flex-col gap-3">
        <h2 id="perfil-foto" className="sr-only">
          Foto y vista previa
        </h2>
        <Card padding="lg" className="flex flex-col items-center gap-4 text-center">
          <AvatarFrame frameId={profile.frameId} size={160} name={profile.displayName} src={photo} />
          <div className="min-w-0">
            <p className="truncate font-display text-2xl font-bold tracking-tight text-fg">{profile.displayName}</p>
            <p className="mt-0.5 text-sm text-fg-muted">
              {profile.handle ? `@${profile.handle}` : "Sin dirección pública"} · Marco «{currentFrame?.name ?? "Sin marco"}»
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
              {photo ? "Cambiar foto" : "Subir foto"}
            </Button>
            {photo && (
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Trash2 aria-hidden />}
                disabled={photoBusy !== null}
                onClick={() => setConfirmRemove(true)}
              >
                Quitar foto
              </Button>
            )}
          </div>
          <div aria-live="polite" className="w-full">
            {photoError ? (
              <FieldError className="justify-center">{photoError}</FieldError>
            ) : (
              <p className="text-xs text-fg-subtle">
                JPG, PNG o WebP. La recortamos en cuadrado y guardamos una copia pequeña, sin datos de ubicación.
              </p>
            )}
          </div>
        </Card>
      </section>

      {/* ───── Datos ───── */}
      <section aria-labelledby="perfil-datos" className="flex flex-col gap-3">
        <h2 id="perfil-datos" className={sectionTitle}>
          Tus datos públicos
        </h2>
        <Card padding="md">
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
            <Field
              label="Nombre público"
              id="perfil-nombre"
              error={fieldErrors.displayName}
              hint="Así te verán si compartes tu perfil. Tu correo nunca se muestra."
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
              label="Dirección pública"
              id="perfil-direccion"
              error={fieldErrors.handle ?? liveHandleError ?? undefined}
              hint={
                preview ? (
                  <>
                    Tu enlace será <span className="break-all font-medium text-fg">{preview}</span>
                  </>
                ) : (
                  `De 3 a ${HANDLE_MAX} caracteres: letras sin tilde, números, punto o guion.`
                )
              }
            >
              <Input
                name="handle"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                inputMode="url"
                placeholder="tu-nombre"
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
              Guardar cambios
            </Button>
          </form>
        </Card>
      </section>

      {/* ───── Perfil público ───── */}
      <section aria-labelledby="perfil-publico" className="flex flex-col gap-3">
        <h2 id="perfil-publico" className={sectionTitle}>
          Perfil público
        </h2>
        <Card padding="md" className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p id="perfil-publico-label" className="flex items-center gap-2 text-[15px] font-semibold text-fg">
                {profile.isPublic ? <Eye aria-hidden className="size-4" /> : <EyeOff aria-hidden className="size-4" />}
                {profile.isPublic ? "Visible con el enlace" : "Privado"}
              </p>
              <p id="perfil-publico-desc" className="mt-1 text-sm leading-relaxed text-fg-muted">
                Si lo activas, cualquiera que tenga tu enlace verá <strong className="font-semibold text-fg">solo</strong>{" "}
                tu nombre público, tu foto, tu marco, los logros que has conseguido y desde cuándo usas la app.{" "}
                <strong className="font-semibold text-fg">Nunca</strong> tu correo, tus importes, tus movimientos, tus
                tickets ni tus inversiones. No aparece en buscadores y puedes desactivarlo cuando quieras.
              </p>
            </div>
            <Switch
              checked={profile.isPublic}
              onCheckedChange={(v) => void onPublicChange(v)}
              disabled={publicSaving}
              aria-label="Perfil público"
            />
          </div>
          <div aria-live="polite">{publicError && <FieldError>{publicError}</FieldError>}</div>
          {publicLink && (
            <ShareLink
              label="Enlace de tu perfil"
              url={publicLink}
              what="tu perfil"
              shareTitle={`${profile.displayName} en ControlDiario`}
              shareText="Mira mi perfil en ControlDiario."
            />
          )}
        </Card>
      </section>

      {/* ───── Marcos ───── */}
      <section aria-labelledby="perfil-marcos" className="flex flex-col gap-3">
        <div className="px-1">
          <h2 id="perfil-marcos" className="font-display text-lg font-bold tracking-tight text-fg">
            Marcos
          </h2>
          <p className="text-sm text-fg-muted">Toca uno disponible para ponértelo. Los demás te dicen cómo conseguirlos.</p>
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
            Hitos
          </h2>
          <p className="text-sm text-fg-muted">Cuentan lo que haces, nunca cuánto dinero. Cada uno te da un marco.</p>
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
                          Conseguido
                        </Badge>
                      ) : (
                        <span className="tabular shrink-0 text-sm font-medium text-fg-muted">
                          {m.current} / {m.goal}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-fg-muted">
                      {m.description}
                      {frame && <span className="text-fg-subtle"> Marco «{frame.name}».</span>}
                    </p>
                    {!m.done && (
                      <ProgressBar
                        value={m.goal > 0 ? m.current / m.goal : 0}
                        size="sm"
                        className="mt-2"
                        ariaLabel={`Progreso de «${m.title}»: ${m.current} de ${m.goal}`}
                      />
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ───── Invitar ───── */}
      <section aria-labelledby="perfil-invitar" className="flex flex-col gap-3">
        <h2 id="perfil-invitar" className={sectionTitle}>
          Invita y consigue marcos
        </h2>
        <Card padding="md" className="flex flex-col gap-4">
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-[16px] bg-brand-500/12 text-brand-fg">
              <Users aria-hidden className="size-5" />
            </span>
            <div className="min-w-0">
              <CardTitle className="text-base">
                {overview.referrals === 1 ? "1 persona invitada" : `${overview.referrals} personas invitadas`}
              </CardTitle>
              <CardDescription>{invitedLabel(overview.referrals)}</CardDescription>
            </div>
          </div>
          <p className="text-sm leading-relaxed text-fg-muted">
            Cuando alguien crea su cuenta con tu enlace y apunta su primer movimiento, cuenta para tus hitos «Embajador»,
            «Líder» y «Leyenda». Solo verás cuántas personas, nunca quiénes.
          </p>
          <ShareLink
            label="Tu enlace de invitación"
            url={inviteUrl(origin, profile.referralCode)}
            what="invitación"
            shareTitle="Te invito a ControlDiario"
            shareText="Te invito a ControlDiario: gastos, tickets e inversiones en un solo sitio. Es gratis."
          />
        </Card>
      </section>

      <ConfirmDialog
        open={confirmRemove}
        onClose={() => photoBusy === null && setConfirmRemove(false)}
        onConfirm={() => void removePhoto()}
        title="¿Quitar tu foto?"
        description="Volverán a verse tus iniciales. Si tu perfil es público, la foto deja de verse en unos minutos."
        confirmLabel="Quitar foto"
        loading={photoBusy === "remove"}
      />
    </div>
  );
}
