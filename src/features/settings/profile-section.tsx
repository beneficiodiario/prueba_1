"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Mail, MailCheck, Pencil, UserRound } from "lucide-react";
import { Avatar, Badge, Button, Field, IconTile, Input, ListGroup, ListRow, Sheet, toast } from "@/components/ui";
import { GoogleLogo, XLogo } from "@/features/auth/brand-logos";
import { authErrorMessage, callAuth } from "@/features/auth/errors";
import { validateName } from "@/features/auth/validation";
import { authClient } from "@/lib/auth-client";
import { routes } from "@/lib/site";
import type { SignInMethod } from "./account-data";

const METHOD_LABELS: Record<SignInMethod, string> = {
  code: "Código por correo",
  password: "Contraseña",
  google: "Google",
  x: "X",
};

function MethodIcon({ method }: { method: SignInMethod }) {
  if (method === "google") return <GoogleLogo className="size-3.5" />;
  if (method === "x") return <XLogo className="size-3" />;
  if (method === "password") return <KeyRound aria-hidden className="size-3.5" />;
  return <MailCheck aria-hidden className="size-3.5" />;
}

export interface ProfileSectionProps {
  name: string;
  email: string;
  image: string | null;
  methods: SignInMethod[];
}

export function ProfileSection({ name, email, image, methods }: ProfileSectionProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(name);
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  // Las cuentas creadas con un código pueden no tener nombre todavía.
  const displayName = name.trim() || email.split("@")[0];

  function openEditor() {
    setDraft(name);
    setError(undefined);
    setOpen(true);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const invalid = validateName(draft);
    setError(invalid);
    if (invalid) {
      document.getElementById("perfil-nombre")?.focus();
      return;
    }
    if (draft.trim() === name) {
      setOpen(false);
      return;
    }
    setSaving(true);
    const { error: authError } = await callAuth(() => authClient.updateUser({ name: draft.trim() }));
    setSaving(false);
    if (authError) {
      setError(authErrorMessage(authError, "updateUser").message);
      return;
    }
    setOpen(false);
    toast.success("Nombre actualizado");
    router.refresh();
  }

  return (
    <section aria-labelledby="ajustes-perfil" className="flex flex-col gap-3">
      <h2 id="ajustes-perfil" className="px-1 text-sm font-semibold text-fg-muted">
        Perfil
      </h2>
      <div className="flex items-center gap-4 rounded-card border border-line bg-surface p-4 shadow-e1 sm:p-5">
        <Avatar name={displayName} src={image} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-xl font-bold tracking-tight text-fg">{displayName}</p>
          <p className="truncate text-sm text-fg-muted">{email}</p>
        </div>
      </div>
      <ListGroup>
        <ListRow
          leading={<IconTile icon={UserRound} size="sm" />}
          title="Mi perfil"
          subtitle="Foto, marcos, hitos e invitaciones"
          href={routes.profile}
          chevron
        />
        <ListRow
          leading={<IconTile icon={Pencil} size="sm" />}
          title="Nombre"
          subtitle={name.trim() || "Añade cómo quieres que te llamemos"}
          onClick={openEditor}
          chevron
        />
        <ListRow
          leading={<IconTile icon={Mail} size="sm" color="var(--fg-subtle)" />}
          title="Correo electrónico"
          subtitle={email}
          trailing={<span className="text-xs text-fg-subtle">No editable</span>}
        />
        <div className="flex flex-col gap-2.5 px-4 py-3.5">
          <div>
            <p className="text-[15px] font-medium text-fg">Métodos de acceso</p>
            <p className="mt-0.5 text-sm text-fg-muted">Con qué puedes entrar en tu cuenta.</p>
          </div>
          <ul className="flex flex-wrap gap-1.5" aria-label="Métodos de acceso vinculados">
            {methods.length === 0 ? (
              <li className="text-sm text-fg-subtle">Ninguno</li>
            ) : (
              methods.map((m) => (
                <li key={m}>
                  <Badge icon={<MethodIcon method={m} />}>{METHOD_LABELS[m]}</Badge>
                </li>
              ))
            )}
          </ul>
        </div>
      </ListGroup>

      <Sheet
        open={open}
        onClose={() => !saving && setOpen(false)}
        title="Cambiar nombre"
        description="Así te saludamos en la aplicación."
        footer={
          <Button type="submit" form="perfil-form" fullWidth size="lg" loading={saving}>
            Guardar nombre
          </Button>
        }
      >
        <form id="perfil-form" onSubmit={onSubmit} noValidate>
          <Field label="Nombre" error={error} id="perfil-nombre">
            <Input
              name="name"
              autoComplete="name"
              autoCapitalize="words"
              maxLength={80}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              data-autofocus=""
            />
          </Field>
        </form>
      </Sheet>
    </section>
  );
}
