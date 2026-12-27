import { CONNECTION_PROVIDERS, type ConnectionProvider } from "@/lib/db/schema/connections";
import type { Translate } from "@/lib/i18n";

/** Qué pide cada proveedor y cómo se consigue. Sin secretos: lo usan el servidor y la pantalla. */

export interface SecretField {
  name: string;
  label: string;
  /** Formato conocido: detecta que se ha pegado otra cosa. */
  pattern: RegExp;
  /** No es secreto: se ve al escribirlo. */
  visible?: true;
}

export interface ProviderInfo {
  id: ConnectionProvider;
  name: string;
  /** Qué se puede traer. */
  summary: string;
  /** Dónde se crean las claves. */
  url: string;
  fields: SecretField[];
  steps: string[];
  /** Lo que hay que mirar al crear la clave para que solo permita leer. */
  safety: string;
}

const KEY = /^[\x21-\x7e]{8,512}$/;

const INFO: Record<ConnectionProvider, (t: Translate) => Omit<ProviderInfo, "id">> = {
  ibkr: (t) => ({
    name: "Interactive Brokers",
    summary: t("Acciones, ETF, fondos, dividendos e intereses", "Shares, ETFs, funds, dividends and interest"),
    url: "https://www.interactivebrokers.com/portal/",
    fields: [
      { name: "token", label: t("Código (token)", "Token"), pattern: /^\d{6,40}$/ },
      { name: "query", label: t("Número de la consulta (Query ID)", "Query ID"), pattern: /^\d{1,12}$/, visible: true },
    ],
    steps: [
      t("En el Client Portal, abre Performance & Reports > Flex Queries.", "In the Client Portal, open Performance & Reports > Flex Queries."),
      t(
        "Crea una Activity Flex Query en formato XML con tres secciones y todos sus campos: Trades (con Executions), Cash Transactions y Open Positions.",
        "Create an Activity Flex Query in XML format with three sections and all their fields: Trades (with Executions), Cash Transactions and Open Positions.",
      ),
      t("Guárdala y copia su número (Query ID).", "Save it and copy its Query ID."),
      t(
        "En Flex Web Service, actívalo y genera un código. Elige la caducidad más larga: cuando caduque tendrás que poner otro.",
        "Under Flex Web Service, turn it on and generate a token. Pick the longest expiry: you’ll need a new one when it runs out.",
      ),
    ],
    safety: t("Este código solo sirve para descargar informes: no permite operar ni mover dinero.", "This token can only download reports: it can’t trade or move money."),
  }),
  trading212: (t) => ({
    name: "Trading 212",
    summary: t("Acciones, ETF, dividendos e intereses", "Shares, ETFs, dividends and interest"),
    url: "https://app.trading212.com/",
    fields: [
      { name: "key", label: t("Clave (API key)", "API key"), pattern: KEY },
      { name: "secret", label: t("Secreto (API secret)", "API secret"), pattern: KEY },
    ],
    steps: [
      t("En la aplicación, abre Ajustes > API (Beta) y genera una clave.", "In the app, open Settings > API (Beta) and generate a key."),
      t(
        "Marca solo los permisos de lectura: cuenta, cartera e historial de órdenes, dividendos y movimientos.",
        "Tick only the read permissions: account, portfolio, and history of orders, dividends and transactions.",
      ),
      t("Copia la clave y el secreto: solo se enseñan una vez.", "Copy the key and the secret: they’re only shown once."),
    ],
    safety: t(
      "No marques ningún permiso para ejecutar órdenes. Trading 212 no nos dice qué permisos tiene la clave, así que revísalo tú.",
      "Don’t tick any permission to execute orders. Trading 212 doesn’t tell us what a key can do, so check it yourself.",
    ),
  }),
  indexa: (t) => ({
    name: "Indexa Capital",
    summary: t("Fondos y planes de pensiones", "Funds and pension plans"),
    url: "https://indexacapital.com/",
    fields: [{ name: "token", label: t("Clave (token)", "Token"), pattern: KEY }],
    steps: [
      t("En tu área privada, abre Configuración de usuario > Aplicaciones.", "In your private area, open Configuración de usuario > Aplicaciones."),
      t("Genera una clave para aplicaciones y cópiala.", "Generate an application token and copy it."),
    ],
    safety: t("Las claves que da Indexa son solo de lectura.", "The tokens Indexa gives out are read-only."),
  }),
  bitvavo: (t) => ({
    name: "Bitvavo",
    summary: t("Criptomonedas, cambios y recompensas de staking", "Crypto, swaps and staking rewards"),
    url: "https://account.bitvavo.com/user/api",
    fields: [
      { name: "key", label: t("Clave (API key)", "API key"), pattern: KEY },
      { name: "secret", label: t("Secreto (API secret)", "API secret"), pattern: KEY },
    ],
    steps: [
      t("En la web de Bitvavo, abre los ajustes de tu cuenta > API y pide una clave nueva.", "On the Bitvavo website, open your account settings > API and request a new key."),
      t("Marca solo «Acceso de lectura» y no limites la clave a unas direcciones IP.", "Tick only “View access” and don’t restrict the key to certain IP addresses."),
      t("Confirma con el correo que te mandan y copia la clave y el secreto.", "Confirm using the email they send you, then copy the key and the secret."),
    ],
    safety: t(
      "Al conectar comprobamos que la clave no puede operar y, si puede, la rechazamos. Que no pueda retirar no hay forma de saberlo: déjalo sin marcar.",
      "When you connect we check that the key can’t trade, and reject it if it can. There’s no way to check withdrawals, so leave that unticked.",
    ),
  }),
  bit2me: (t) => ({
    name: "Bit2Me",
    summary: t("Criptomonedas del monedero, Pro y Earn", "Crypto in your wallet, Pro and Earn"),
    url: "https://app.bit2me.com/",
    fields: [
      { name: "key", label: t("Clave (API key)", "API key"), pattern: KEY },
      { name: "secret", label: t("Secreto (API secret)", "API secret"), pattern: KEY },
    ],
    steps: [
      t("En la web de Bit2Me, abre los ajustes de tu cuenta > API y crea una clave.", "On the Bit2Me website, open your account settings > API and create a key."),
      t("Marca solo el permiso de lectura (Read).", "Tick only the Read permission."),
      t("Copia la clave y el secreto: el secreto solo se enseña una vez.", "Copy the key and the secret: the secret is only shown once."),
    ],
    safety: t(
      "Deja sin marcar los permisos de operar (Trade) y retirar (Withdraw). Bit2Me no nos dice cuáles tiene la clave, así que revísalo tú.",
      "Leave the Trade and Withdraw permissions unticked. Bit2Me doesn’t tell us which ones a key has, so check it yourself.",
    ),
  }),
};

export const providerInfo = (id: ConnectionProvider, t: Translate): ProviderInfo => ({ id, ...INFO[id](t) });

/** Id de un activo que no cotiza y vale lo que diga quien lo trae. */
export const ownPriceId = (source: string, key: string): string => `${source}:${key}`;

/** De qué conexión sale el precio de un activo con el id de arriba; null si no es de ninguna. */
export function priceSource(providerId: string, t: Translate): string | null {
  const id = CONNECTION_PROVIDERS.find((p) => providerId.startsWith(ownPriceId(p, "")));
  return id ? providerInfo(id, t).name : null;
}
