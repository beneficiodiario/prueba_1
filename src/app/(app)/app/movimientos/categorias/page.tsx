import type { Metadata } from "next";
import { CategoriesView } from "@/features/transactions/components/categories-view";
import { getCategoryUsage, getUserCategories, loadMovementsData } from "@/features/transactions/queries";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Categorías", "Categories") };
}

export default async function CategoriesPage() {
  const user = await requireUser();
  const data = await loadMovementsData(user.id);
  const [categories, usage] = await Promise.all([getUserCategories(user.id, data), getCategoryUsage(user.id, data)]);
  const custom = categories.filter((c) => c.custom);
  return (
    <CategoriesView
      custom={custom}
      usage={Object.fromEntries(custom.map((c) => [c.id, usage[c.id] ?? 0]))}
    />
  );
}
