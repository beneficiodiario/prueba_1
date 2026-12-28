import type { Metadata } from "next";
import Link from "next/link";
import { CookiePreferencesButton } from "@/components/legal/cookie-preferences-button";
import { adCookies, cookieInventory } from "@/components/legal/legal-data";
import { ExternalLink, H3, LegalDocument, LegalEmail, P, Table, UL, type LegalSection } from "@/components/legal/legal-document";
import { routes, site } from "@/lib/site";
import { socialMeta } from "@/lib/social-meta";
import { getI18n } from "@/server/i18n";
import * as en from "./content-en";

const title = "Política de cookies";
const description = `La aplicación ${site.name} solo usa dos cookies propias, la de tu sesión y la de tu idioma. Las guías públicas pueden mostrar anuncios, siempre con tu permiso. Lista completa, duración y cómo gestionarlas.`;

const sections: LegalSection[] = [
  {
    id: "que-son",
    title: "Qué son las cookies",
    content: (
      <>
        <P>
          Las cookies son pequeños archivos que un sitio web guarda en tu navegador para recordar información entre una
          página y otra o entre visitas. Tecnologías parecidas, como el almacenamiento local del navegador
          (localStorage), cumplen funciones similares y esta política las trata del mismo modo, tal como indica la Guía
          sobre el uso de las cookies de la Agencia Española de Protección de Datos.
        </P>
        <P>
          Según quién las gestiona pueden ser <strong>propias</strong> o <strong>de terceros</strong>; según su
          duración, <strong>de sesión</strong> o <strong>persistentes</strong>; y según su finalidad,{" "}
          <strong>técnicas</strong>, de preferencias, de análisis o de publicidad.
        </P>
      </>
    ),
  },
  {
    id: "cuales",
    title: "Cookies que usa este sitio",
    content: (
      <>
        <P>
          La aplicación {site.name} usa <strong>solo cookies y almacenamiento propios</strong>: los estrictamente
          necesarios para el servicio y los que guardan una preferencia que tú eliges. En ella no hay cookies de análisis,
          de publicidad, de redes sociales ni de ningún tercero, y no se carga ningún script externo. La única excepción
          son los anuncios de las guías públicas, que se explican en el apartado siguiente. Esta es la lista completa de
          las propias:
        </P>
        <Table
          caption="Cookies y almacenamiento local utilizados"
          head={["Nombre", "Finalidad", "Tipo", "Duración", "Titular"]}
          rows={cookieInventory.map((c) => [
            <code key="n" className="font-mono text-[13px] break-all text-fg">
              {c.name}
            </code>,
            c.purpose,
            c.type,
            c.duration,
            c.owner,
          ])}
        />
        <P>
          Cuando el sitio se sirve por HTTPS, el navegador muestra las cookies de sesión con el prefijo de seguridad{" "}
          <code className="font-mono text-[13px] text-fg">__Secure-</code> (por ejemplo,{" "}
          <code className="font-mono text-[13px] text-fg">__Secure-{cookieInventory[0]?.name}</code>), que obliga a
          enviarlas solo por conexiones cifradas.
        </P>
        <P>
          Para entrar no sales de {site.name}: el código de acceso te llega por correo y lo escribes en la propia
          aplicación, así que ningún servicio externo instala cookies durante el inicio de sesión.
        </P>
      </>
    ),
  },
  {
    id: "publicidad",
    title: "Anuncios en las guías públicas",
    content: (
      <>
        <P>
          Las guías públicas (las páginas que explican cada función) pueden mostrar anuncios de Google AdSense a quien las
          visita <strong>sin haber iniciado sesión</strong>. No hay anuncios en la portada, en el acceso, en estos textos
          ni dentro de la aplicación, tampoco en sus versiones para iPhone y Android.
        </P>
        <P>
          Google y otros proveedores externos usan cookies para mostrar anuncios basados en tus visitas anteriores a esta
          web o a otras. Antes de usarlas, un mensaje te pide permiso y puedes rechazarlas. Son estas:
        </P>
        <Table
          caption="Cookies de los anuncios"
          head={["Nombre", "Finalidad", "Tipo", "Duración", "Titular"]}
          rows={adCookies.map((c) => [
            <code key="n" className="font-mono text-[13px] text-fg">
              {c.name}
            </code>,
            c.purpose,
            c.type,
            c.duration,
            c.owner,
          ])}
        />
        <P>
          Si en el mensaje aceptas también a otros proveedores, cada uno puede usar las suyas: el propio mensaje enseña la
          lista, con sus fines y sus plazos. Google explica cómo usa estos datos en{" "}
          <ExternalLink href="https://policies.google.com/technologies/partner-sites">
            Cómo utiliza Google la información de sitios web o aplicaciones que utilizan sus servicios
          </ExternalLink>
          .
        </P>
        <P>
          Para cambiar tu elección, abre «Preferencias de cookies» en el pie de la guía. También puedes desactivar los
          anuncios personalizados de Google en{" "}
          <ExternalLink href="https://myadcenter.google.com/">Mi centro de anuncios</ExternalLink> y los de otras empresas en{" "}
          <ExternalLink href="https://www.youronlinechoices.com/es/">Your Online Choices</ExternalLink>.
        </P>
      </>
    ),
  },
  {
    id: "consentimiento",
    title: "Por qué las propias no necesitan tu consentimiento",
    content: (
      <>
        <P>
          El artículo 22.2 de la Ley 34/2002 (LSSI-CE) exime del deber de recabar consentimiento a las cookies que sirven
          únicamente para permitir la comunicación o que son estrictamente necesarias para prestar un servicio que has
          solicitado expresamente. Mantener tu sesión iniciada, guardar en caché el código de la app y recordar las preferencias que tú mismo eliges (como el idioma, el tema, el alto contraste, tu respuesta al aviso
          de cookies o que no quieres instalar la app) entran en esa excepción, según la Guía de la AEPD.
        </P>
        <P>
          Aun así, te informamos con un aviso la primera vez que visitas el sitio, sin bloquear la navegación, y puedes
          revisar tus preferencias cuando quieras:
        </P>
        <p className="mt-4">
          <CookiePreferencesButton className="inline-flex min-h-11 items-center rounded-pill border border-line bg-surface px-5 font-display text-sm font-semibold text-fg shadow-e1 transition-[border-color,transform] hover:border-line-strong active:scale-[0.97]" />
        </p>
      </>
    ),
  },
  {
    id: "gestionar",
    title: "Cómo gestionarlas o borrarlas desde el navegador",
    content: (
      <>
        <P>
          Puedes ver, bloquear o borrar las cookies y el almacenamiento local desde la configuración de tu navegador. Ten
          en cuenta que, si bloqueas las cookies necesarias, no podrás iniciar sesión.
        </P>
        <UL>
          <li>
            <strong>Chrome</strong> (ordenador y Android): Configuración → Privacidad y seguridad → Cookies de terceros
            y datos de sitios → Ver todos los datos y permisos de sitios.
          </li>
          <li>
            <strong>Safari</strong> (iPhone y iPad): Ajustes → Apps → Safari → Avanzado → Datos de sitios web. En Mac:
            Safari → Ajustes → Privacidad → Gestionar datos de sitios web.
          </li>
          <li>
            <strong>Firefox</strong>: Ajustes → Privacidad y seguridad → Cookies y datos del sitio → Administrar datos.
          </li>
          <li>
            <strong>Edge</strong>: Configuración → Cookies y permisos del sitio → Administrar y eliminar cookies y datos
            del sitio.
          </li>
        </UL>
        <P>
          Al cerrar sesión desde la aplicación se borran las cookies de sesión; la del idioma se conserva hasta que caduca
          o la borras. El nombre exacto de cada menú puede variar
          según la versión del navegador.
        </P>
      </>
    ),
  },
  {
    id: "futuro",
    title: "Si algún día añadimos analítica",
    content: (
      <>
        <P>
          Hoy no usamos ninguna herramienta de analítica. Lo único que contamos es cuántas veces al día se pulsa cada enlace
          de «Links de interés», sin cookies y sin guardar quién lo pulsa. El panel de preferencias ya incluye la categoría
          «Analíticas», desactivada por defecto, para que tu elección quede guardada; activarla no instala nada.
        </P>
        <P>Si en el futuro decidiéramos medir algo más:</P>
        <UL>
          <li>Actualizaríamos esta política indicando la herramienta, las cookies concretas, su duración y su titular.</li>
          <li>
            No se instalaría ninguna cookie de análisis antes de que la aceptes de forma expresa, y rechazarla sería tan
            fácil como aceptarla.
          </li>
          <li>Te volveríamos a preguntar, aunque antes hubieras activado la categoría.</li>
          <li>Podrías retirar tu consentimiento en cualquier momento desde «Preferencias de cookies» en el pie de página.</li>
        </UL>
      </>
    ),
  },
  {
    id: "contacto",
    title: "Más información",
    content: (
      <>
        <P>
          Para saber cómo tratamos tus datos personales, consulta la{" "}
          <Link href={routes.legal.privacy}>Política de privacidad</Link>. Si tienes cualquier duda sobre esta política,
          escríbenos a <LegalEmail />.
        </P>
        <H3>Actualizaciones</H3>
        <P>
          Revisamos esta política cada vez que cambia el uso de cookies del sitio. La fecha de la última actualización
          figura al principio.
        </P>
      </>
    ),
  },
];

const intro = (
  <p>
    Versión corta: en la aplicación solo usamos lo imprescindible para que puedas iniciar sesión y para recordar tus
    preferencias, sin cookies de publicidad ni de analítica de terceros. Las guías públicas pueden mostrar anuncios, y ahí te pedimos permiso antes.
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
    alternates: { canonical: routes.legal.cookies },
    ...socialMeta({
      title: `${doc.title} · ${site.name}`,
      description: doc.description,
      path: routes.legal.cookies,
      type: "article",
      lang,
    }),
  };
}

export default async function CookiesPage() {
  const { t, lang } = await getI18n();
  const doc = t(es, en);
  return <LegalDocument lang={lang} title={doc.title} path={routes.legal.cookies} intro={doc.intro} sections={doc.sections} />;
}
