import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Showcase } from "./showcase";

export const metadata: Metadata = {
  title: "Kit de interfaz",
  robots: { index: false, follow: false },
};

/** Muestrario de componentes: herramienta interna, solo visible en desarrollo. */
export default function UiKitPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Showcase />;
}
