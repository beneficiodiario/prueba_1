import type { Metadata } from "next";
import Link from "next/link";
import {
  aiProvider,
  assistantAccess,
  brokerServices,
  chainDataSources,
  infrastructureProviders,
  marketDataSources,
  pushServices,
  retention,
  storedData,
} from "@/components/legal/legal-data";
import { PaymentProvider, paidPlansPurposes } from "@/components/legal/paid-plans";
import {
  ExternalLink,
  H3,
  LegalDocument,
  LegalEmail,
  OwnerLink,
  P,
  Table,
  UL,
  type LegalSection,
} from "@/components/legal/legal-document";
import { legal, routes, site } from "@/lib/site";
import { socialMeta } from "@/lib/social-meta";
import { getI18n } from "@/server/i18n";
import * as en from "./content-en";

const title = "Política de privacidad";
const description = `Qué datos trata ${site.name}, para qué, con qué base jurídica, dónde se guardan, con quién se comparten, cuánto tiempo se conservan y cómo ejercer tus derechos (RGPD y LOPDGDD).`;

const settingsPath = "Ajustes → Tus datos";
const providersOutsideEea = infrastructureProviders.filter((p) => p.outsideEea);

const sections: LegalSection[] = [
  {
    id: "responsable",
    title: "Responsable del tratamiento",
    content: (
      <>
        <UL>
          <li>
            <strong>Responsable:</strong> <OwnerLink />, {legal.ownerDescription}.
          </li>
          <li>
            <strong>Contacto para privacidad:</strong> <LegalEmail />
          </li>
        </UL>
        <P>
          No se ha designado un delegado de protección de datos porque la actividad no está entre los supuestos del
          artículo 37 del RGPD ni del artículo 34 de la LOPDGDD. Para cualquier cuestión sobre tus datos puedes escribir
          a la dirección anterior.
        </P>
        <P>
          Esta política se aplica al sitio web {site.url} y a la aplicación {site.name} en cualquier dispositivo
          (navegador, app instalada en la pantalla de inicio o versión empaquetada para iOS y Android).
        </P>
      </>
    ),
  },
  {
    id: "datos",
    title: "Qué datos tratamos",
    content: (
      <>
        <P>Solo tratamos los datos necesarios para que la aplicación funcione. Por categorías:</P>
        <H3>Datos de tu cuenta y del acceso</H3>
        <UL>
          <li>Nombre y dirección de correo electrónico.</li>
          <li>
            Los códigos de acceso de 6 cifras que te enviamos por correo para entrar. Se guardan transformados con una
            función hash, nunca en claro, y caducan a los {retention.accessCodeMinutes} minutos.
          </li>
          <li>
            Si decides crear una contraseña (es opcional), nunca se guarda en claro: se almacena transformada con una
            función de derivación de claves (hash) resistente a ataques, de forma que ni siquiera el responsable puede
            conocerla.
          </li>
        </UL>
        <H3>Datos financieros que tú introduces</H3>
        <UL>
          <li>
            Gastos e ingresos: importe, moneda, fecha, hora de la compra (si la pones o sale en el ticket), categoría,
            comercio, método de pago, impuestos y notas que añadas.
          </li>
          <li>
            Si importas el extracto de tu banco, el archivo se lee en tu dispositivo y no se sube. Solo guardamos los
            movimientos que confirmes y cuáles fueron los de la última importación, para que puedas deshacerla.
          </li>
          <li>
            Categorías, etiquetas, presupuestos y objetivos de ahorro que crees, y las reglas que pones para ordenar tus
            movimientos.
          </li>
          <li>
            Gastos e ingresos que se repiten: nombre, importe, cada cuánto, cuenta y, en una hipoteca o un préstamo, lo que
            queda por pagar y su interés.
          </li>
          <li>
            Inmuebles que añadas: nombre, tipo, comunidad autónoma (no pedimos la dirección), compra, qué parte es tuya,
            valoraciones, hipoteca y alquiler.
          </li>
          <li>
            Cuentas que crees para repartir tu dinero: nombre, tipo, moneda, saldo y traspasos entre ellas. Los apuntas
            tú; la aplicación no se conecta a tu banco ni te pide ningún número de cuenta.
          </li>
          <li>
            Si compartes una cuenta: con quién, con el nombre que esa persona eligió al unirse, su permiso, su porcentaje si
            se lo pones, quién ha apuntado cada movimiento y los pagos entre vosotros que marquéis como hechos. Si te unes a
            la de otra persona, cuál es, quién te invitó y si sumas tu parte en tu total.
          </li>
          <li>
            Gastos que divides: concepto, total, fecha, los nombres que escribas (basta con el de pila o un mote), la parte
            de cada persona y quién te ha pagado. Si creas un enlace para que cada una vea la suya, también el nombre y la
            nota que pongas en él, cuándo caduca y quién ha avisado de que ya ha pagado. El código del enlace se guarda
            transformado con una función hash.
          </li>
          <li>
            Operaciones de inversión: activo (por ejemplo, su símbolo de cotización), cantidad, precio, comisiones y
            fecha. En algunos tipos, también sus condiciones, como el interés, el vencimiento o la plataforma.
          </li>
          <li>Dividendos e intereses que apuntes como cobrados: importe, retenciones, fecha y cuenta de destino.</li>
          <li>
            Si conectas un bróker o un exchange, algo que decides tú y en cada caso: la clave de solo lectura que creas en su
            web, que guardamos cifrada; las operaciones, los dividendos y los intereses que leemos con ella; cuánto dice que
            tienes de cada inversión, y cuándo lo leímos. No guardamos tu nombre, tus datos de contacto ni tus cuentas bancarias.
          </li>
          <li>
            Si importas el archivo de tu bróker, se lee en tu dispositivo y no se sube: a nuestro servidor solo llegan sus
            operaciones, dividendos e intereses. Guardamos los que confirmes y cuáles fueron los de la última importación,
            para que puedas deshacerla.
          </li>
          <li>
            Wallets en modo solo lectura: red, dirección pública o clave pública extendida (xpub), la etiqueta que le
            pongas, su origen declarado (por ejemplo, «Ledger») y los últimos saldos leídos de la cadena de bloques.
            Ten en cuenta que una dirección o una xpub permite ver en la cadena de bloques todos los movimientos
            asociados a ella.{" "}
            <strong>
              Nunca tratamos frases semilla ni claves privadas; la aplicación no tiene ningún campo para ellas.
            </strong>
          </li>
        </UL>
        <H3>Pagos con el móvil</H3>
        <UL>
          <li>
            Solo si lo activas. En Android, la aplicación lee los avisos de pago de Google Wallet, también cuando está
            cerrada. El permiso que te pide Android vale para todas las notificaciones, pero la aplicación descarta las de
            cualquier otra sin mirar su contenido. De tu móvil salen solo el importe con su moneda, el comercio y la fecha:
            el texto del aviso no se guarda ni se envía.
          </li>
          <li>
            En iPhone, lo que envíe el atajo que tú prepares en la app Atajos: el importe y el comercio de cada pago, o el
            importe y el concepto que dictes. Lo que dices a Siri lo trata Apple según sus condiciones.
          </li>
          <li>
            De cada móvil conectado: el nombre que le pongas, su zona horaria, cuándo se usó por última vez y su código de
            acceso, transformado con una función hash. Ese código solo sirve para dejar pagos en tu
            bandeja, donde tú los revisas.
          </li>
        </UL>
        <H3>Fotos de tickets</H3>
        <UL>
          <li>
            El texto del ticket se reconoce en tu propio dispositivo. La imagen se sube a tu cuenta solo cuando guardas
            el gasto (o, si has activado la lectura con IA, también en el momento de leerla, para reenviarla al
            proveedor de IA sin guardarla). Antes de almacenarla o reenviarla la recomprimimos y eliminamos sus
            metadatos (EXIF), incluidas las coordenadas GPS y los datos del dispositivo.
          </li>
          <li>
            El texto reconocido en el ticket y los campos propuestos (comercio, importe, fecha, hora, categoría) que tú revisas
            antes de guardar.
          </li>
        </UL>
        <H3>Perfil, marcos e invitaciones</H3>
        <UL>
          <li>
            Si personalizas tu perfil: el nombre público que elijas, la dirección pública de tu perfil, el marco que
            usas y los que has conseguido, si el perfil es público o privado y qué datos eliges enseñar en él. Si no eliges un nombre, se usa el de tu
            cuenta o «Persona usuaria»; nunca se saca de tu correo.
          </li>
          <li>
            La foto de perfil, si subes una. En nuestro servidor la recortamos a 256 × 256 píxeles, la recomprimimos y
            le quitamos todos los metadatos (EXIF, ubicación GPS, datos del dispositivo); nunca se guarda el archivo
            original. Puedes quitarla cuando quieras y se borra en el momento.
          </li>
          <li>
            Los hitos (por ejemplo, «apunta tu primer movimiento» o «30 días distintos con movimientos») se calculan con
            lo que ya guardas, contando hábitos y nunca importes. Solo se guardan los marcos que consigues.
          </li>
          <li>
            Tu código de invitación. Si entras con el enlace de invitación de otra persona, guardamos que te invitó, para
            contarlo cuando apuntes tu primer movimiento. Quien invita solo ve cuántas personas se han unido con su enlace
            y cuántas han empezado a usar la app, nunca quiénes. Tu enlace de invitación enseña a quien lo abra el nombre
            público que hayas elegido o, si no, tu dirección pública, aunque tu perfil sea privado; si no has elegido
            ninguno de los dos, no enseña ningún nombre. El código viaja en el propio enlace: no usamos cookies ni
            almacenamiento del navegador para ello.
          </li>
          <li>
            Si bloqueas a alguien: a quién y cuándo. La otra persona no recibe ningún aviso. Se borra al desbloquearla o
            cuando cualquiera de las dos elimina su cuenta.
          </li>
          <li>
            Si denuncias un perfil o a alguien de una cuenta compartida: su dirección o el nombre de la cuenta y quién
            participa en ella (sin saldo ni movimientos), el motivo, lo que escribas y, si has entrado en tu cuenta, tu
            correo. Nos llega por correo electrónico y no se guarda en la aplicación. A la persona denunciada no le decimos
            quién ha sido.
          </li>
        </UL>
        <H3>Racha, experiencia y metas diarias</H3>
        <UL>
          <li>
            Si las usas: tu experiencia y tu racha, los días que has entrado, las metas que eliges, las que te han salido y
            si las has cumplido. Se calculan con los movimientos, las cuentas y los presupuestos que ya guardas. No aparecen en tu
            perfil público, salvo el marco que lleves puesto.
          </li>
          <li>
            Para saber a qué hora apuntas una compra usamos la zona horaria aproximada de tu conexión. No la guardamos.
          </li>
          <li>
            Contamos cuántas veces se consigue cada meta en total, sin guardar de quién, para retirar las que no
            funcionan.
          </li>
        </UL>
        <H3>Preferencias</H3>
        <UL>
          <li>
            Moneda principal, idioma, si has completado la introducción y si has dado tu consentimiento a la lectura de
            tickets con IA. El idioma se guarda además en una cookie de tu dispositivo, para enseñarte la web en ese
            idioma también antes de entrar.
          </li>
          <li>
            Si tienes algún recurrente que se apunta solo, la zona horaria de tu dispositivo, para apuntarlo en tu día y no en
            el nuestro. Se borra cuando ya no queda ninguno.
          </li>
          <li>
            En tu navegador (no en nuestros servidores): el tema claro u oscuro, el alto contraste, tu elección en el aviso de cookies, si
            has descartado la invitación a instalar la app y si has activado o rechazado los avisos en ese dispositivo. Lo detalla la{" "}
            <Link href={routes.legal.cookies}>Política de cookies</Link>.
          </li>
          <li>
            En la app de Android, solo en tu móvil: si pides la huella o la cara al abrirla y, si pones el widget de resumen
            y eliges ver los importes, el gasto del mes y tu dinero, que se borran al cerrar sesión. La huella y la cara las comprueba Android:
            Velora no las recibe ni las guarda. Este bloqueo tapa la pantalla; no cifra tus datos.
          </li>
        </UL>
        <H3>Avisos en tus dispositivos</H3>
        <UL>
          <li>
            Solo si los activas: la dirección de envío que da tu navegador o Android a cada dispositivo, con sus claves de
            cifrado, el navegador y el sistema operativo, el idioma y la fecha, y qué avisos se te han enviado ya. Velora te los propone al entrar y no se activan si no aceptas.
          </li>
          <li>
            Los avisos pueden nombrar un gasto recurrente, una categoría, un comercio, una cuenta compartida, a quien ha apuntado algo
            en ella o un gasto dividido y a quien dice que ya te ha pagado. <strong>Nunca llevan importes, saldos ni totales</strong>, porque se ven con la pantalla bloqueada.
          </li>
        </UL>
        <H3>Datos técnicos y de seguridad</H3>
        <UL>
          <li>
            De cada sesión iniciada: dirección IP, tipo de navegador y dispositivo (user agent), fecha de inicio y de
            caducidad.
          </li>
          <li>
            Contadores temporales de intentos (por ejemplo, de peticiones de código o de subidas de foto de perfil),
            algunos asociados a tu dirección IP, para frenar abusos. Caducan solos.
          </li>
          <li>
            Los registros técnicos que generan los proveedores de infraestructura al atender las peticiones (por
            ejemplo, dirección IP, fecha, ruta solicitada y código de respuesta). La aplicación no escribe en ellos
            contraseñas, códigos de acceso, direcciones de wallets ni el contenido de los tickets.
          </li>
        </UL>
        <P>
          No tratamos categorías especiales de datos (artículo 9 del RGPD) y te pedimos que no las incluyas en notas o
          descripciones. No elaboramos perfiles con fines publicitarios ni compramos datos a terceros.
        </P>
      </>
    ),
  },
  {
    id: "donde",
    title: "Dónde se guardan tus datos",
    content: (
      <>
        <P>
          Todo lo que guarda {site.name} está en una única base de datos Upstash Redis alojada en la región de Fráncfort
          (Alemania, Unión Europea). No hay otro almacenamiento de ficheros: las fotos de los tickets también se guardan
          ahí. En concreto, la base de datos contiene:
        </P>
        <UL>
          {storedData.map((item) => (
            <li key={item}>{item.charAt(0).toUpperCase() + item.slice(1)}.</li>
          ))}
        </UL>
        <P>
          Además guarda, sin ningún dato tuyo, una caché temporal de precios de mercado que caduca sola y cuántas veces al
          día se pulsa cada enlace de «Links de interés»: solo el total, nunca quién lo ha pulsado. La aplicación se
          ejecuta en funciones de servidor de Vercel, también en la región de Fráncfort.
        </P>
      </>
    ),
  },
  {
    id: "perfil-publico",
    title: "Perfil público",
    content: (
      <>
        <P>
          Tu perfil es <strong>privado por defecto</strong>. Solo si tú lo haces público, cualquiera que tenga el enlace
          (en {site.url}/u/ seguido de la dirección que elijas) puede ver:
        </P>
        <UL>
          <li>tu nombre público, tu foto de perfil y el marco que uses;</li>
          <li>las insignias de los hitos que hayas conseguido (su nombre y su descripción, sin cifras tuyas);</li>
          <li>el mes y el año en que te uniste;</li>
          <li>tu código de invitación, para que quien lo visite pueda unirse con él.</li>
        </UL>
        <P>
          <strong>Tus números no se enseñan salvo que tú lo elijas.</strong> En tu perfil puedes decidir, uno a uno, si
          enseñas cada una de tus cuentas, tus movimientos sin cuenta, cada tipo de inversión (cripto, ETF, acciones…) y las
          criptomonedas de cada una de tus wallets. Todo empieza apagado. Con lo que enciendas:
        </P>
        <UL>
          <li>
            quien no haya iniciado sesión ve solo los nombres: de tus cuentas y las categorías en las que gastas, de tus
            inversiones y de tus criptomonedas. Ningún importe, cantidad ni porcentaje;
          </li>
          <li>
            cualquier persona con cuenta en {site.name}, y crearla es gratis, ve además los números: de cada cuenta, su
            saldo, sus ingresos y gastos y la fecha, la categoría y el importe de cada movimiento; de tus inversiones, qué
            tienes, cuánto y su resultado; de tus wallets, cantidades redondeadas de cada criptomoneda y sus redes;
          </li>
          <li>
            el comercio o concepto de los movimientos y tus compras y ventas de inversión solo se ven si los enciendes
            aparte. El concepto puede contener nombres de otras personas: tenlo en cuenta antes de encenderlo.
          </li>
        </UL>
        <P>
          Es solo lectura: nadie puede cambiar nada desde tu perfil. Si enseñas una cuenta que compartes con otras personas,
          también se ven los movimientos que ellas apunten en ella, sin decir quién los apuntó. Si la repartís por
          porcentajes, solo se ve tu parte del saldo, los ingresos y los gastos, y ningún movimiento.
        </P>
        <P>
          Nunca muestra tu correo, tus notas, las fotos de tus tickets, las direcciones ni los nombres de tus wallets, ni
          identificadores internos de tu cuenta. La página pide
          a los buscadores que no la indexen, pero quien tenga el enlace puede verla y compartirla, y las redes sociales o
          aplicaciones de mensajería pueden mostrar una vista previa con tu nombre y tu foto. Puedes volver a hacerlo
          privado en cualquier momento: la página deja de verse en menos de un minuto, aunque la foto y la imagen de
          vista previa pueden seguir unos minutos en las cachés de los navegadores, de la red de distribución y de las
          propias redes sociales. Apagar cualquiera de los datos funciona igual. Lo que alguien haya visto, copiado o
          capturado mientras estaba público no lo podemos recuperar.
        </P>
      </>
    ),
  },
  {
    id: "finalidades",
    title: "Finalidades y bases jurídicas",
    content: (
      <>
        <Table
          caption="Finalidades del tratamiento y su base jurídica"
          head={["Finalidad", "Datos", "Base jurídica (RGPD)"]}
          rows={[
            [
              "Crear y gestionar tu cuenta, permitirte entrar con un código enviado por correo (o con tu contraseña, si la creas) y restablecer la contraseña.",
              "Cuenta, códigos de acceso, sesión",
              "Ejecución del contrato (art. 6.1.b)",
            ],
            [
              "Prestar el servicio: guardar y mostrarte tus movimientos, categorías, presupuestos, inversiones y wallets; calcular resúmenes y rentabilidades.",
              "Datos financieros, preferencias",
              "Ejecución del contrato (art. 6.1.b)",
            ],
            [
              "Leer tickets en tu dispositivo y guardar la foto y los campos cuando guardas el gasto.",
              "Fotos y texto de tickets",
              "Ejecución del contrato (art. 6.1.b)",
            ],
            [
              "Lectura de tickets más precisa con IA, enviando la foto a un proveedor de IA. Opcional, desactivada por defecto y solo disponible si el servicio la tiene habilitada.",
              "Foto del ticket (sin metadatos)",
              "Consentimiento (art. 6.1.a), que puedes retirar en cualquier momento en Ajustes",
            ],
            [
              "Recoger los pagos que haces con el móvil y proponerte el gasto. Opcional y desactivado por defecto. No se usan para publicidad ni se comparten.",
              "Importe, moneda, comercio y fecha de cada pago; nombre, zona horaria y último uso de cada móvil",
              "Consentimiento (art. 6.1.a), que retiras quitando el móvil en «Pagos con el móvil»",
            ],
            [
              "Personalizar tu perfil (nombre, foto y marcos) y calcular tus hitos.",
              "Datos del perfil y foto de perfil; recuentos de uso, sin importes",
              "Ejecución del contrato (art. 6.1.b)",
            ],
            [
              "Calcular tu racha, tu experiencia y tus metas diarias, si las usas.",
              "Movimientos, cuentas y presupuestos que ya guardas; días en los que entras; metas elegidas y cumplidas",
              "Ejecución del contrato (art. 6.1.b)",
            ],
            [
              "Mostrar tu perfil público a quien tenga el enlace. Opcional y desactivado por defecto.",
              "Nombre público, foto, marco, insignias, mes de alta y código de invitación; y las cuentas, inversiones y criptomonedas que elijas enseñar",
              "Consentimiento (art. 6.1.a), que retiras haciendo privado el perfil o apagando cada dato",
            ],
            [
              "Invitaciones: contar las personas que se unen con tu código y evitar abusos (solo cuentas nuevas, una vez por cuenta).",
              "Código de invitación y vínculo entre las dos cuentas",
              "Ejecución del contrato (art. 6.1.b) e interés legítimo en evitar abusos (art. 6.1.f)",
            ],
            [
              "Atender las denuncias y aplicar los bloqueos entre personas.",
              "Perfil o cuenta compartida que se denuncia y quién participa, motivo, detalles y, con sesión iniciada, tu correo; personas a las que bloqueas",
              "Interés legítimo en retirar contenido abusivo y proteger a las personas usuarias (art. 6.1.f)",
            ],
            [
              "Compartir una cuenta con las personas a las que tú envíes el enlace de invitación. Opcional.",
              "Nombre de la cuenta, saldo y movimientos de esa cuenta, y el nombre de quienes participan",
              "Ejecución del contrato (art. 6.1.b)",
            ],
            [
              "Enseñar un gasto dividido a quien tenga el enlace que tú crees y avisarte de quién dice que ya ha pagado. Opcional.",
              "Concepto, fecha, nombres, parte de la persona elegida y el nombre y la nota que pongas en el enlace; de quien lo abre, su aviso de pago y su dirección IP, para limitar abusos",
              "Ejecución del contrato contigo (art. 6.1.b); para quienes aparecen o abren el enlace sin tener cuenta, interés legítimo en que puedas arreglar cuentas con ellos y en evitar abusos (art. 6.1.f)",
            ],
            [
              "Enviarte avisos: cargos recurrentes, cuentas compartidas, gastos divididos, presupuestos, resumen del mes, recordatorios y novedades de la aplicación. Opcional: te lo proponemos al entrar y solo se activa si aceptas; entonces los recibes todos. Nunca se usan para promocionar a otras empresas.",
              "Dirección de envío e idioma de cada dispositivo; los nombres que aparecen en el aviso, sin importes",
              "Consentimiento (art. 6.1.a), que puedes retirar en cualquier momento, en cada dispositivo, en Ajustes",
            ],
            [
              "Consultar precios de mercado y tipos de cambio.",
              "Símbolos de los activos y divisas (ningún dato tuyo)",
              "Ejecución del contrato (art. 6.1.b)",
            ],
            [
              "Leer el saldo público de las wallets que añades.",
              "Dirección pública, o las direcciones que se derivan de la xpub",
              "Ejecución del contrato (art. 6.1.b)",
            ],
            [
              "Traer tus operaciones, posiciones y cobros de los brókers y exchanges que conectes, al pedirlo tú y una vez al día. Opcional.",
              "Clave de solo lectura, operaciones, posiciones, dividendos e intereses",
              "Ejecución del contrato (art. 6.1.b)",
            ],
            [
              "Proteger la cuenta y el servicio: sesiones seguras, límites de intentos, prevención del fraude y de abusos, diagnóstico de errores.",
              "Datos técnicos y de sesión",
              "Interés legítimo en la seguridad del servicio y de las cuentas (art. 6.1.f y considerando 49)",
            ],
            [
              "Atender el ejercicio de tus derechos, conservar la prueba de haberlo hecho y responder a requerimientos de autoridades.",
              "Datos de contacto y de la solicitud",
              "Obligación legal (art. 6.1.c)",
            ],
            ...paidPlansPurposes("es"),
          ]}
        />
        <P>
          Facilitar tu correo es necesario para usar la aplicación: sin él no podemos enviarte el código de acceso ni
          crear tu cuenta. Los datos financieros los decides tú; no es obligatorio introducir ninguno en concreto. Sobre
          el interés legítimo, hemos ponderado que las medidas de seguridad son las que razonablemente esperas de un
          servicio que guarda tus datos y que el impacto en tu privacidad es mínimo; puedes oponerte escribiendo a{" "}
          <LegalEmail />.
        </P>
        <P>
          No usamos los datos de tu cuenta para publicidad, no los vendemos y no tomamos decisiones basadas únicamente en tratamientos
          automatizados que produzcan efectos jurídicos sobre ti o te afecten de forma significativa (art. 22 RGPD). Las
          categorías que se proponen al leer un ticket son solo sugerencias que tú confirmas o cambias.
        </P>
      </>
    ),
  },
  {
    id: "destinatarios",
    title: "Destinatarios y encargados del tratamiento",
    content: (
      <>
        <P>
          <strong>Si compartes una cuenta</strong>, las personas que se unan con tu enlace ven su nombre, su saldo, todos
          sus movimientos (también los anteriores a la invitación, con sus notas) y el nombre de quienes participan, con su
          porcentaje y lo que se deben entre sí si repartís la cuenta. Según el permiso que elijas, solo pueden verla, apuntar
          movimientos y cambiar los suyos, o editar y borrar los de todos. No ven tus otras cuentas, tus tickets, tus
          inversiones ni tu correo. El enlace sirve una sola vez, caduca a los 7 días y puedes anularlo; a una persona que ya
          está dentro puedes cambiarle el permiso o quitarla cuando quieras.
        </P>
        <P>
          <strong>Si envías el enlace de un gasto dividido</strong>, cualquiera que lo tenga ve, sin registrarse, el concepto,
          la fecha, los nombres de quienes participan, el nombre y la nota que hayas puesto en él y, al elegir un nombre, la
          parte de esa persona y si está pagada. No ve el total, tu correo, tu categoría, tu cuenta, tu nota privada ni tus
          otros gastos. Si alguien se lo reenvía a otra persona, esa persona también puede abrirlo. Caduca a los 30 días y
          puedes anularlo o cambiarlo por otro.
        </P>
        <P>
          <strong>Si haces público tu perfil</strong>, lo que elijas enseñar lo ve quien tenga el enlace, como se explica en
          «Perfil público».
        </P>
        <P>
          <strong>Si conectas un asistente externo</strong>, como Claude o ChatGPT, le das acceso a parte de tus datos para que te
          responda sobre ellos. Está apagado hasta que tú lo conectas, y la base jurídica es tu consentimiento (art. 6.1.a RGPD),
          que das al marcar cada permiso:
        </P>
        <UL>
          {assistantAccess.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </UL>
        <P>
          No cedemos tus datos a terceros salvo obligación legal. Para prestar el servicio intervienen los siguientes
          proveedores, que tratan los datos por nuestra cuenta como encargados del tratamiento (art. 28 RGPD) según sus
          condiciones de servicio y de tratamiento de datos, o que actúan de forma independiente cuando así se indica:
        </P>
        <UL>
          {infrastructureProviders.map((p) => (
            <li key={p.name}>
              <strong>{p.name}</strong> ({p.entity}), {p.location}. {p.role} Encargado del tratamiento.
            </li>
          ))}
          <PaymentProvider lang="es" />
          <li>
            <strong>{aiProvider.name}</strong> ({aiProvider.entity}), solo si el servicio tiene habilitada la lectura
            de tickets con IA y tú la activas con tu consentimiento expreso; está desactivada por defecto. Recibe desde
            nuestro servidor la foto del ticket ya sin metadatos y devuelve los campos leídos; no recibe tu nombre ni tu
            correo. Actúa como encargado del tratamiento según sus condiciones comerciales y su acuerdo de tratamiento de
            datos.
          </li>
          <li>
            <strong>Servicios que entregan los avisos</strong>, solo si los activas. En la web, el de tu navegador:{" "}
            {pushServices.web}. El aviso les llega cifrado y no pueden leerlo; actúan de forma independiente, según las
            condiciones de tu navegador. En la app de Android, {pushServices.android}, que recibe el identificador que asigna a la
            app en tu dispositivo y el texto del aviso para entregarlo, como encargado del tratamiento según sus condiciones.
          </li>
          <li>
            <strong>Fuentes de datos de mercado</strong>: {marketDataSources.join("; ")}. Las consultas salen de nuestro
            servidor y solo contienen símbolos de activos, divisas o el código de una estadística:{" "}
            <strong>no reciben ningún dato tuyo</strong>, ni siquiera tu dirección IP (ven la del servidor).
          </li>
          <li>
            <strong>Servicios públicos de cadenas de bloques</strong>, para leer el saldo de tus wallets:{" "}
            {chainDataSources.join("; ")}. Desde nuestro servidor les enviamos únicamente la dirección pública (si
            añades una xpub, las direcciones que se derivan de ella; la xpub en sí no sale del servidor). No reciben tu
            nombre, tu correo ni tu dirección IP (ven la del servidor). Son servicios independientes que tratan esas
            consultas según sus propias condiciones; la base jurídica para enviarles la dirección es la ejecución del
            contrato (art. 6.1.b), porque sin esa consulta no podemos mostrarte el saldo que pides.
          </li>
          <li>
            <strong>Tu bróker o exchange</strong>, solo si lo conectas: {brokerServices.join("; ")}. Desde nuestro servidor le
            enviamos la clave que nos diste, y nada más, para leer tus datos. No le decimos quién eres en {site.name}, aunque por
            la clave sabe de qué cliente es la consulta. No le pedimos que compre, venda ni mueva nada. Trata esa consulta como
            responsable independiente, según las condiciones que tienes con él.
          </li>
        </UL>
        <P>
          Los enlaces de «Links de interés» te llevan a la web de otra empresa, que trata tus datos según su propia
          política de privacidad. Nosotros no le enviamos ninguno: los enlaces de invitación solo llevan nuestro código.
        </P>
        <P>
          Además, podremos comunicar datos a jueces, tribunales, al Ministerio Fiscal o a las autoridades competentes
          cuando una ley lo exija.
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
          Las guías públicas pueden mostrar anuncios de Google AdSense a quien las visita sin haber iniciado sesión. Con la
          sesión iniciada no se carga ningún código publicitario, así que <strong>nada de lo que guardas en {site.name}</strong>{" "}
          (tu correo, tus movimientos, tus inversiones o tus wallets) llega a Google ni a los anunciantes.
        </P>
        <UL>
          <li>
            <strong>Qué se trata:</strong> tu dirección IP, identificadores de cookies, datos del navegador y del dispositivo,
            la página que ves y cómo interactúas con el anuncio. Google y otros proveedores externos usan cookies para mostrar
            anuncios basados en tus visitas anteriores a este sitio o a otros.
          </li>
          <li>
            <strong>Base jurídica:</strong> tu consentimiento (art. 6.1.a RGPD), que te pide un mensaje antes de usar las
            cookies. Puedes rechazarlo y leer la guía igual, o retirarlo cuando quieras desde «Preferencias de cookies» en el
            pie de la guía.
          </li>
          <li>
            <strong>Quién lo recibe:</strong> Google Ireland Limited, que decide sobre esos datos como responsable
            independiente, y los proveedores que aceptes en el mensaje. Pueden tratarlos fuera del Espacio Económico Europeo
            con las garantías del apartado siguiente.
          </li>
        </UL>
        <P>
          Google explica cómo usa esta información en{" "}
          <ExternalLink href="https://policies.google.com/technologies/partner-sites">su página para sitios asociados</ExternalLink>,
          y puedes desactivar los anuncios personalizados en{" "}
          <ExternalLink href="https://myadcenter.google.com/">Mi centro de anuncios</ExternalLink>. La lista de cookies y sus
          plazos está en la <Link href={routes.legal.cookies}>Política de cookies</Link>.
        </P>
      </>
    ),
  },
  {
    id: "transferencias",
    title: "Transferencias internacionales",
    content: (
      <>
        <P>
          La base de datos y las funciones de servidor de la aplicación están en la Unión Europea (región de Fráncfort).
          Aun así, algunos proveedores son sociedades establecidas en Estados Unidos, por lo que no puede descartarse que
          se acceda a datos desde fuera del Espacio Económico Europeo:
        </P>
        <UL>
          {providersOutsideEea.map((p) => (
            <li key={p.name}>
              <strong>{p.name}</strong> ({p.entity}): {p.location}.
            </li>
          ))}
          <li>
            <strong>{aiProvider.name}</strong> ({aiProvider.entity}), solo si activas la lectura con IA.
          </li>
          <li>Los servicios que entregan los avisos citados en el apartado anterior, solo si los activas.</li>
          <li>La empresa del asistente externo que conectes, solo si lo conectas y según las condiciones que tengas con ella.</li>
          <li>
            Algunas fuentes de precios y servicios de cadenas de bloques citados en el apartado anterior, que pueden
            estar fuera del EEE. A ellos solo les llegan símbolos de activos o direcciones públicas de wallets, nunca tu
            nombre, tu correo ni tu IP.
          </li>
        </UL>
        <P>
          Para esos casos, los proveedores ofrecen como garantías la adhesión al Marco de Privacidad de Datos UE-EE. UU.
          (Data Privacy Framework), objeto de una decisión de adecuación de la Comisión Europea, o las cláusulas
          contractuales tipo aprobadas por la Comisión (art. 46.2.c RGPD), según el caso. En el de las fuentes públicas
          de precios y de cadenas de bloques, que no firman contratos con quienes las consultan, el envío de una
          dirección de wallet se ampara en que es necesario para prestarte el servicio que solicitas (art. 49.1.b RGPD).
          Puedes pedir más información sobre estas garantías escribiendo a <LegalEmail />.
        </P>
      </>
    ),
  },
  {
    id: "conservacion",
    title: "Plazos de conservación",
    content: (
      <>
        <UL>
          <li>
            <strong>Datos de la cuenta y todo lo que introduces</strong> (movimientos, fotos de tickets, inversiones,
            wallets, preferencias): mientras mantengas la cuenta. Cuando la borras desde {settingsPath}, se eliminan de
            forma inmediata y definitiva de la base de datos, fotos incluidas.
          </li>
          <li>
            <strong>Datos borrados por ti</strong> (un gasto, un ticket, una wallet, tu foto de perfil): se eliminan en
            el momento.
          </li>
          <li>
            <strong>Claves de brókers y exchanges</strong>: hasta que desconectas o cambias la clave. Entonces se eliminan en el
            momento, igual que al borrar la cuenta. Tú eliges si se conservan las operaciones que trajeron.
          </li>
          <li>
            <strong>Perfil, marcos e invitaciones</strong>: mientras mantengas la cuenta. Al borrarla se eliminan tu perfil
            y tu foto, se liberan tu dirección pública y tu código de invitación, y desaparece el vínculo de invitación en
            las dos cuentas: quien te invitó deja de contarte y las personas a las que invitaste dejan de constar como
            invitadas por ti. Los marcos que otras personas ya hayan conseguido gracias a ello se conservan, sin ningún
            dato tuyo.
          </li>
          <li>
            <strong>Racha, experiencia y metas diarias</strong>: mientras mantengas la cuenta. Del detalle de cada día solo se
            conservan los 14 últimos.
          </li>
          <li>
            <strong>Cuentas compartidas</strong>: la cuenta pertenece a quien la creó. Si la elimina, o borra su cuenta de
            usuario, desaparece para todas las personas. Si sales tú o borras tu cuenta de usuario, se elimina tu nombre
            de ella, pero los movimientos que apuntaste se quedan, porque forman parte de sus cuentas.
          </li>
          <li>
            <strong>Gastos divididos</strong>: con los nombres y los avisos de pago, hasta que quien los creó los borra o
            elimina su cuenta de usuario. Su enlace deja de funcionar en ese momento, al anularlo o al caducar. Si apareces en
            uno sin tener cuenta, puedes pedirle a esa persona que te quite o escribirnos a <LegalEmail />.
          </li>
          <li>
            <strong>Pagos con el móvil</strong>: cada pago, hasta que lo confirmas o lo descartas y{" "}
            {retention.phonePaymentDays} días más, para no repetirlo; se elimina la siguiente vez que llega otro o abres esa
            pantalla. Los datos de cada móvil, hasta que lo quitas o restableces tu contraseña.
          </li>
          <li>
            <strong>Avisos</strong>: los datos de cada dispositivo, hasta que los apagas en él, cierras sesión o su navegador deja
            de aceptarlos. No guardamos los avisos enviados, solo cuáles se te han enviado ya.
          </li>
          <li>
            <strong>Asistentes conectados</strong>: hasta que les retiras el acceso, pasan {retention.assistantDays} días sin
            usarse, cambias o restableces tu contraseña o borras la cuenta.
          </li>
          <li>
            <strong>Códigos de acceso</strong>: caducan a los {retention.accessCodeMinutes} minutos y solo sirven una vez.
          </li>
          <li>
            <strong>Sesiones</strong>: caducan a los {retention.sessionDays} días sin uso o cuando cierras sesión, y se
            eliminan al borrar la cuenta.
          </li>
          <li>
            <strong>Enlaces de restablecimiento de contraseña</strong>: caducan en {retention.resetLinkHours} hora.
          </li>
          <li>
            <strong>Cachés de precios y contadores de intentos</strong>: caducan solos. La caché de precios no contiene
            datos tuyos.
          </li>
          <li>
            <strong>Fotos enviadas a la lectura con IA</strong>: nuestro servidor no las guarda si no guardas el gasto;
            el proveedor de IA las conserva según sus condiciones, solo el tiempo necesario para prestar el servicio y
            prevenir abusos.
          </li>
          <li>
            <strong>Registros técnicos de la infraestructura</strong>: los conservan los proveedores (Vercel, Upstash y
            Brevo) durante los plazos que fijan sus propias políticas.
          </li>
          <li>
            <strong>Comunicaciones contigo</strong> (por ejemplo, solicitudes de derechos): mientras se atienden y,
            después, bloqueadas durante los plazos de prescripción de las acciones que pudieran derivarse, conforme al
            artículo 32 de la LOPDGDD.
          </li>
        </UL>
      </>
    ),
  },
  {
    id: "derechos",
    title: "Tus derechos y cómo ejercerlos",
    content: (
      <>
        <P>En cualquier momento puedes ejercer los siguientes derechos:</P>
        <UL>
          <li>
            <strong>Acceso</strong>: saber qué datos tuyos tratamos y obtener una copia.
          </li>
          <li>
            <strong>Rectificación</strong>: corregir datos inexactos o incompletos.
          </li>
          <li>
            <strong>Supresión</strong>: pedir que borremos tus datos.
          </li>
          <li>
            <strong>Oposición</strong>: oponerte a los tratamientos basados en interés legítimo.
          </li>
          <li>
            <strong>Limitación</strong>: pedir que suspendamos el tratamiento en los casos del artículo 18 del RGPD.
          </li>
          <li>
            <strong>Portabilidad</strong>: recibir tus datos en un formato estructurado, de uso común y lectura mecánica.
          </li>
          <li>
            <strong>No ser objeto de decisiones automatizadas</strong> con efectos jurídicos o significativos (no las
            tomamos).
          </li>
          <li>
            <strong>Retirar tu consentimiento</strong> a la lectura con IA, a los pagos con el móvil o a los avisos cuando quieras, sin que ello afecte a la
            licitud del tratamiento anterior.
          </li>
        </UL>
        <H3>Directamente en la aplicación</H3>
        <P>
          La mayoría de los derechos se ejercen al instante, sin esperar a nadie: en <strong>{settingsPath}</strong>{" "}
          puedes descargar toda tu información en Excel, CSV o JSON (acceso y portabilidad) y borrar tu cuenta (supresión). Para
          borrarla te pediremos tu contraseña o, si no tienes, que hayas entrado hace menos de 24 horas (puedes volver a
          entrar con un código). Cualquier dato puedes corregirlo o borrarlo desde la propia pantalla donde aparece
          (rectificación) y la lectura con IA se activa o desactiva en Ajustes (consentimiento).
        </P>
        <H3>Por correo electrónico</H3>
        <P>
          También puedes escribir a <LegalEmail /> indicando el derecho que quieres ejercer. Para proteger tu cuenta, te
          pediremos que escribas desde el correo con el que te registraste o que acredites tu identidad por otro medio
          proporcionado. Responderemos en el plazo de un mes, prorrogable dos meses más si la solicitud es compleja,
          en cuyo caso te avisaremos. El ejercicio de los derechos es gratuito.
        </P>
        <H3>Reclamación ante la autoridad de control</H3>
        <P>
          Si consideras que no hemos tratado tus datos correctamente, puedes presentar una reclamación ante la Agencia
          Española de Protección de Datos (AEPD), C/ Jorge Juan 6, 28001 Madrid,{" "}
          <a href="https://www.aepd.es" rel="noopener noreferrer" target="_blank">
            www.aepd.es
          </a>
          . Te agradeceremos que antes nos escribas para intentar resolverlo.
        </P>
        <P>
          También te asisten los derechos digitales del título X de la LOPDGDD que sean aplicables a este servicio, como
          el derecho a la seguridad digital y el acceso de los herederos a los datos de personas fallecidas en los
          términos del artículo 3 de esa ley.
        </P>
      </>
    ),
  },
  {
    id: "menores",
    title: "Menores de edad",
    content: (
      <>
        <P>
          {site.name} está dirigido a personas mayores de 14 años, edad a partir de la cual el artículo 7 de la LOPDGDD
          permite consentir el tratamiento de los propios datos. Si tienes menos de 14 años, no puedes crear una cuenta.
          Si sabemos que se ha creado una cuenta de un menor de 14 años sin el consentimiento de sus progenitores o
          tutores, la eliminaremos. Si eres madre, padre o tutor y crees que es el caso, escríbenos a <LegalEmail />.
        </P>
      </>
    ),
  },
  {
    id: "seguridad",
    title: "Medidas de seguridad",
    content: (
      <>
        <P>
          Aplicamos medidas técnicas y organizativas adecuadas al riesgo (art. 32 RGPD), entre ellas:
        </P>
        <UL>
          <li>Conexión cifrada (HTTPS con HSTS) en todas las páginas.</li>
          <li>
            Acceso con códigos de un solo uso que caducan a los {retention.accessCodeMinutes} minutos, guardados como
            hash y con un número limitado de intentos.
          </li>
          <li>Contraseñas, si las creas, almacenadas solo como hash con una función de derivación de claves resistente.</li>
          <li>
            Cookie de sesión firmada, inaccesible para JavaScript (HttpOnly), con SameSite=Lax y marcada como segura.
          </li>
          <li>
            Política de seguridad de contenidos estricta: en la aplicación no se carga ningún script de terceros ni
            herramientas de analítica.
          </li>
          <li>
            Aislamiento de datos: cada consulta se limita a la cuenta con sesión iniciada, salvo lo que cada persona elige
            enseñar en su perfil público, que se filtra en nuestro servidor antes de enviarse; las fotos de tickets solo se
            sirven a su propietario tras comprobar la sesión, y la foto de perfil solo se muestra a otras personas si
            haces público tu perfil.
          </li>
          <li>
            Límites de intentos al pedir y comprobar códigos, al entrar con contraseña y al restablecerla, y límites de
            uso al subir fotos y al aplicar invitaciones.
          </li>
          <li>
            Eliminación de metadatos EXIF y GPS de las fotos al subirlas; la foto de perfil se vuelve a codificar en el
            servidor y nunca se sirve el archivo original.
          </li>
          <li>Wallets en solo lectura: no existe forma de introducir claves privadas.</li>
          <li>
            Claves de brókers y exchanges cifradas en la base de datos (AES-256-GCM) con una clave maestra que se guarda aparte.
            No vuelven a mostrarse, no salen en la exportación de tus datos y solo se envían al servidor de quien las emitió. Si
            podemos comprobar que una clave permite operar, la rechazamos.
          </li>
        </UL>
        <P>
          Ningún sistema es infalible. Si detectamos una violación de seguridad que afecte a tus datos, la notificaremos
          a la AEPD en un máximo de 72 horas y, si supone un alto riesgo para ti, también te lo comunicaremos sin
          dilación (arts. 33 y 34 RGPD). Si descubres una vulnerabilidad, escríbenos a <LegalEmail />.
        </P>
      </>
    ),
  },
  {
    id: "cambios",
    title: "Cambios en esta política",
    content: (
      <>
        <P>
          Podemos actualizar esta política para reflejar cambios en el servicio o en la normativa. La fecha de la última
          actualización figura al principio. Si el cambio es relevante (por ejemplo, un nuevo proveedor que trate tus
          datos o una nueva finalidad), te avisaremos dentro de la aplicación o por correo antes de que se aplique y, si
          requiere tu consentimiento, te lo pediremos.
        </P>
        <P>
          Consulta también la <Link href={routes.legal.cookies}>Política de cookies</Link> y los{" "}
          <Link href={routes.legal.terms}>Términos y condiciones</Link>.
        </P>
      </>
    ),
  },
];

const intro = (
  <p>
    En {site.name} tus datos financieros son solo tuyos. Aquí explicamos, sin letra pequeña, qué tratamos, por qué,
    dónde se guarda, con quién se comparte y cómo puedes descargarlo o borrarlo todo cuando quieras.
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
    alternates: { canonical: routes.legal.privacy },
    ...socialMeta({
      title: `${doc.title} · ${site.name}`,
      description: doc.description,
      path: routes.legal.privacy,
      type: "article",
      lang,
    }),
  };
}

export default async function PrivacidadPage() {
  const { t, lang } = await getI18n();
  const doc = t(es, en);
  return <LegalDocument lang={lang} title={doc.title} path={routes.legal.privacy} intro={doc.intro} sections={doc.sections} />;
}
