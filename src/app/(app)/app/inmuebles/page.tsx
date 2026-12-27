import type { Metadata } from "next";
import { PropertiesView } from "@/features/property/components/properties-view";
import { getPropertiesOverview } from "@/features/property/service";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Inmuebles", "Property") };
}

export default async function PropertiesPage({ searchParams }: PageProps<"/app/inmuebles">) {
  const user = await requireUser();
  const [{ baseCurrency }, { nuevo }] = await Promise.all([getUserSettings(user.id), searchParams]);
  const overview = await getPropertiesOverview(user.id, baseCurrency);
  return <PropertiesView {...overview} baseCurrency={baseCurrency} openNew={nuevo !== undefined} />;
}
