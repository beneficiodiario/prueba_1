import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocument, LegalEmail, OwnerLink, P, UL, type LegalSection } from "@/components/legal/legal-document";
import { legal, routes, site } from "@/lib/site";
import { socialMeta } from "@/lib/social-meta";
import { getI18n } from "@/server/i18n";
import * as en from "./content-en";

const title = "Aviso legal";
const description = `Quién ofrece ${site.name} y cómo contactar, condiciones de uso del sitio web, propiedad intelectual, responsabilidad y legislación aplicable (LSSI-CE).`;

const sections: LegalSection[] = [
  {
    id: "titular",
    title: "Quién está detrás",
    content: (
      <>
        <P>
          En cumplimiento del artículo 10 de la Ley 34/2002, de 11 de julio, de servicios de la sociedad de la
          información y de comercio electrónico (LSSI-CE), se informa de quién ofrece este sitio web y la aplicación{" "}
          {site.name} y de cómo contactar:
        </P>
        <UL>
          <li>
            <strong>Responsable del sitio:</strong> <OwnerLink />, {legal.ownerDescription} (en adelante, «el
            titular»).
          </li>
          <li>
            <strong>Correo electrónico de contacto:</strong> <LegalEmail />
          </li>
          <li>
            <strong>Sitio web de la aplicación:</strong> {site.url}
          </li>
        </UL>
        <P>
          El correo electrónico anterior es el canal para cualquier comunicación sobre el sitio, la aplicación o tus
          datos.
        </P>
        <P>
          {site.name} no ejerce una actividad sujeta a autorización administrativa previa ni a colegiación profesional.
          No es una entidad de crédito, de pago, de dinero electrónico ni una empresa de servicios de inversión, y no
          presta servicios de asesoramiento financiero. El titular no está adherido a ningún código de conducta.
        </P>
      </>
    ),
  },
  {
    id: "objeto",
    title: "Objeto",
    content: (
      <>
        <P>
          Este aviso legal regula el acceso y el uso del sitio web {site.url} y de la aplicación {site.name} (en conjunto,
          «el sitio»), una herramienta gratuita de finanzas personales que permite registrar gastos e ingresos, leer
          tickets mediante fotografía, consultar el valor actual de inversiones en criptomonedas, acciones y fondos
          cotizados, y consultar en modo solo lectura el saldo de direcciones públicas de wallets de criptomonedas.
        </P>
        <P>
          El uso de la aplicación con una cuenta se rige además por los{" "}
          <Link href={routes.legal.terms}>Términos y condiciones</Link>. El tratamiento de datos personales se explica en
          la <Link href={routes.legal.privacy}>Política de privacidad</Link> y el uso de cookies en la{" "}
          <Link href={routes.legal.cookies}>Política de cookies</Link>.
        </P>
      </>
    ),
  },
  {
    id: "condiciones",
    title: "Condiciones de uso",
    content: (
      <>
        <P>
          El acceso a las páginas públicas es libre y gratuito. Quien navega por el sitio adquiere la condición de
          persona usuaria y se compromete a hacer un uso diligente, lícito y conforme a la buena fe, a este aviso legal y
          al resto de textos legales. En particular, se compromete a no:
        </P>
        <UL>
          <li>Utilizar el sitio con fines ilícitos, fraudulentos o lesivos de derechos de terceros.</li>
          <li>
            Intentar acceder a cuentas ajenas, a zonas restringidas o a los sistemas del sitio, o eludir sus medidas de
            seguridad.
          </li>
          <li>
            Introducir virus, código malicioso o cualquier elemento que pueda dañar, sobrecargar o impedir el
            funcionamiento normal del sitio.
          </li>
          <li>
            Extraer datos de forma masiva o automatizada de las zonas privadas, o usar el servicio de manera que
            perjudique su disponibilidad para el resto de personas.
          </li>
        </UL>
        <P>
          El titular puede modificar en cualquier momento la presentación, la configuración y el contenido del sitio,
          así como estas condiciones. Los cambios se publican en esta misma página con su fecha de actualización.
        </P>
      </>
    ),
  },
  {
    id: "propiedad",
    title: "Propiedad intelectual e industrial",
    content: (
      <>
        <P>
          El código, el diseño, los textos, los gráficos, el logotipo, el nombre {site.name} y el resto de elementos del
          sitio son de {legal.ownerName} o se usan con licencia, y están protegidos por
          la normativa de propiedad intelectual e industrial. Se permite su visualización y su uso personal para
          utilizar el servicio; queda prohibida su reproducción, distribución, comunicación pública o transformación con
          fines comerciales sin autorización expresa y por escrito.
        </P>
        <P>
          Las marcas, nombres comerciales y logotipos de terceros que puedan aparecer (por ejemplo, de criptomonedas,
          empresas cotizadas, fabricantes de wallets o fuentes de datos de mercado) pertenecen a sus respectivos
          titulares y se citan solo con fines descriptivos, sin que ello implique relación, patrocinio ni respaldo. La
          única excepción es la relación con las empresas de los enlaces de invitación, que se explica en el apartado
          «Enlaces».
        </P>
        <P>
          Los datos que introduces en tu cuenta (movimientos, fotos de tickets, operaciones) son tuyos. Las condiciones
          de su uso se detallan en los <Link href={routes.legal.terms}>Términos y condiciones</Link>.
        </P>
      </>
    ),
  },
  {
    id: "enlaces",
    title: "Enlaces",
    content: (
      <>
        <P>
          El sitio puede incluir enlaces a páginas de terceros (por ejemplo, a la Agencia Española de Protección de
          Datos). El titular no controla esos sitios ni se hace responsable de sus contenidos, de su disponibilidad ni de
          sus políticas de privacidad. Si tienes conocimiento efectivo de que un enlace remite a contenidos ilícitos,
          escríbenos a <LegalEmail /> y lo retiraremos con diligencia, conforme al artículo 17 de la LSSI-CE.
        </P>
        <P>
          La sección «Links de interés» de la aplicación explica productos de otras empresas. Algunos de sus enlaces son
          de invitación: si te das de alta con ellos, {legal.ownerName} puede recibir una comisión de esa empresa, sin
          coste para ti. La ficha de cada producto indica si su enlace lo es. {legal.ownerName} no representa a ninguna
          de esas empresas: lo que contrates con ellas se rige por las condiciones de su web oficial.
        </P>
        <P>
          Se permite enlazar a la página de inicio del sitio siempre que el enlace no sugiera una relación inexistente ni
          muestre el sitio dentro de marcos o de forma que induzca a confusión.
        </P>
      </>
    ),
  },
  {
    id: "responsabilidad",
    title: "Responsabilidad",
    content: (
      <>
        <P>
          El titular trabaja para que el sitio funcione de forma continua y segura, pero no puede garantizar la ausencia
          de interrupciones, errores o vulnerabilidades. En la medida en que lo permita la ley, no responde de los daños
          derivados de interrupciones del servicio por causas ajenas a su control, de un uso indebido del sitio, ni de la
          actuación de terceros que vulneren las medidas de seguridad razonables adoptadas.
        </P>
        <P>
          Los precios de mercado y los saldos de wallets proceden de fuentes públicas externas y se muestran «tal cual»:
          pueden llegar con retraso, ser incompletos o contener errores. La información del sitio tiene carácter
          meramente informativo y no constituye asesoramiento financiero, de inversión, fiscal ni jurídico, ni una
          recomendación de comprar o vender ningún activo.
        </P>
        <P>
          Nada de lo anterior limita la responsabilidad que no pueda excluirse conforme a la ley, en particular la
          derivada de dolo o culpa grave ni los derechos que la normativa de consumidores reconoce a las personas
          usuarias.
        </P>
      </>
    ),
  },
  {
    id: "ley",
    title: "Legislación aplicable y jurisdicción",
    content: (
      <>
        <P>
          Este aviso legal se rige por la legislación española. Para cualquier controversia, si actúas como consumidor,
          serán competentes los juzgados y tribunales del lugar donde residas. En los demás casos, serán competentes los
          juzgados y tribunales españoles que correspondan conforme a las normas de competencia aplicables.
        </P>
        <P>
          Como consumidor residente en la Unión Europea también puedes acudir a los sistemas de resolución alternativa
          de litigios en materia de consumo reconocidos en España, o dirigirte a las autoridades de consumo de tu
          comunidad autónoma.
        </P>
      </>
    ),
  },
];

const intro = (
  <p>
    Quién está detrás de {site.name}, en qué condiciones puedes usar este sitio y qué ley se aplica. Si algo no
    queda claro, escríbenos a <LegalEmail />.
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
    alternates: { canonical: routes.legal.notice },
    ...socialMeta({
      title: `${doc.title} · ${site.name}`,
      description: doc.description,
      path: routes.legal.notice,
      type: "article",
      lang,
    }),
  };
}

export default async function AvisoLegalPage() {
  const { t, lang } = await getI18n();
  const doc = t(es, en);
  return <LegalDocument lang={lang} title={doc.title} path={routes.legal.notice} intro={doc.intro} sections={doc.sections} />;
}
