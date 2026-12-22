import Link from "next/link";
import { plansOnSale } from "@/features/plans/access";
import { INVESTOR_YEAR_CENTS, TAX_REPORT_CENTS } from "@/features/plans/prices";
import { PLAN_MONTHS, RENEWAL_NOTICE_DAYS } from "@/features/plans/rules";
import { LOCALES, type Lang } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";
import { LegalEmail, P, UL, type LegalSection } from "./legal-document";

/**
 * Lo que los textos legales dicen de los planes de pago. Solo aparece cuando están a la venta
 * (`plansOnSale`): antes no hay nada que contratar ni ningún dato de pago que tratar.
 */

/** Días para arrepentirse de una compra. */
const WITHDRAWAL_DAYS = 14;

const euros = (cents: number, lang: Lang) => formatMoney(cents, "EUR", { locale: LOCALES[lang] });

/** Sección «Planes de pago» de los términos (ninguna si no se venden). */
export function paidPlansTerms(lang: Lang): LegalSection[] {
  if (!plansOnSale()) return [];
  const investor = euros(INVESTOR_YEAR_CENTS, lang);
  const report = euros(TAX_REPORT_CENTS, lang);
  return [
    lang === "en"
      ? {
          id: "planes",
          title: "Paid plans",
          content: (
            <>
              <P>
                Paying is optional. What each plan includes is shown in <Link href={routes.plan}>Plans</Link>, inside the application.
              </P>
              <UL>
                <li>
                  <strong>Price:</strong> Investor costs {investor} for {PLAN_MONTHS} months. The tax report is sold separately to people with
                  Investor, at {report} per tax year. Taxes are included and you always see the total before paying.
                </li>
                <li>
                  <strong>One-off payment:</strong> it is not a subscription. It does not renew itself and we will not charge you again. We email
                  you {RENEWAL_NOTICE_DAYS} days before it ends, and if you pay again you do not lose the days you have left.
                </li>
                <li>
                  <strong>When it starts:</strong> as soon as Stripe, which handles the payment, confirms it. You receive an email with the
                  details of your purchase.
                </li>
                <li>
                  <strong>When it ends:</strong> you move to the free plan. We do not delete anything: if you have more accounts, wallets or
                  investments than the free plan allows, you keep them, but you cannot add more. Tax reports you have bought can still be downloaded in
                  Plans.
                </li>
                <li>
                  <strong>If you change your mind:</strong> you have {WITHDRAWAL_DAYS} calendar days from the purchase to withdraw without giving a
                  reason. Write to <LegalEmail /> and we will refund the full amount using the same payment method; what you bought then stops
                  being available.
                </li>
                <li>
                  <strong>Tax report:</strong> it is worked out from the transactions you have recorded and is meant to help you. It is not tax
                  advice, and you are responsible for checking it before filing.
                </li>
              </UL>
            </>
          ),
        }
      : {
          id: "planes",
          title: "Planes de pago",
          content: (
            <>
              <P>
                Pagar es opcional. Lo que incluye cada plan está en <Link href={routes.plan}>Planes</Link>, dentro de la aplicación.
              </P>
              <UL>
                <li>
                  <strong>Precio:</strong> Investor cuesta {investor} por {PLAN_MONTHS} meses. El informe de la renta se vende aparte a quien tiene
                  Investor, a {report} por ejercicio. Los impuestos están incluidos y siempre ves el total antes de pagar.
                </li>
                <li>
                  <strong>Pago único:</strong> no es una suscripción. No se renueva solo ni volveremos a cobrarte. Te avisamos por correo{" "}
                  {RENEWAL_NOTICE_DAYS} días antes de que acabe y, si vuelves a pagar, no pierdes los días que te queden.
                </li>
                <li>
                  <strong>Cuándo empieza:</strong> en cuanto lo confirma Stripe, que gestiona el cobro. Recibes un correo con los datos de tu compra.
                </li>
                <li>
                  <strong>Cuándo acaba:</strong> pasas al plan gratis. No borramos nada: si tienes más cuentas, wallets o inversiones de las que
                  admite el plan gratis, las conservas, pero no puedes añadir más. Los informes de la renta que hayas comprado se pueden seguir
                  descargando en Planes.
                </li>
                <li>
                  <strong>Si te arrepientes:</strong> tienes {WITHDRAWAL_DAYS} días naturales desde la compra para desistir sin dar motivos. Escríbenos
                  a <LegalEmail /> y te devolvemos todo el importe por el mismo medio de pago; lo que compraste deja entonces de estar disponible.
                </li>
                <li>
                  <strong>Informe de la renta:</strong> se calcula con las operaciones que has apuntado y es una ayuda. No es asesoramiento fiscal y te
                  corresponde revisarlo antes de declarar.
                </li>
              </UL>
            </>
          ),
        },
  ];
}

/** Filas de «Finalidades» de la privacidad. */
export function paidPlansPurposes(lang: Lang): string[][] {
  if (!plansOnSale()) return [];
  return [
    lang === "en"
      ? [
          "Charge for paid plans, give you what you buy, let you know before it ends and handle refunds.",
          "Email, what you bought, amount, date and payment identifier",
          "Performance of the contract (art. 6(1)(b)) and, for keeping proof of payment, legal obligation (art. 6(1)(c))",
        ]
      : [
          "Cobrar los planes de pago, darte lo que compras, avisarte antes de que acabe y tramitar devoluciones.",
          "Correo, qué has comprado, importe, fecha e identificador del cobro",
          "Ejecución del contrato (art. 6.1.b) y, para conservar los justificantes, obligación legal (art. 6.1.c)",
        ],
    lang === "en"
      ? [
          "Send you Investor notifications: price alerts, allocation drift, the Modelo 721 deadline and the end of your plan. Only if you’ve turned notifications on.",
          "Delivery address and language of each device; the names of your investments, never amounts",
          "Your consent (art. 6(1)(a)), which you can withdraw at any time in Settings",
        ]
      : [
          "Enviarte los avisos de Investor: alertas de precio, reparto desviado, plazo del modelo 721 y fin del plan. Solo si tienes los avisos activados.",
          "Dirección de envío e idioma de cada dispositivo; los nombres de tus inversiones, nunca importes",
          "Tu consentimiento (art. 6.1.a), que puedes retirar cuando quieras en Ajustes",
        ],
  ];
}

/** Stripe, en la lista de destinatarios de la privacidad. */
export function PaymentProvider({ lang }: { lang: Lang }) {
  if (!plansOnSale()) return null;
  return lang === "en" ? (
    <li>
      <strong>Stripe</strong> (Stripe Payments Europe, Limited, Ireland, and other companies in its group), only if you buy something. You enter your
      card on its page: we never see or store it. It receives your email, what you are buying and the amount, and tells us whether you have paid. It
      keeps proof of payment for as long as the law requires, under its own privacy policy. Brevo sends the emails about your purchase.
    </li>
  ) : (
    <li>
      <strong>Stripe</strong> (Stripe Payments Europe, Limited, Irlanda, y otras empresas de su grupo), solo si compras algo. Los datos de la tarjeta los
      escribes en su página: nosotros no los vemos ni los guardamos. Recibe tu correo, lo que compras y el importe, y nos dice si has pagado. Conserva
      los justificantes de pago el tiempo que exige la ley, según su propia política de privacidad. Los correos sobre tu compra los envía Brevo.
    </li>
  );
}
