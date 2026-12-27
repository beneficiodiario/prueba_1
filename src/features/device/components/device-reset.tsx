"use client";

import { useEffect } from "react";
import { releaseDevice } from "../device-client";

/** En las pantallas de acceso no hay sesión, aunque se cerrara desde otro sitio o caducara: el widget se vacía. */
export function DeviceReset() {
  useEffect(() => void releaseDevice(), []);
  return null;
}
