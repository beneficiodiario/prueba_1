"use client";

import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_FRAME, type FrameId } from "../catalog";
import { AvatarFrame } from "./avatar-frame";

interface OwnPhoto {
  frameId: FrameId;
  src: string | null;
}

const OwnPhotoContext = createContext<OwnPhoto>({ frameId: DEFAULT_FRAME, src: null });

/** La pone `AppShell`: así la foto y el marco propios son los mismos en toda la zona privada. */
export function OwnPhotoProvider({ frameId, src, children }: OwnPhoto & { children: ReactNode }) {
  return <OwnPhotoContext value={{ frameId, src }}>{children}</OwnPhotoContext>;
}

/** Foto y marco de quien ha entrado, para enseñarla con otro marco. */
export const useOwnPhoto = (): OwnPhoto => useContext(OwnPhotoContext);

/** La foto de quien ha entrado, con su marco. `name` solo sirve para las iniciales si no tiene foto. */
export function OwnAvatar({ name, size, className }: { name: string; size: number; className?: string }) {
  const { frameId, src } = useOwnPhoto();
  return <AvatarFrame frameId={frameId} size={size} name={name} src={src} decorative className={className} />;
}
