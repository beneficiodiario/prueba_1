import { isValidElement, type CSSProperties, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

const SIZES = {
  sm: { box: "size-9", icon: 18 },
  md: { box: "size-11", icon: 22 },
  lg: { box: "size-14", icon: 26 },
} as const;

export interface IconTileProps {
  /** Componente de lucide (`Wallet`) o nodo ya creado (`<Wallet />`, válido desde Server Components). */
  icon: LucideIcon | ReactNode;
  /** Cualquier color CSS. El fondo es ese color al ~14 % y el icono, el color pleno. */
  color?: string;
  size?: keyof typeof SIZES;
  shape?: "squircle" | "circle";
  className?: string;
}

function isIconComponent(icon: LucideIcon | ReactNode): icon is LucideIcon {
  if (isValidElement(icon)) return false;
  return typeof icon === "function" || (typeof icon === "object" && icon !== null && "$$typeof" in icon);
}

/** Contenedor orgánico para iconos de categoría, cuentas o acciones. */
export function IconTile({ icon, color = "var(--brand-500)", size = "md", shape = "squircle", className }: IconTileProps) {
  const s = SIZES[size];
  const Icon = isIconComponent(icon) ? icon : null;
  return (
    <span
      aria-hidden
      style={{ "--tile": color, "--tile-icon": `${s.icon}px` } as CSSProperties}
      className={cn(
        "inline-flex shrink-0 items-center justify-center text-(color:--tile)",
        "bg-[color-mix(in_srgb,var(--tile)_14%,transparent)] dark:bg-[color-mix(in_srgb,var(--tile)_20%,transparent)]",
        "[&_svg]:size-(--tile-icon) [&_svg]:shrink-0",
        shape === "squircle" ? "squircle" : "rounded-full",
        s.box,
        className,
      )}
    >
      {Icon ? <Icon strokeWidth={2.1} /> : (icon as ReactNode)}
    </span>
  );
}
