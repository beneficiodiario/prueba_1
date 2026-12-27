"use client";

import { useLinkStatus } from "next/link";
import { ChevronRight } from "lucide-react";
import { Spinner } from "@/components/ui";

/** Flecha de una fila que navega. Se convierte en un indicador de carga mientras llega la página. */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return pending ? <Spinner size="sm" className="text-fg-subtle" /> : <ChevronRight aria-hidden className="size-[18px] text-fg-subtle" />;
}
