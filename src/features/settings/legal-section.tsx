"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Cookie, FileText, Info, Landmark, LogOut, ShieldCheck } from "lucide-react";
import { SignatureLine } from "@/components/legal/site-footer";
import { Button, IconTile, ListGroup, ListRow, toast } from "@/components/ui";
import { authErrorMessage, callAuth } from "@/features/auth/errors";
import { authClient } from "@/lib/auth-client";
import { routes, site } from "@/lib/site";

const LEGAL = [
  { href: routes.legal.privacy, title: "Política de privacidad", icon: ShieldCheck },
  { href: routes.legal.terms, title: "Términos de uso", icon: FileText },
  { href: routes.legal.cookies, title: "Política de cookies", icon: Cookie },
  { href: routes.legal.notice, title: "Aviso legal", icon: Landmark },
] as const;

export function LegalSection({ version }: { version: string }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    const { error } = await callAuth(() => authClient.signOut());
    if (error) {
      setSigningOut(false);
      toast.error(authErrorMessage(error, "signOut").message);
      return;
    }
    router.replace(routes.login);
    router.refresh();
  }

  return (
    <section aria-labelledby="ajustes-legal" className="flex flex-col gap-3">
      <h2 id="ajustes-legal" className="px-1 text-sm font-semibold text-fg-muted">
        Legal y ayuda
      </h2>
      <ListGroup>
        {LEGAL.map((item) => (
          <ListRow
            key={item.href}
            href={item.href}
            leading={<IconTile icon={item.icon} size="sm" color="var(--fg-subtle)" />}
            title={item.title}
            chevron
          />
        ))}
        <ListRow
          leading={<IconTile icon={Info} size="sm" color="var(--fg-subtle)" />}
          title={`Versión de ${site.name}`}
          trailing={<span className="tabular text-sm text-fg-muted">{version}</span>}
        />
        <ListRow
          leading={<IconTile icon={BookOpen} size="sm" color="var(--fg-subtle)" />}
          title="¿Dudas sobre tus datos?"
          subtitle="Consulta la política de privacidad para saber cómo ejercer tus derechos."
          href={routes.legal.privacy}
        />
      </ListGroup>
      <Button
        variant="secondary"
        size="lg"
        fullWidth
        leftIcon={<LogOut aria-hidden />}
        loading={signingOut}
        onClick={() => void signOut()}
        className="mt-2 text-danger-fg"
      >
        Cerrar sesión
      </Button>
      <SignatureLine className="justify-center pt-2 text-xs text-fg-subtle" />
    </section>
  );
}
