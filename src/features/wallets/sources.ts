import { translator, type Lang, type Translate } from "@/lib/i18n";
import type { WalletSource } from "./types";

export interface SourceHelp {
  value: WalletSource;
  label: string;
  /** Red propuesta antes de pegar nada. */
  defaultChain: string;
  /** Pasos breves para encontrar el dato público en esa app. */
  steps: { title: string; items: string[] }[];
}

const build = (t: Translate): SourceHelp[] => [
  {
    value: "ledger",
    label: "Ledger",
    defaultChain: "bitcoin",
    steps: [
      {
        title: t("Bitcoin: toda la cuenta con su xpub (recomendado)", "Bitcoin: the whole account with its xpub (recommended)"),
        items: [
          t("Abre Ledger Live y entra en Cuentas.", "Open Ledger Live and go to Accounts."),
          t("Elige la cuenta de Bitcoin.", "Choose the Bitcoin account."),
          t("Pulsa el icono de llave «Editar cuenta».", "Select the “Edit account” spanner icon."),
          t("Abre «Registros avanzados» y copia el valor de «xpub».", "Open “Advanced logs” and copy the “xpub” value."),
        ],
      },
      {
        title: t("Una sola dirección (cualquier red)", "A single address (any network)"),
        items: [t("En Ledger Live pulsa «Recibir».", "In Ledger Live, select “Receive”."), t("Elige la cuenta y copia la dirección que aparece.", "Choose the account and copy the address shown.")],
      },
    ],
  },
  {
    value: "trezor",
    label: "Trezor",
    defaultChain: "bitcoin",
    steps: [
      {
        title: t("Bitcoin: toda la cuenta con su clave pública", "Bitcoin: the whole account with its public key"),
        items: [t("Abre Trezor Suite y elige la cuenta.", "Open Trezor Suite and choose the account."), t("Entra en «Detalles».", "Go to “Details”."), t("Pulsa «Mostrar clave pública» y copia la xpub/zpub.", "Select “Show public key” and copy the xpub/zpub.")],
      },
      {
        title: t("Una sola dirección", "A single address"),
        items: [t("En la cuenta pulsa «Recibir».", "In the account, select “Receive”."), t("Copia la dirección pública.", "Copy the public address.")],
      },
    ],
  },
  {
    value: "metamask",
    label: "MetaMask",
    defaultChain: "ethereum",
    steps: [
      {
        title: t("Tu dirección 0x…", "Your 0x… address"),
        items: [
          t("Abre MetaMask.", "Open MetaMask."),
          t("Pulsa el nombre de la cuenta, arriba, para copiar la dirección.", "Tap the account name at the top to copy the address."),
          t("Es la misma en Ethereum, Base, Arbitrum, Polygon… Podemos buscar saldo en todas.", "It’s the same on Ethereum, Base, Arbitrum, Polygon… We can check them all for a balance."),
        ],
      },
    ],
  },
  {
    value: "phantom",
    label: "Phantom",
    defaultChain: "solana",
    steps: [
      {
        title: t("Tu dirección de Solana", "Your Solana address"),
        items: [t("Abre Phantom.", "Open Phantom."), t("Pulsa el nombre de tu cuenta, arriba.", "Tap your account name at the top."), t("Elige Solana para copiar la dirección.", "Choose Solana to copy the address.")],
      },
    ],
  },
  {
    value: "other",
    label: t("Otra", "Other"),
    defaultChain: "bitcoin",
    steps: [
      {
        title: t("Cualquier wallet", "Any wallet"),
        items: [t("Busca la opción «Recibir» en tu wallet.", "Find the “Receive” option in your wallet."), t("Copia la dirección pública que te muestra.", "Copy the public address it shows.")],
      },
    ],
  },
];

const SOURCES: Record<Lang, SourceHelp[]> = { es: build(translator("es")), en: build(translator("en")) };

export function sources(lang: Lang): SourceHelp[] {
  return SOURCES[lang];
}

export function getSource(value: string, lang: Lang): SourceHelp {
  const list = SOURCES[lang];
  return list.find((s) => s.value === value) ?? list[list.length - 1];
}
