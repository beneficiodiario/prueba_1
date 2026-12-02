import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocument, LegalEmail, OwnerLink, P, UL, type LegalSection } from "@/components/legal/legal-document";
import { marketDataSources, retention } from "@/components/legal/legal-data";
import { legal, routes, site } from "@/lib/site";

const title = "Términos y condiciones";
const description = `Condiciones de uso de ${site.name}: cuenta, uso aceptable, tus contenidos, datos de mercado sin garantía, ausencia de asesoramiento financiero y wallets en solo lectura.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: routes.legal.terms },
  openGraph: { title: `${title} · ${site.name}`, description, url: routes.legal.terms, type: "article", siteName: site.name, locale: "es_ES" },
  twitter: { title: `${title} · ${site.name}`, description },
};

const sections: LegalSection[] = [
  {
    id: "partes",
    title: "Quiénes somos y aceptación",
    content: (
      <>
        <P>
          Estos términos regulan el uso de {site.name} (el «servicio»), la aplicación de <OwnerLink />,{" "}
          {legal.ownerDescription} (el «titular»). Puedes contactar con el titular en <LegalEmail />.
        </P>
        <P>
          Al crear una cuenta declaras haber leído y aceptado estos términos. Si no estás de acuerdo, no crees la cuenta
          o bórrala en cualquier momento. El tratamiento de tus datos se explica en la{" "}
          <Link href={routes.legal.privacy}>Política de privacidad</Link>.
        </P>
      </>
    ),
  },
  {
    id: "servicio",
    title: "Descripción del servicio",
    content: (
      <>
        <P>{site.name} es una herramienta gratuita de finanzas personales que te permite:</P>
        <UL>
          <li>Registrar gastos e ingresos, organizarlos en categorías y fijar presupuestos.</li>
          <li>
            Leer tickets a partir de una foto. El reconocimiento se hace en tu dispositivo. Si el servicio tiene
            habilitada la lectura con IA y tú la activas, la foto se lee también con un servicio de IA externo.
          </li>
          <li>
            Registrar operaciones de inversión en criptomonedas, acciones y fondos cotizados (ETF) y consultar su valor
            aproximado con precios obtenidos de fuentes públicas.
          </li>
          <li>Consultar en modo solo lectura el saldo de direcciones públicas de wallets de criptomonedas.</li>
          <li>Exportar tus datos y borrar tu cuenta cuando quieras.</li>
        </UL>
        <P>
          {site.name} <strong>no</strong> es un banco, una entidad de pago, una plataforma de intercambio ni una empresa
          de servicios de inversión: no custodia dinero ni criptoactivos, no ejecuta órdenes, no se conecta a tus cuentas
          bancarias y no puede mover fondos.
        </P>
        <P>
          El servicio es gratuito y no muestra publicidad. Si en el futuro se ofrecieran funciones de pago, serían
          opcionales, se informaría de su precio antes de contratarlas y nunca se cobraría nada sin tu aceptación
          expresa.
        </P>
      </>
    ),
  },
  {
    id: "cuenta",
    title: "Cuenta y requisitos",
    content: (
      <>
        <UL>
          <li>
            Debes tener al menos <strong>14 años</strong>. Si eres menor de edad, te recomendamos usar el servicio con
            conocimiento de tus progenitores o tutores.
          </li>
          <li>Los datos que facilites al registrarte deben ser veraces y debes mantenerlos actualizados.</li>
          <li>
            Entras con un código de 6 cifras que te enviamos a tu correo y que caduca a los{" "}
            {retention.accessCodeMinutes} minutos; la cuenta se crea la primera vez que lo usas. Crear una contraseña es
            opcional.
          </li>
          <li>
            La cuenta es personal. Eres responsable de proteger el acceso a tu correo electrónico, de no compartir los
            códigos que recibes, de custodiar tu contraseña si la creas y de la actividad que se realice con tu cuenta.
            Si sospechas de un acceso no autorizado, cierra las sesiones abiertas, cambia la contraseña si tienes una y
            avísanos en <LegalEmail />.
          </li>
        </UL>
      </>
    ),
  },
  {
    id: "uso",
    title: "Uso aceptable",
    content: (
      <>
        <P>Te comprometes a usar el servicio de forma lícita y, en particular, a no:</P>
        <UL>
          <li>Usarlo para actividades ilegales, blanqueo de capitales, fraude o para registrar datos de terceros sin derecho a ello.</li>
          <li>Intentar acceder a cuentas o datos de otras personas, o a partes no públicas de los sistemas.</li>
          <li>
            Sondear, escanear o probar la vulnerabilidad del servicio sin autorización, salvo la notificación responsable
            de fallos de seguridad a <LegalEmail />.
          </li>
          <li>
            Sobrecargar el servicio, eludir sus límites de uso o automatizar peticiones masivas (por ejemplo, a los
            precios de mercado o a la lectura de tickets).
          </li>
          <li>Subir contenido ilícito, malicioso o que vulnere derechos de terceros.</li>
        </UL>
      </>
    ),
  },
  {
    id: "contenido",
    title: "Tus contenidos",
    content: (
      <>
        <P>
          Los datos y archivos que introduces (movimientos, notas, fotos de tickets, operaciones, direcciones de wallets)
          son tuyos y lo siguen siendo. Nos concedes únicamente una licencia no exclusiva, gratuita y limitada al tiempo
          en que mantengas la cuenta para almacenarlos, procesarlos y mostrártelos con el único fin de prestarte el
          servicio. No los usamos para publicidad ni los compartimos salvo en los casos descritos en la Política de
          privacidad.
        </P>
        <P>
          Eres responsable de tener derecho a subir lo que subes. Puedes descargar una copia completa en cualquier
          momento desde Ajustes → Tus datos.
        </P>
      </>
    ),
  },
  {
    id: "mercado",
    title: "Precios y datos de mercado",
    content: (
      <>
        <P>
          Los precios de criptomonedas, acciones, ETF y fondos, los tipos de cambio y los saldos de wallets proceden de
          fuentes públicas de terceros ({marketDataSources.join("; ")}; y exploradores y nodos públicos de cadenas de
          bloques). Se muestran <strong>«tal cual»</strong>, sin garantía de exactitud,
          integridad ni actualidad: pueden llegar con retraso, contener errores, no estar disponibles para algunos
          activos o dejar de actualizarse temporalmente.
        </P>
        <P>
          Los valores y rentabilidades que calcula {site.name} son aproximaciones basadas en los datos que tú introduces y
          en esos precios. No sirven como valoración oficial, justificante fiscal ni prueba ante terceros.
        </P>
      </>
    ),
  },
  {
    id: "asesoramiento",
    title: "No es asesoramiento financiero",
    content: (
      <>
        <P>
          <strong>
            {site.name} no presta asesoramiento financiero, de inversión, fiscal ni jurídico, ni hace recomendaciones
            personalizadas.
          </strong>{" "}
          Nada de lo que muestra (gráficos, rentabilidades, resúmenes o ejemplos) es una invitación a comprar, vender o
          mantener ningún activo. Invertir conlleva riesgos, incluida la pérdida del capital, y las rentabilidades pasadas
          no garantizan rentabilidades futuras.
        </P>
        <P>
          Las decisiones sobre tu dinero son exclusivamente tuyas. Si necesitas consejo, acude a un profesional o entidad
          autorizados por la CNMV o el Banco de España.
        </P>
      </>
    ),
  },
  {
    id: "wallets",
    title: "Wallets en solo lectura",
    content: (
      <>
        <P>
          Para consultar una wallet solo introduces su dirección pública o su clave pública extendida (xpub). Con esa
          información únicamente se puede leer el saldo; {site.name} no puede firmar transacciones ni mover fondos.
        </P>
        <UL>
          <li>
            <strong>Nunca</strong> te pediremos tu frase semilla, tus claves privadas ni las contraseñas de tus exchanges.
            Si alguien lo hace en nuestro nombre, es un intento de fraude: no las facilites y avísanos.
          </li>
          <li>
            La custodia de tus criptoactivos, de tus dispositivos (por ejemplo, un Ledger o un Trezor) y de tus claves es
            responsabilidad tuya.
          </li>
          <li>
            Ten en cuenta que una xpub permite ver todas las direcciones y movimientos de esa cuenta en la cadena de
            bloques; compártela solo con servicios en los que confíes.
          </li>
          <li>
            Para leer el saldo, nuestro servidor consulta la dirección (o las direcciones que se derivan de la xpub) en
            exploradores y nodos públicos de la cadena, como se detalla en la{" "}
            <Link href={routes.legal.privacy}>Política de privacidad</Link>. Esos servicios no reciben tu nombre ni tu
            correo.
          </li>
        </UL>
      </>
    ),
  },
  {
    id: "disponibilidad",
    title: "Disponibilidad y cambios del servicio",
    content: (
      <>
        <P>
          Procuramos que el servicio esté disponible de forma continua, pero puede interrumpirse por mantenimiento,
          actualizaciones, fallos técnicos o causas ajenas a nuestro control. Podemos mejorar, modificar o retirar
          funciones. Si una funcionalidad relevante va a desaparecer, intentaremos avisarte con antelación razonable para
          que puedas exportar tus datos.
        </P>
        <P>
          Te recomendamos descargar de vez en cuando una copia de tus datos desde Ajustes → Tus datos.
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
          En la medida en que lo permita la ley, y teniendo en cuenta que el servicio es gratuito, el titular no será
          responsable de:
        </P>
        <UL>
          <li>Decisiones económicas o de inversión que tomes basándote en la información del servicio.</li>
          <li>Errores, retrasos o falta de disponibilidad de los precios y saldos procedentes de terceros.</li>
          <li>Errores en la lectura automática de tickets que no hayas revisado antes de guardar.</li>
          <li>
            Pérdidas derivadas de que terceros obtengan tu contraseña, tus códigos de acceso o el acceso a tu correo por
            causas no imputables al titular.
          </li>
          <li>Interrupciones del servicio por causas de fuerza mayor o ajenas a su control razonable.</li>
        </UL>
        <P>
          Estas limitaciones no se aplican a los daños causados por dolo o culpa grave del titular, a los daños personales
          ni a ningún otro supuesto en que la ley no permita limitar la responsabilidad.{" "}
          <strong>
            Nada de lo dispuesto en estos términos limita los derechos que te reconoce como consumidor el Real Decreto
            Legislativo 1/2007 (Ley General para la Defensa de los Consumidores y Usuarios) ni el resto de normativa
            imperativa.
          </strong>
        </P>
      </>
    ),
  },
  {
    id: "baja",
    title: "Baja y terminación",
    content: (
      <>
        <P>
          Puedes dejar de usar el servicio y borrar tu cuenta en cualquier momento desde Ajustes → Tus datos. El borrado es
          inmediato e irreversible e incluye todos tus datos y las fotos de los tickets; descarga antes una copia si la
          quieres conservar. Para confirmar que eres tú, te pediremos tu contraseña o, si no tienes, que hayas entrado
          hace menos de 24 horas (puedes volver a entrar con un código). También puedes pedirlo escribiendo a <LegalEmail />.
        </P>
        <P>
          Podemos suspender o cancelar una cuenta si se incumplen de forma grave o reiterada estos términos (por ejemplo,
          intentos de acceso a datos ajenos o abuso del servicio), o si así lo exige una autoridad. Salvo que lo impida la
          ley o un riesgo para la seguridad, te avisaremos explicando el motivo y podrás descargar tus datos.
        </P>
      </>
    ),
  },
  {
    id: "cambios",
    title: "Cambios en estos términos",
    content: (
      <>
        <P>
          Podemos modificar estos términos por cambios en el servicio o en la normativa. Publicaremos la nueva versión con
          su fecha y, si los cambios son relevantes, te avisaremos dentro de la aplicación o por correo con antelación
          razonable. Si no estás de acuerdo, puedes borrar tu cuenta antes de que entren en vigor; si sigues usando el
          servicio después, se entenderá que los aceptas.
        </P>
      </>
    ),
  },
  {
    id: "ley",
    title: "Ley aplicable y jurisdicción",
    content: (
      <>
        <P>
          Estos términos se rigen por la ley española. Si actúas como consumidor, para cualquier controversia serán
          competentes los juzgados y tribunales del lugar donde residas, y conservas la protección que te otorguen las normas
          imperativas de tu país de residencia habitual en la Unión Europea.
        </P>
        <P>
          Antes de acudir a los tribunales, te invitamos a escribirnos a <LegalEmail /> para intentar resolver el problema.
          También puedes acudir a las juntas arbitrales de consumo o a otros sistemas de resolución alternativa de
          litigios de consumo reconocidos en España.
        </P>
        <P>
          Consulta también el <Link href={routes.legal.notice}>Aviso legal</Link> y la{" "}
          <Link href={routes.legal.cookies}>Política de cookies</Link>.
        </P>
      </>
    ),
  },
];

export default function TerminosPage() {
  return (
    <LegalDocument
      title={title}
      path={routes.legal.terms}
      intro={
        <p>
          Las reglas del juego, en claro: qué ofrece {site.name}, qué esperamos de ti y qué no hacemos. Entre otras cosas: no
          damos consejos de inversión y no podemos tocar tus criptomonedas.
        </p>
      }
      sections={sections}
    />
  );
}
