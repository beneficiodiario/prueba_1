import type { Metadata } from "next";
import { AppShell } from "@/components/shell/app-shell";
import { requireUser } from "@/server/session";

export const metadata: Metadata = {
  // La zona privada no se indexa.
  robots: { index: false, follow: false },
};

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const user = await requireUser();
  return <AppShell user={{ name: user.name, email: user.email, image: user.image }}>{children}</AppShell>;
}
