import "server-only";
import { LOCALES, type Lang, translator } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { site } from "@/lib/site";
import { INVESTOR_YEAR_CENTS, TAX_REPORT_CENTS } from "./prices";
import { PLAN_LIMITS } from "./rules";

/**
 * Lo que se cuenta de cada plan. Solo servidor: mientras Investor no se venda, sus ventajas y su
 * precio no deben llegar al navegador ni difuminados. De Autónomo no hay nada aún que contar.
 */

export interface PlanText {
  price: string;
  tagline: string;
  features: string[];
}

const euros = (cents: number, lang: Lang) => formatMoney(cents, "EUR", { locale: LOCALES[lang], trimZeros: true });

export function freePlanText(lang: Lang, onSale: boolean): PlanText {
  const t = translator(lang);
  const limits = PLAN_LIMITS.free;
  return {
    price: euros(0, lang),
    tagline: onSale
      ? t("Para llevar tus cuentas al día.", "To keep your accounts up to date.")
      : t(`Todo ilimitado mientras seguimos construyendo ${site.name}`, `Everything unlimited while we keep building ${site.name}`),
    features: onSale
      ? [
          t(`Hasta ${limits.accounts} cuentas`, `Up to ${limits.accounts} accounts`),
          t(`Hasta ${limits.holdings} wallets e inversiones`, `Up to ${limits.holdings} wallets and investments`),
          t(`${limits.receiptPhotosPerMonth} tickets con foto al mes`, `${limits.receiptPhotosPerMonth} receipts with photo a month`),
          t("Presupuestos, recurrentes y gastos a medias", "Budgets, recurring payments and split bills"),
        ]
      : [
          t("Cuentas ilimitadas, también compartidas", "Unlimited accounts, shared ones included"),
          t("Wallets e inversiones ilimitadas", "Unlimited wallets and investments"),
          t("Escanea todos los tickets que quieras", "Scan as many receipts as you like"),
          t("Importa y exporta tus movimientos", "Import and export your transactions"),
          t("Presupuestos, recurrentes y gastos a medias", "Budgets, recurring payments and split bills"),
        ],
  };
}

export function investorPlanText(lang: Lang): PlanText {
  const t = translator(lang);
  const limits = PLAN_LIMITS.investor;
  const report = euros(TAX_REPORT_CENTS, lang);
  return {
    price: euros(INVESTOR_YEAR_CENTS, lang),
    tagline: t("Para entender cómo van tus inversiones.", "To understand how your investments are doing."),
    features: [
      t(`${limits.accounts} cuentas, ${limits.sharedAccounts} de ellas compartidas`, `${limits.accounts} accounts, ${limits.sharedAccounts} of them shared`),
      t(`${limits.holdings} wallets e inversiones, y ${limits.etfHoldings} ETF más`, `${limits.holdings} wallets and investments, plus ${limits.etfHoldings} more ETFs`),
      t(`${limits.receiptPhotosPerMonth} tickets con foto al mes`, `${limits.receiptPhotosPerMonth} receipts with photo a month`),
      t("Tu cartera frente a un índice", "Your portfolio against an index"),
      t("Dividendos cobrados y previstos", "Dividends received and expected"),
      t("Alertas de precio y de reparto", "Price and allocation alerts"),
      t("Aviso del modelo 721", "Form 721 reminder"),
      t("Importa el extracto de tu banco y exporta a Excel o CSV", "Import your bank statement and export to Excel or CSV"),
      t(`Informe de la renta aparte, ${report} por ejercicio`, `Tax report sold separately, ${report} per tax year`),
    ],
  };
}
