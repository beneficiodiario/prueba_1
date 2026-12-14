"use client";

import type { ComponentPropsWithRef } from "react";
import { Select } from "@/components/ui";
import type { AccountOption } from "../calc";

export interface AccountSelectProps extends Omit<ComponentPropsWithRef<"select">, "value" | "onChange" | "children"> {
  accounts: readonly AccountOption[];
  value: string | null;
  onChange: (account: AccountOption | null) => void;
  /** Texto de la opción vacía. */
  emptyLabel?: string;
}

/** Selector de cuenta. Una cuenta que ya no existe se muestra como "sin cuenta". */
export function AccountSelect({ accounts, value, onChange, emptyLabel = "Sin cuenta", ...props }: AccountSelectProps) {
  const showCurrency = new Set(accounts.map((a) => a.currency)).size > 1;
  const find = (id: string | null) => accounts.find((a) => a.id === id) ?? null;
  return (
    <Select value={find(value)?.id ?? ""} onChange={(e) => onChange(find(e.target.value))} {...props}>
      <option value="">{emptyLabel}</option>
      {accounts.map((a) => (
        <option key={a.id} value={a.id}>
          {showCurrency ? `${a.name} · ${a.currency}` : a.name}
        </option>
      ))}
    </Select>
  );
}
