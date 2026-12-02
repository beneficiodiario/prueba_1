import type { WalletSource } from "./types";

export interface SourceHelp {
  value: WalletSource;
  label: string;
  /** Red propuesta antes de pegar nada. */
  defaultChain: string;
  /** Pasos breves para encontrar el dato público en esa app. */
  steps: { title: string; items: string[] }[];
}

export const SOURCES: SourceHelp[] = [
  {
    value: "ledger",
    label: "Ledger",
    defaultChain: "bitcoin",
    steps: [
      {
        title: "Bitcoin: toda la cuenta con su xpub (recomendado)",
        items: [
          "Abre Ledger Live y entra en Cuentas.",
          "Elige la cuenta de Bitcoin.",
          "Pulsa el icono de llave «Editar cuenta».",
          "Abre «Registros avanzados» y copia el valor de «xpub».",
        ],
      },
      {
        title: "Una sola dirección (cualquier red)",
        items: ["En Ledger Live pulsa «Recibir».", "Elige la cuenta y copia la dirección que aparece."],
      },
    ],
  },
  {
    value: "trezor",
    label: "Trezor",
    defaultChain: "bitcoin",
    steps: [
      {
        title: "Bitcoin: toda la cuenta con su clave pública",
        items: ["Abre Trezor Suite y elige la cuenta.", "Entra en «Detalles».", "Pulsa «Mostrar clave pública» y copia la xpub/zpub."],
      },
      {
        title: "Una sola dirección",
        items: ["En la cuenta pulsa «Recibir».", "Copia la dirección pública."],
      },
    ],
  },
  {
    value: "metamask",
    label: "MetaMask",
    defaultChain: "ethereum",
    steps: [
      {
        title: "Tu dirección 0x…",
        items: [
          "Abre MetaMask.",
          "Pulsa el nombre de la cuenta, arriba, para copiar la dirección.",
          "Es la misma en Ethereum, Base, Arbitrum, Polygon… Podemos buscar saldo en todas.",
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
        title: "Tu dirección de Solana",
        items: ["Abre Phantom.", "Pulsa el nombre de tu cuenta, arriba.", "Elige Solana para copiar la dirección."],
      },
    ],
  },
  {
    value: "other",
    label: "Otra",
    defaultChain: "bitcoin",
    steps: [
      {
        title: "Cualquier wallet",
        items: ["Busca la opción «Recibir» en tu wallet.", "Copia la dirección pública que te muestra."],
      },
    ],
  },
];

export function getSource(value: string): SourceHelp {
  return SOURCES.find((s) => s.value === value) ?? SOURCES[SOURCES.length - 1];
}
