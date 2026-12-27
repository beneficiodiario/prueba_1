"use client";

import { useEffect } from "react";
import { syncPhone } from "../phone-client";

/** En la app de Android: que un móvil en el que ha entrado otra persona no siga mandando pagos a la cuenta anterior. */
export function PhoneSync({ account }: { account: string }) {
  useEffect(() => {
    void syncPhone(account).catch(() => undefined);
  }, [account]);
  return null;
}
