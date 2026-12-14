/**
 * Exportación de datos (RGPD, art. 15 y 20): funciones puras que construyen
 * el JSON completo y el CSV de movimientos a partir de las filas del usuario.
 */
import type {
  Asset,
  Budget,
  CollectionCard,
  CustomCategory,
  InvestmentOp,
  MoneyAccount,
  MoneyTransfer,
  RecurringExpense,
  SplitExpense,
  Receipt,
  Transaction,
  UserSettings,
  Wallet,
  WalletBalance,
} from "@/lib/db/schema";
import { findCategory, mergeCategories, PAYMENT_METHODS } from "@/lib/categories";
import { fromCents, minorUnitDigits } from "@/lib/money";
import type { ProfileExport } from "@/features/profile/server/lifecycle";

/**
 * Marca temporal tal como llega: las filas de la app guardan milisegundos (number);
 * better-auth devuelve Date (o texto ISO si se lee en crudo). Se exporta siempre en ISO 8601.
 */
export type Timestamp = Date | string | number;

export interface ExportAccount {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ExportSignInMethod {
  providerId: string;
  createdAt: Timestamp;
}

export interface ExportSession {
  createdAt: Timestamp;
  updatedAt: Timestamp;
  expiresAt: Timestamp;
  ipAddress: string | null;
  userAgent: string | null;
}

/** Todo lo que se guarda de un usuario (sin secretos: ni hashes, ni tokens). */
export interface ExportSource {
  account: ExportAccount;
  signInMethods: ExportSignInMethod[];
  sessions: ExportSession[];
  settings: UserSettings | null;
  transactions: Transaction[];
  categories: CustomCategory[];
  budgets: Budget[];
  receipts: Receipt[];
  assets: Asset[];
  investmentOps: InvestmentOp[];
  wallets: Wallet[];
  walletBalances: WalletBalance[];
  /** Herramientas (opcionales: las exportaciones antiguas de los tests no las traen). */
  recurring?: RecurringExpense[];
  splits?: SplitExpense[];
  cards?: CollectionCard[];
  moneyAccounts?: MoneyAccount[];
  transfers?: MoneyTransfer[];
  /** Perfil (nombre público, dirección, marcos, invitaciones). Ausente o null si nunca lo abrió. */
  profile?: ProfileExport | null;
}

export interface ExportOptions {
  generatedAt: Date;
  /** URL pública sin barra final, para los enlaces a las fotos de tickets. */
  baseUrl: string;
  appName: string;
}

/** Cualquier marca temporal (ms, Date o texto) → ISO 8601 en UTC; null si falta o no es válida. */
export function iso(value: Timestamp | null | undefined): string | null {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

/** Importe en unidades (número) a partir de céntimos, respetando las monedas sin decimales. */
const units = (cents: number | null | undefined, currency: string): number | null =>
  typeof cents === "number" ? fromCents(cents, currency) : null;

export const EXPORT_FORMAT_VERSION = 1;

/** Construye el documento JSON completo y bien estructurado de los datos del usuario. */
export function buildExportJson(source: ExportSource, opts: ExportOptions) {
  const baseUrl = opts.baseUrl.replace(/\/$/, "");
  const balancesByWallet = new Map<string, WalletBalance[]>();
  for (const b of source.walletBalances) {
    const list = balancesByWallet.get(b.walletId) ?? [];
    list.push(b);
    balancesByWallet.set(b.walletId, list);
  }

  return {
    format: `${opts.appName.toLowerCase()}-export`,
    version: EXPORT_FORMAT_VERSION,
    generatedAt: opts.generatedAt.toISOString(),
    about:
      `Copia de todos los datos que ${opts.appName} guarda sobre ti. Los importes aparecen en céntimos (amountCents) ` +
      "y en unidades (amount). Las fechas de movimientos son fechas civiles AAAA-MM-DD; el resto, ISO 8601 en UTC.",
    account: {
      id: source.account.id,
      name: source.account.name,
      email: source.account.email,
      emailVerified: source.account.emailVerified,
      image: source.account.image,
      createdAt: iso(source.account.createdAt),
      updatedAt: iso(source.account.updatedAt),
      signInMethods: source.signInMethods.map((m) => ({ provider: m.providerId, linkedAt: iso(m.createdAt) })),
      sessions: source.sessions.map((s) => ({
        createdAt: iso(s.createdAt),
        lastActiveAt: iso(s.updatedAt),
        expiresAt: iso(s.expiresAt),
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
      })),
    },
    settings: source.settings
      ? {
          baseCurrency: source.settings.baseCurrency,
          locale: source.settings.locale,
          aiOcrConsent: source.settings.aiOcrConsent,
          onboardingDone: source.settings.onboardingDone,
          createdAt: iso(source.settings.createdAt),
          updatedAt: iso(source.settings.updatedAt),
        }
      : null,
    profile: source.profile
      ? {
          displayName: source.profile.displayName,
          handle: source.profile.handle,
          isPublic: source.profile.isPublic,
          publicUrl: source.profile.isPublic && source.profile.handle ? `${baseUrl}/u/${encodeURIComponent(source.profile.handle)}` : null,
          frameId: source.profile.frameId,
          unlockedFrames: source.profile.unlockedFrames,
          /** Requiere haber iniciado sesión con esta misma cuenta. */
          avatarUrl: source.profile.hasAvatar ? `${baseUrl}/api/profile/avatar` : null,
          referralCode: source.profile.referralCode,
          memberSince: source.profile.memberSince,
          joinedWithInvitation: source.profile.joinedWithInvitation,
          referrals: source.profile.referrals,
          createdAt: iso(source.profile.createdAt),
          updatedAt: iso(source.profile.updatedAt),
        }
      : null,
    transactions: source.transactions.map((t) => ({
      id: t.id,
      kind: t.kind,
      date: t.date,
      amountCents: t.amountCents,
      amount: units(t.amountCents, t.currency),
      currency: t.currency,
      categoryId: t.categoryId,
      merchant: t.merchant,
      note: t.note,
      paymentMethod: t.paymentMethod,
      taxCents: t.taxCents,
      tax: units(t.taxCents, t.currency),
      receiptId: t.receiptId,
      accountId: t.accountId ?? null,
      createdAt: iso(t.createdAt),
      updatedAt: iso(t.updatedAt),
    })),
    customCategories: source.categories.map((c) => ({
      id: c.id,
      kind: c.kind,
      name: c.name,
      icon: c.icon,
      color: c.color,
      createdAt: iso(c.createdAt),
    })),
    budgets: source.budgets.map((b) => ({
      id: b.id,
      categoryId: b.categoryId,
      monthlyLimitCents: b.monthlyLimitCents,
      monthlyLimit: units(b.monthlyLimitCents, b.currency),
      currency: b.currency,
      createdAt: iso(b.createdAt),
      updatedAt: iso(b.updatedAt),
    })),
    receipts: source.receipts.map((r) => ({
      id: r.id,
      createdAt: iso(r.createdAt),
      status: r.status,
      engine: r.engine,
      mime: r.mime,
      sizeBytes: r.sizeBytes,
      width: r.width,
      height: r.height,
      transactionId: r.transactionId,
      ocrText: r.ocrText,
      parsed: r.parsed ?? null,
      /** Requiere haber iniciado sesión con esta misma cuenta. */
      imageUrl: `${baseUrl}/api/receipts/${encodeURIComponent(r.id)}/image`,
    })),
    investments: {
      assets: source.assets.map((a) => ({
        id: a.id,
        kind: a.kind,
        provider: a.provider,
        providerId: a.providerId,
        symbol: a.symbol,
        name: a.name,
        quoteCurrency: a.quoteCurrency,
        manualPrice: a.manualPrice,
        logoUrl: a.logoUrl,
        createdAt: iso(a.createdAt),
      })),
      operations: source.investmentOps.map((o) => ({
        id: o.id,
        assetId: o.assetId,
        side: o.side,
        date: o.date,
        amountCents: o.amountCents,
        amount: units(o.amountCents, o.currency),
        currency: o.currency,
        units: o.units,
        unitPrice: o.unitPrice,
        fxRate: o.fxRate,
        feeCents: o.feeCents,
        baseCurrency: o.baseCurrency ?? null,
        baseAmountCents: o.baseAmountCents ?? null,
        note: o.note,
        createdAt: iso(o.createdAt),
      })),
    },
    wallets: source.wallets.map((w) => ({
      id: w.id,
      chain: w.chain,
      address: w.address,
      label: w.label,
      source: w.source,
      lastSyncedAt: iso(w.lastSyncedAt),
      lastError: w.lastError,
      createdAt: iso(w.createdAt),
      balances: (balancesByWallet.get(w.id) ?? []).map((b) => ({
        symbol: b.symbol,
        name: b.name,
        amount: b.amount,
        coingeckoId: b.coingeckoId,
        contract: b.contract,
        logoUrl: b.logoUrl,
        usdPrice: b.usdPrice ?? null,
        updatedAt: iso(b.updatedAt),
      })),
    })),
    // Las filas de herramientas no llevan datos derivados: se exportan tal cual, sin el id de usuario.
    recurring: (source.recurring ?? []).map(exportToolRow),
    splits: (source.splits ?? []).map(exportToolRow),
    cards: (source.cards ?? []).map(exportToolRow),
    moneyAccounts: (source.moneyAccounts ?? []).map(exportToolRow),
    transfers: (source.transfers ?? []).map(exportToolRow),
  };
}

/** Fila de herramienta sin el id de usuario y con las fechas en ISO. */
function exportToolRow<T extends { userId: string; createdAt: number; updatedAt: number }>(row: T) {
  const out: Omit<T, "userId" | "createdAt" | "updatedAt"> & { userId?: string; createdAt: string | null; updatedAt: string | null } = {
    ...row,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
  delete out.userId;
  return out;
}

export type ExportJson = ReturnType<typeof buildExportJson>;

// ── CSV ──────────────────────────────────────────────────────────────────────

export const CSV_SEPARATOR = ";";
export const CSV_BOM = String.fromCharCode(0xfeff);
const CSV_EOL = "\r\n";

export const CSV_HEADERS = [
  "fecha",
  "tipo",
  "importe",
  "moneda",
  "categoría",
  "comercio",
  "nota",
  "método de pago",
  "IVA",
  "cuenta",
] as const;

const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * Evita la inyección de fórmulas en hojas de cálculo (CSV injection):
 * si una celda empieza por = + - @ tabulador o retorno de carro, se antepone un apóstrofo.
 */
export function neutralizeFormula(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value;
}

/** Escapa una celda para CSV con `;`: entrecomilla si contiene separador, comillas o saltos de línea. */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = neutralizeFormula(String(value));
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Céntimos → "1234,56" (coma decimal, sin separador de miles, para que Excel en español lo lea como número). */
export function decimalComma(cents: number, currency: string): string {
  const digits = minorUnitDigits(currency);
  const negative = cents < 0;
  const abs = Math.abs(Math.trunc(cents));
  if (digits === 0) return `${negative ? "-" : ""}${abs}`;
  const factor = 10 ** digits;
  const whole = Math.floor(abs / factor);
  const fraction = String(abs % factor).padStart(digits, "0");
  return `${negative ? "-" : ""}${whole},${fraction}`;
}

const KIND_LABELS: Record<Transaction["kind"], string> = { expense: "Gasto", income: "Ingreso" };
const PAYMENT_LABELS = new Map<string, string>(PAYMENT_METHODS.map((p) => [p.id, p.name]));

/** CSV de movimientos: UTF-8 con BOM, separador `;`, coma decimal y líneas CRLF. */
export function buildTransactionsCsv(
  transactions: Transaction[],
  customCategories: CustomCategory[],
  accounts: Pick<MoneyAccount, "id" | "name">[] = [],
): string {
  const all = mergeCategories(customCategories);
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
  const lines = [CSV_HEADERS.map(csvCell).join(CSV_SEPARATOR)];
  for (const t of transactions) {
    const category = findCategory(t.categoryId, all, t.kind);
    const row = [
      t.date,
      KIND_LABELS[t.kind] ?? t.kind,
      decimalComma(t.amountCents, t.currency),
      t.currency,
      category.name,
      t.merchant,
      t.note,
      t.paymentMethod ? (PAYMENT_LABELS.get(t.paymentMethod) ?? t.paymentMethod) : null,
      typeof t.taxCents === "number" ? decimalComma(t.taxCents, t.currency) : null,
      t.accountId ? accountNames.get(t.accountId) : null,
    ];
    lines.push(row.map(csvCell).join(CSV_SEPARATOR));
  }
  return CSV_BOM + lines.join(CSV_EOL) + CSV_EOL;
}

/** "controldiario-datos-2026-12-02.json" */
export function exportFilename(appName: string, kind: "datos" | "movimientos", isoDate: string, ext: "json" | "csv"): string {
  const slug =
    appName
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "export";
  return `${slug}-${kind}-${isoDate}.${ext}`;
}
