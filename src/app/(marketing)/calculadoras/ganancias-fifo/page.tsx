import type { Metadata } from "next";
import { CalculatorArticle, calculatorMetadata } from "@/components/marketing/calculator-article";
import { calculatorAt } from "@/components/marketing/calculators";
import { FifoCalculator } from "@/features/calculators/components/fifo-calculator";
import { todayISO } from "@/lib/dates";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";

const PATH = routes.calculators.fifo;

export async function generateMetadata(): Promise<Metadata> {
  const { lang } = await getI18n();
  return calculatorMetadata(calculatorAt(PATH, lang), PATH, lang);
}

export default async function FifoPage() {
  const { lang } = await getI18n();
  return (
    <CalculatorArticle page={calculatorAt(PATH, lang)} lang={lang}>
      <FifoCalculator today={todayISO()} />
    </CalculatorArticle>
  );
}
