import type { Metadata } from "next";
import Link from "next/link";
import { H3, LegalDocument, LegalEmail, P, UL, type LegalSection } from "@/components/legal/legal-document";
import { legal, routes, site } from "@/lib/site";
import { socialMeta } from "@/lib/social-meta";
import { getI18n } from "@/server/i18n";
import * as en from "./content-en";

/**
 * Página que se indica en Google Play para pedir la baja sin tener la app instalada (docs/google-play.md).
 * Lo que dice tiene que coincidir con `src/server/purge.ts` y con «Plazos de conservación» de la privacidad.
 */

const title = "Eliminar tu cuenta";
const description = `Cómo borrar tu cuenta de ${site.name} y todos sus datos, desde la app, desde la web o por correo, qué se borra y qué se conserva.`;

const sections: LegalSection[] = [
  {
    id: "como",
    title: "Cómo se elimina",
    content: (
      <>
        <P>Elige una de las dos formas. No hace falta tener la app instalada ni dar ningún motivo, y es gratis.</P>
        <H3>Tú, al momento</H3>
        <UL>
          <li>
            <Link href={`${routes.login}?next=${encodeURIComponent(routes.settings)}`}>Entra en {site.name}</Link> con el correo de
            tu cuenta, desde la app o desde esta web.
          </li>
          <li>
            Abre <strong>Ajustes → Tus datos</strong> y pulsa <strong>Eliminar mi cuenta</strong>.
          </li>
          <li>Confírmalo. Se borra en el acto y no se puede deshacer.</li>
        </UL>
        <H3>Por correo</H3>
        <P>
          Si no puedes entrar, escribe a <LegalEmail /> desde el correo de tu cuenta y pide que la eliminemos.
          Te avisaremos cuando esté hecho, como mucho en un mes.
        </P>
      </>
    ),
  },
  {
    id: "que-se-borra",
    title: "Qué se borra",
    content: (
      <>
        <P>Todo lo que hay en tu cuenta:</P>
        <UL>
          <li>Tu nombre, tu correo, tu contraseña si la creaste y tus sesiones en todos los dispositivos.</li>
          <li>Tus gastos, ingresos, categorías, presupuestos y cuentas, también las que compartas con otras personas.</li>
          <li>Tus tickets, con sus fotos.</li>
          <li>Tus inversiones y las wallets que añadiste.</li>
          <li>Tu perfil, tu foto, tu código de invitación y los dispositivos que reciben avisos.</li>
        </UL>
        <P>
          Si quieres una copia, descárgala antes en <strong>Ajustes → Tus datos</strong>. Y si solo quieres borrar algo suelto, como un
          gasto, un ticket o una wallet, puedes hacerlo desde su pantalla sin eliminar la cuenta.
        </P>
      </>
    ),
  },
  {
    id: "que-se-conserva",
    title: "Qué se conserva",
    content: (
      <>
        <UL>
          <li>
            Los movimientos que apuntaste en la cuenta compartida de otra persona, sin tu nombre: forman parte de sus cuentas.
          </li>
          <li>Los registros técnicos de los proveedores que alojan el servicio, durante los plazos que fija cada uno.</li>
          <li>Los correos que nos hayas escrito para pedir la baja, durante los plazos legales.</li>
        </UL>
        <P>
          El detalle está en la{" "}
          <Link href={`${routes.legal.privacy}#conservacion`}>política de privacidad</Link>.
        </P>
      </>
    ),
  },
];

const intro = (
  <p>
    Puedes borrar tu cuenta de {site.name}, la app de {legal.ownerName}, y todos sus datos cuando quieras.
  </p>
);

/** Cada idioma es un documento completo; el inglés, traducción de cortesía, está en `content-en.tsx`. */
const es = { title, description, intro, sections };

export async function generateMetadata(): Promise<Metadata> {
  const { t, lang } = await getI18n();
  const doc = t(es, en);
  return {
    title: doc.title,
    description: doc.description,
    alternates: { canonical: routes.legal.deleteAccount },
    ...socialMeta({
      title: `${doc.title} · ${site.name}`,
      description: doc.description,
      path: routes.legal.deleteAccount,
      type: "article",
      lang,
    }),
  };
}

export default async function EliminarCuentaPage() {
  const { t, lang } = await getI18n();
  const doc = t(es, en);
  return <LegalDocument lang={lang} title={doc.title} path={routes.legal.deleteAccount} intro={doc.intro} sections={doc.sections} />;
}
