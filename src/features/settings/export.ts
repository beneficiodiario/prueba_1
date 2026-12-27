/**
 * Exportación de datos (RGPD, art. 15 y 20): funciones puras que construyen
 * el JSON completo y el CSV de movimientos a partir de las filas del usuario.
 */
import type {
  AccountInvite,
  AccountMember,
  AccountSplit,
  AccountTerms,
  Asset,
  AssistantGrant,
  Budget,
  CaptureDevice,
  CapturedPayment,
  CollectionCard,
  CustomCategory,
  DailyState,
  DividendPayment,
  ImportBatch,
  InvestmentOp,
  InvestorSettings,
  PlanRecord,
  PriceAlert,
  Property,
  MoneyAccount,
  MoneyTransfer,
  PushDevice,
  RecurringExpense,
  RecurringState,
  SavingsGoal,
  SharedAccountLink,
  SplitExpense,
  Receipt,
  RuleRun,
  Tag,
  Transaction,
  TransactionRule,
  UserSettings,
  Wallet,
  WalletBalance,
} from "@/lib/db/schema";
import { categoryName, findCategory, mergeCategories, paymentMethodName } from "@/lib/categories";
import { translator, type Lang } from "@/lib/i18n";
import { fromCents, minorUnitDigits } from "@/lib/money";
import { permissionOf } from "@/features/accounts/permissions";
import { exportCaptures } from "@/features/captures/export";
import type { BrokerImportExport, ConnectionExport } from "@/features/connections/export";
import { exportDaily } from "@/features/daily/export";
import { exportGoal } from "@/features/goals/export";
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
  /** Última importación de un CSV. Ausente o null si no hay ninguna que deshacer. */
  lastImport?: ImportBatch | null;
  /** Etiquetas y reglas de movimientos, y la última regla aplicada a los que ya había. */
  tags?: Tag[];
  rules?: TransactionRule[];
  lastRuleRun?: RuleRun | null;
  categories: CustomCategory[];
  budgets: Budget[];
  receipts: Receipt[];
  assets: Asset[];
  investmentOps: InvestmentOp[];
  /** Dividendos e intereses cobrados. */
  dividends?: DividendPayment[];
  /** Conexiones con brókers, sin sus claves, y la última importación de uno de sus archivos. */
  connections?: ConnectionExport[];
  lastBrokerImport?: BrokerImportExport | null;
  wallets: Wallet[];
  walletBalances: WalletBalance[];
  /** Herramientas (opcionales: las exportaciones antiguas de los tests no las traen). */
  recurring?: RecurringExpense[];
  recurringState?: RecurringState;
  splits?: SplitExpense[];
  cards?: CollectionCard[];
  moneyAccounts?: MoneyAccount[];
  transfers?: MoneyTransfer[];
  goals?: SavingsGoal[];
  properties?: Property[];
  /** Cuentas compartidas: con quién, enlaces pendientes y cuentas ajenas a las que se ha unido. */
  accountMembers?: AccountMember[];
  accountInvites?: AccountInvite[];
  sharedWithMe?: SharedAccountLink[];
  accountSplits?: AccountSplit[];
  /** Alertas de precio, ajustes de las herramientas de Investor y lo que se ha comprado. */
  priceAlerts?: PriceAlert[];
  investorSettings?: InvestorSettings | null;
  plan?: PlanRecord | null;
  /** Asistentes conectados (Claude, ChatGPT…). Sus códigos y tokens no están aquí ni se exportan. */
  assistants?: AssistantGrant[];
  /** Dispositivos con avisos. */
  pushDevices?: PushDevice[];
  /** Móviles que apuntan pagos y lo que han mandado. */
  captureDevices?: CaptureDevice[];
  capturedPayments?: CapturedPayment[];
  /** Perfil (nombre público, dirección, marcos, invitaciones). Ausente o null si nunca lo abrió. */
  profile?: ProfileExport | null;
  /** Racha, experiencia y metas diarias. Ausente o null si no las usa. */
  daily?: DailyState | null;
}

