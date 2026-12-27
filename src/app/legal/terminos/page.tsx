import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocument, LegalEmail, OwnerLink, P, UL, type LegalSection } from "@/components/legal/legal-document";
import { marketDataSources, retention } from "@/components/legal/legal-data";
import { paidPlansTerms } from "@/components/legal/paid-plans";
import { legal, routes, site } from "@/lib/site";
import { socialMeta } from "@/lib/social-meta";
import { getI18n } from "@/server/i18n";
import * as en from "./content-en";

const title = "Términos y condiciones";
const description = `Condiciones de uso de ${site.name}: cuenta, uso aceptable, tus contenidos, perfil e invitaciones, datos de mercado sin garantía, ausencia de asesoramiento financiero y wallets en solo lectura.`;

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
          <li>
            Traer tus operaciones de los brókers y exchanges que conectes con una clave de solo lectura, o del archivo que
            descargues de ellos.
          </li>
          <li>
            Personalizar tu perfil con un nombre, una foto y marcos, conseguir marcos por hitos y eventos y, si quieres,
            compartir un perfil público, con los datos que elijas enseñar en él, y tu enlace de invitación.
          </li>
          <li>Exportar tus datos y borrar tu cuenta cuando quieras.</li>
        </UL>
        <P>
          {site.name} <strong>no</strong> es un banco, una entidad de pago, una plataforma de intercambio ni una empresa
          de servicios de inversión: no custodia dinero ni criptoactivos, no ejecuta órdenes, no se conecta a tus cuentas
          bancarias y no puede mover fondos.
        </P>
        <P>
          El servicio es gratuito y puede mostrar publicidad, tanto en la aplicación como en las guías públicas del sitio
          web. En la aplicación los anuncios no se eligen con tus datos. Si pagas, es porque quieres: las funciones de pago
          son opcionales, se informa de su precio antes de contratarlas y nunca se cobra nada sin tu aceptación expresa.
        </P>
        <P>
          La sección «Links de interés» explica productos de otras empresas. Algunos de sus enlaces son de invitación: si
          te das de alta con ellos, {legal.ownerName} puede recibir una comisión de esa empresa, sin coste para ti. La
          ficha de cada producto indica si su enlace lo es. Usarlos es opcional, y lo que contrates será con esa empresa y
          según sus condiciones.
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
          <li>
            Usar en tu perfil fotos o nombres que no cumplan lo dicho en «Perfil, marcos e invitaciones», o crear
            cuentas falsas para inflar las invitaciones o conseguir recompensas.
          </li>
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
          Los datos y archivos que introduces (movimientos, notas, fotos de tickets, operaciones, direcciones de wallets,
          tu nombre público y tu foto de perfil) son tuyos y lo siguen siendo. Nos concedes únicamente una licencia no
          exclusiva, gratuita y limitada al tiempo en que mantengas la cuenta para almacenarlos, procesarlos y
          mostrártelos con el único fin de prestarte el servicio; si haces público tu perfil, también para mostrar su
          contenido a quien tenga el enlace mientras siga público. No los usamos para publicidad ni los compartimos salvo
          en los casos descritos en la Política de privacidad.
        </P>
        <P>
          Eres responsable de tener derecho a subir lo que subes. Puedes descargar una copia completa en cualquier
          momento desde Ajustes → Tus datos.
        </P>
      </>
    ),
  },
  {
    id: "perfil",
    title: "Perfil, marcos e invitaciones",
    content: (
      <>
        <P>
          Tu perfil es privado salvo que tú lo hagas público. Lo que pongas en un perfil público lo puede ver cualquiera
          que tenga el enlace, así que piensa bien qué foto, qué nombre y qué datos enseñas.
        </P>
        <UL>
          <li>
            <strong>Fotos y nombres aceptables.</strong> Usa solo fotos y nombres sobre los que tengas derecho. No se
            permiten contenidos sexuales, violentos, de odio, discriminatorios, que acosen o amenacen, que muestren datos
            personales de otras personas o a menores sin permiso de sus responsables, que suplanten a otra persona, marca
            o entidad (incluidos {site.name} y {legal.ownerName}), ni publicidad o enlaces engañosos.
          </li>
          <li>
            <strong>Datos que enseñas.</strong> Si eliges enseñar cuentas, inversiones o criptomonedas, lo haces bajo tu
            responsabilidad y solo como información tuya. No publiques datos falsos para engañar a otras personas ni uses
            tu perfil para captar dinero, vender señales o recomendar inversiones. Si la cuenta la usáis varias personas,
            pídeles permiso antes. {site.name} no comprueba esos datos ni los avala: lo que veas en un perfil lo ha
            apuntado su titular, puede ser incompleto o falso, y no es asesoramiento financiero ni una recomendación para
            invertir.
          </li>
          <li>
            <strong>Denuncias y bloqueos.</strong> Si ves un perfil que incumple estas normas, pulsa «Denunciar este
            perfil» o escríbenos a <LegalEmail /> indicando su dirección. Lo revisaremos lo antes posible. Con tu cuenta
            también puedes bloquear a esa persona. En una cuenta compartida puedes denunciar a alguien, salir de ella o,
            si es tuya, quitarle el acceso.
          </li>
          <li>
            <strong>Retirada de contenidos.</strong> Podemos hacer privado un perfil, quitar su foto y su nombre público
            o pedirte que cambies el nombre o la dirección cuando incumplan estas normas o lo exija la ley, sin aviso
            previo si el caso lo justifica. Un perfil retirado no se puede volver a hacer público ni tener foto hasta que
            lo revisemos: escríbenos a <LegalEmail /> si crees que es un error. Si se repite o es grave, se aplica lo previsto en «Baja y terminación».
          </li>
          <li>
            <strong>Marcos y recompensas.</strong> La experiencia, los niveles, los marcos y demás recompensas (por nivel, hitos,
            eventos, regalos o invitaciones) son elementos decorativos de la aplicación: no tienen valor económico, no se pueden canjear por
            dinero ni transferir a otra cuenta, y su catálogo, su diseño y las condiciones para conseguirlos pueden
            cambiar o retirarse. Los marcos de evento solo se pueden conseguir en sus fechas.
          </li>
          <li>
            <strong>Invitaciones.</strong> Una invitación solo vale para cuentas nuevas, una vez por cuenta, y cuenta
            cuando la persona invitada apunta su primer movimiento. Podemos anular las invitaciones y recompensas obtenidas
            con cuentas falsas o de forma fraudulenta.
          </li>
          <li>
            <strong>Cuentas compartidas.</strong> Compartir una cuenta de dinero da acceso a sus apuntes en la aplicación,
            no a ningún dinero ni a tu banco. Envía el enlace solo a la persona con la que quieras compartirla: cualquiera
            que lo tenga puede usarlo, una vez. Tú decides si quien se une solo ve la cuenta, apunta en ella o también cambia y
            borra los movimientos de los demás. El reparto por porcentajes y el aviso de quién debe a quién son un cálculo
            orientativo con lo que habéis apuntado: la aplicación no mueve dinero ni reclama deudas.
          </li>
          <li>
            <strong>Tienda.</strong> Algunos marcos aparecen como «Próximamente»: la tienda aún no está abierta y no se
            puede comprar nada. Si algún día se abre, se aplicará lo dicho sobre las funciones de pago en «Descripción del
            servicio».
          </li>
        </UL>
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
          mantener ningún activo. Que un producto aparezca en «Links de interés» no significa que sea adecuado para ti.
          Invertir conlleva riesgos, incluida la pérdida del capital, y las rentabilidades pasadas no garantizan
          rentabilidades futuras.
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
  ...paidPlansTerms("es"),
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
          inmediato e irreversible e incluye todos tus datos, tu perfil y las fotos de los tickets y de perfil; descarga antes una copia si la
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

const intro = (
  <p>
    Las reglas del juego, en claro: qué ofrece {site.name}, qué esperamos de ti y qué no hacemos. Entre otras cosas: no
    damos consejos de inversión y no podemos tocar tus criptomonedas.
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
    alternates: { canonical: routes.legal.terms },
    ...socialMeta({
      title: `${doc.title} · ${site.name}`,
      description: doc.description,
      path: routes.legal.terms,
      type: "article",
      lang,
    }),
  };
}

export default async function TerminosPage() {
  const { t, lang } = await getI18n();
  const doc = t(es, en);
  return <LegalDocument lang={lang} title={doc.title} path={routes.legal.terms} intro={doc.intro} sections={doc.sections} />;
}
