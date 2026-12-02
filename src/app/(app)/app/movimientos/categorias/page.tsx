import type { Metadata } from "next";
import { CategoriesView } from "@/features/transactions/components/categories-view";
import { getCategoryUsage, getUserCategories, loadMovementsData } from "@/features/transactions/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Categorías" };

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