export interface ExportOptions {
  generatedAt: Date;
  /** URL pública sin barra final, para los enlaces a las fotos de tickets. */
  baseUrl: string;
  appName: string;
  lang?: Lang;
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
    about: translator(opts.lang ?? "es")(
      `Copia de todos los datos que ${opts.appName} guarda sobre ti. Los importes aparecen en céntimos (amountCents) ` +
        "y en unidades (amount). Las fechas de movimientos son fechas civiles AAAA-MM-DD; el resto, ISO 8601 en UTC.",
      `A copy of all the data ${opts.appName} stores about you. Amounts appear in cents (amountCents) ` +
        "and in units (amount). Transaction dates are calendar dates (YYYY-MM-DD); all others are ISO 8601 in UTC.",
    ),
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
    /** Sin la dirección de envío ni sus claves: con ellas se podrían mandar avisos a tu dispositivo. */
    assistants: (source.assistants ?? []).map((a) => ({
      name: a.name,
      address: a.host,
      permissions: a.scopes,
      connectedAt: iso(a.createdAt),
      lastUsedAt: iso(a.lastUsedAt),
      expiresAt: iso(a.expiresAt),
    })),
    notificationDevices: (source.pushDevices ?? []).map((d) => ({ channel: d.channel, device: d.label, language: d.lang, addedAt: iso(d.createdAt) })),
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
          blockedProfiles: source.profile.blocked.map((b) => ({ handle: b.handle, blockedAt: iso(b.at) })),
          publicData: source.profile.share,
          createdAt: iso(source.profile.createdAt),
          updatedAt: iso(source.profile.updatedAt),
        }
      : null,
    daily: source.daily ? exportDaily(source.daily, opts.lang ?? "es", source.settings?.baseCurrency ?? "EUR") : null,
    transactions: source.transactions.map((t) => ({
      id: t.id,
      kind: t.kind,
      date: t.date,
      time: t.time ?? null,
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
      /** Quién lo apuntó, si fue alguien con quien compartes la cuenta (ver `sharedAccounts.members`). */
      createdBy: t.createdBy ?? null,
      tagIds: t.tagIds ?? [],
      createdAt: iso(t.createdAt),
      updatedAt: iso(t.updatedAt),
    })),
    lastImport: source.lastImport
      ? { id: source.lastImport.id, count: source.lastImport.count, accountId: source.lastImport.accountId, createdAt: iso(source.lastImport.createdAt) }
      : null,
    tags: (source.tags ?? []).map(exportToolRow),
    rules: (source.rules ?? []).map(exportToolRow),
    lastRuleRun: source.lastRuleRun
      ? { ruleId: source.lastRuleRun.ruleId, rule: source.lastRuleRun.ruleName, count: source.lastRuleRun.count, createdAt: iso(source.lastRuleRun.createdAt) }
      : null,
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
        details: a.details ?? null,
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
        closing: o.closing ?? null,
        premiumCents: o.premiumCents ?? null,
        createdAt: iso(o.createdAt),
      })),
      income: (source.dividends ?? []).map(exportToolRow),
      connections: source.connections ?? [],
      lastBrokerImport: source.lastBrokerImport ?? null,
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
    recurringState: source.recurringState ?? {},
    // Del enlace público, lo que enseña y hasta cuándo: su hash no.
    splits: (source.splits ?? []).map(({ link, ...split }) => ({
      ...exportToolRow(split),
      link: link ? { payerName: link.payerName, note: link.note, createdAt: iso(link.createdAt), expiresAt: iso(link.expiresAt) } : null,
    })),
    cards: (source.cards ?? []).map(exportToolRow),
    moneyAccounts: (source.moneyAccounts ?? []).map(exportToolRow),
    transfers: (source.transfers ?? []).map(exportToolRow),
    goals: (source.goals ?? []).map(exportGoal),
    phonePayments: exportCaptures(source.captureDevices ?? [], source.capturedPayments ?? []),
    properties: (source.properties ?? []).map(exportToolRow),
    investor: {
      alerts: (source.priceAlerts ?? []).map((a) => ({ ...exportToolRow(a), triggeredAt: iso(a.triggeredAt) })),
      settings: source.investorSettings ? { ...source.investorSettings, updatedAt: iso(source.investorSettings.updatedAt) } : null,
    },
    purchases: {
      plan: (source.plan?.payments ?? []).map((p) => ({ ...p, paidAt: iso(p.paidAt) })),
      taxReports: (source.plan?.taxReports ?? []).map((p) => ({ ...p, paidAt: iso(p.paidAt) })),
    },
    // Sin ids de otras personas ni el hash del enlace. Los datos de las cuentas ajenas son de su titular.
    sharedAccounts: {
      members: (source.accountMembers ?? []).map((m) => ({ id: m.id, accountId: m.accountId, name: m.name, ...exportTerms(m), joinedAt: iso(m.createdAt) })),
      pendingInvites: (source.accountInvites ?? []).map((i) => ({ accountId: i.accountId, ...exportTerms(i), createdAt: iso(i.createdAt), expiresAt: iso(i.expiresAt) })),
      joined: (source.sharedWithMe ?? []).map((l) => ({ id: l.id, ownerName: l.ownerName, countsInMyTotal: l.inTotal === true, joinedAt: iso(l.createdAt) })),
      // Las personas van por el id de `members`; null = tú. Quien salió conserva el suyo, ya sin nombre.
      splits: (source.accountSplits ?? []).map(({ id, since, periods, settlements }) => ({
        accountId: id,
        since,
        percentages: periods.map((p) => ({ from: p.from, shares: Object.entries(p.shares).map(([memberId, bps]) => ({ memberId, percent: bps / 100 })) })),
        settlements: settlements.map((s) => ({ id: s.id, from: s.fromId, to: s.toId, amountCents: s.amountCents, date: s.date, countedSince: s.since, markedBy: s.createdBy, createdAt: iso(s.createdAt) })),
      })),
    },
  };
}

