"use client";

import NextLink from "next/link";
import type { ComponentProps, MouseEvent } from "react";
import { useHost } from "./host";

type LinkProps = ComponentProps<typeof NextLink>;

/** `next/link`, salvo que alguien aloje la pantalla (ver `host.tsx`): entonces no pide nada al servidor, tampoco por adelantado. */
export default function Link(props: LinkProps) {
  const host = useHost();
  const { href, replace, scroll, prefetch, onClick, ...rest } = props;
  if (!host || typeof href !== "string") return <NextLink {...props} />;
  if (!host.owns(href)) return <NextLink {...rest} href={href} replace={replace} scroll={scroll} prefetch={prefetch ?? false} onClick={onClick} />;

  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    // Con Ctrl, Mayús o el botón central se abre en otra pestaña, como cualquier enlace.
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    host.navigate(href, { replace: replace ?? false, scroll: scroll ?? true });
  };
  return <a {...rest} href={host.href(href)} onClick={follow} />;
}
