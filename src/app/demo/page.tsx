import type { Metadata } from "next";
import { DemoApp } from "@/features/demo/demo-app";
import { demoTitle } from "@/features/demo/title";
import { todayISO } from "@/lib/dates";
import { routes } from "@/lib/site";
import { socialMeta } from "@/lib/social-meta";
import { getI18n } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t, lang } = await getI18n();
  const title = demoTitle(t);
  const description = t(
    "Recorre la aplicación con datos inventados: movimientos, cuentas, objetivos, inversiones, inmuebles y gastos divididos. Sin crear cuenta y sin guardar nada.",
    "Explore the app with made-up data: transactions, accounts, goals, investments, property and split bills. No account needed and nothing is saved.",
  );
  return { title: { absolute: title }, description, alternates: { canonical: routes.demo }, ...socialMeta({ title, description, path: routes.demo, lang }) };
}

/** Sin sesión ni base de datos: el proxy quita la sesión de la petición y todo vive en la página. */
export default async function DemoPage() {
  const { lang } = await getI18n();
  return <DemoApp today={todayISO()} lang={lang} />;
}
