import type { Metadata } from "next";
import { CalculatorArticle, calculatorMetadata } from "@/components/marketing/calculator-article";
import { calculatorAt } from "@/components/marketing/calculators";
import { MortgageCalculator } from "@/features/calculators/components/mortgage-calculator";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";

const PATH = routes.calculators.mortgage;

export async function generateMetadata(): Promise<Metadata> {
  const { lang } = await getI18n();
  return calculatorMetadata(calculatorAt(PATH, lang), PATH, lang);
}

export default async function MortgagePage() {
  const { lang } = await getI18n();
  return (
    <CalculatorArticle page={calculatorAt(PATH, lang)} lang={lang}>
      <MortgageCalculator />
    </CalculatorArticle>
  );
}
