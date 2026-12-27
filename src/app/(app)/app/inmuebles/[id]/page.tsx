import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PropertyScreen } from "@/features/property/components/property-screen";
import { getPropertyDetail } from "@/features/property/service";
import { todayISO } from "@/lib/dates";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Inmueble", "Property") };
}

export default async function PropertyPage({ params }: PageProps<"/app/inmuebles/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const [{ baseCurrency }, detail] = await Promise.all([getUserSettings(user.id), getPropertyDetail(user.id, id)]);
  if (!detail) notFound();
  return <PropertyScreen view={detail.view} linkable={detail.linkable} baseCurrency={baseCurrency} today={todayISO()} />;
}
