import { CategoryIcon } from "@/components/category-icon";
import { IconTile, type IconTileProps } from "@/components/ui";
import type { Category } from "@/lib/categories";

/** Icono de una categoría en su tile orgánico, con el color de la categoría. */
export function CategoryTile({
  category,
  size = "md",
  className,
}: {
  category: Pick<Category, "icon" | "color">;
  size?: IconTileProps["size"];
  className?: string;
}) {
  return <IconTile icon={<CategoryIcon name={category.icon} />} color={category.color} size={size} className={className} />;
}
