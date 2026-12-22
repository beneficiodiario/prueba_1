import type { Metadata } from "next";
import { SampleView } from "@/features/onboarding/components/sample-view";
import { todayISO } from "@/lib/dates";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Vista de ejemplo", "Sample view") };
}

/** La aplicación con datos inventados: no lee ni escribe nada de la cuenta. */
export default async function SamplePage() {
  await requireUser();
  const { lang } = await getI18n();
  return <SampleView today={todayISO()} lang={lang} />;
}