/** Permiso y porcentaje (0-100, null si no tiene) de una persona o de una invitación. */
const exportTerms = (row: AccountTerms) => ({ permission: permissionOf(row), percent: row.shareBps ? row.shareBps / 100 : null });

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

const CSV_HEADERS_EN = [
  "date",
  "type",
  "amount",
  "currency",
  "category",
  "merchant",
  "note",
  "payment method",
  "VAT",
  "account",
  "time",
  "tags",
] as const;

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
  "hora",
  "etiquetas",
] as const;

export const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * Evita la inyección de fórmulas en hojas de cálculo (CSV injection):
 * si una celda empieza por = + - @ tabulador o retorno de carro, se antepone un apóstrofo.
 */
export function neutralizeFormula(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value;
}

/** Escapa una celda para CSV con `;`: entrecomilla si contiene separador, comillas o saltos de línea. */
export function csvCell(value: string | number | null | undefined, separator: string = CSV_SEPARATOR): string {
  if (value === null || value === undefined) return "";
  const text = neutralizeFormula(String(value));
  return (/["\r\n]/.test(text) || text.includes(separator)) ? `"${text.replace(/"/g, '""')}"` : text;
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

const KIND_LABELS: Record<Lang, Record<Transaction["kind"], string>> = {
  es: { expense: "Gasto", income: "Ingreso" },
  en: { expense: "Expense", income: "Income" },
};

/**
 * CSV de movimientos: UTF-8 con BOM y líneas CRLF. Los separadores son los que espera la hoja de
 * cálculo de cada idioma: `;` y coma decimal en español; `,` y punto decimal en inglés.
 */
export function buildTransactionsCsv(
  transactions: Transaction[],
  customCategories: CustomCategory[],
  accounts: Pick<MoneyAccount, "id" | "name">[] = [],
  lang: Lang = "es",
  tags: readonly Pick<Tag, "id" | "name">[] = [],
): string {
  const separator = lang === "en" ? "," : CSV_SEPARATOR;
  const cell = (value: string | number | null | undefined) => csvCell(value, separator);
  const decimal = (cents: number, currency: string) =>
    lang === "en" ? decimalComma(cents, currency).replace(",", ".") : decimalComma(cents, currency);
  const all = mergeCategories(customCategories);
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
  const lines = [(lang === "en" ? CSV_HEADERS_EN : CSV_HEADERS).map(cell).join(separator)];
  for (const t of transactions) {
    const category = findCategory(t.categoryId, all, t.kind);
    const row = [
      t.date,
      KIND_LABELS[lang][t.kind] ?? t.kind,
      decimal(t.amountCents, t.currency),
      t.currency,
      categoryName(category, lang),
      t.merchant,
      t.note,
      t.paymentMethod ? (paymentMethodName(t.paymentMethod, lang) ?? t.paymentMethod) : null,
      typeof t.taxCents === "number" ? decimal(t.taxCents, t.currency) : null,
      t.accountId ? accountNames.get(t.accountId) : null,
      t.time,
      tags.filter((tag) => t.tagIds?.includes(tag.id)).map((tag) => tag.name).join(", "),
    ];
    lines.push(row.map(cell).join(separator));
  }
  return CSV_BOM + lines.join(CSV_EOL) + CSV_EOL;
}

/** "velora-datos-2026-12-02.json" */
export function exportFilename(appName: string, kind: "datos" | "movimientos" | `renta-${number}`, isoDate: string, ext: "json" | "csv" | "xlsx"): string {
  const slug =
    appName
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "export";
  return `${slug}-${kind}-${isoDate}.${ext}`;
}
