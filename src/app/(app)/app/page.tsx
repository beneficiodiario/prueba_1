import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { ArrowDownLeft, ArrowUpRight, CalendarClock, ChevronRight, Landmark, Layers, Link2, PiggyBank, ScanLine, TrendingUp, Users, Wallet } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { colorAt } from "@/components/charts";
import { Card, Delta, IconTile, ProgressBar, buttonClasses } from "@/components/ui";
import { CashflowBars, CategoryDonut } from "@/features/dashboard/charts";
import { DashboardHero, type HeroCell } from "@/features/dashboard/hero";
import { startDashboardMovements } from "@/features/dashboard/movements";
import type { AccountsOverview } from "@/features/accounts/service";
import { AssetLogo } from "@/features/investments/components/bits";
import { INTEREST_LINKS } from "@/features/links/catalog";
import { LinksGrid } from "@/features/links/components/links-grid";
import { nextCharge, summarize as summarizeRecurring } from "@/features/recurring/calc";
import { listRecurring } from "@/features/recurring/service";
import { summarizeSplits } from "@/features/splits/calc";
import { listSplits } from "@/features/splits/service";
import { tables } from "@/lib/db";
import { getPortfolioSummary } from "@/features/investments/service";
import type { PortfolioSummary } from "@/features/investments/types";
import { TransactionRow } from "@/features/transactions/components";
import { BUDGETS_PATH } from "@/features/transactions/paths";
import { toTransactionDTO } from "@/features/transactions/types";
import { STALE_AFTER_MS, getWalletsSummary, syncStaleWallets } from "@/features/wallets/service";
import type { WalletsSummary } from "@/features/wallets/types";
import { DEFAULT_CATEGORIES, findCategory } from "@/lib/categories";
import { formatDate, parseISODate, todayISO } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { COLLECTION_ENABLED, routes, site } from "@/lib/site";
import { describeError } from "@/server/api";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Inicio" };

/** Tras responder, la página puede refrescar en segundo plano los saldos de wallets antiguos (hasta 40 s). */
export const maxDuration = 60;

/** Cada bloque del panel se carga por separado: si uno falla, el resto sigue en pie. */
async function safe<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    console.error("[inicio]", describeError(error));
    return fallback;
  }
}

const EMPTY_PORTFOLIO: PortfolioSummary = {
  valueCents: 0,
  investedCents: 0,
  pnlCents: 0,
  pnlRatio: null,
  dayChangeCents: null,
  positions: [],
  asOf: 0,
  stale: true,
};

function monthName(iso: string, withYear = false): string {
  return new Intl.DateTimeFormat("es-ES", withYear ? { month: "long", year: "numeric" } : { month: "long" }).format(
    parseISODate(iso),
  );
}

export default async function DashboardPage() {
  const user = await requireUser();
  // Los movimientos, categorías y presupuestos se cargan UNA vez (3 órdenes), en paralelo con
  // los ajustes, y todos los bloques del panel calculan a partir de ahí.
  const movementBlocks = startDashboardMovements(user.id);
  const settings = await getUserSettings(user.id);
  const currency = settings.baseCurrency;
  const today = todayISO();
  const m = movementBlocks(currency, today);

  const [cashflow, breakdown, monthly, categories, recent, totalCount, budgets, portfolioOrNull, walletsOrNull, accountsOrNull, recurring, splits, cardCount] = await Promise.all([
    safe(m.cashflow, {
      incomeCents: 0,
      expenseCents: 0,
      netCents: 0,
      count: 0,
      approximate: false,
    }),
    safe(m.breakdown, []),
    safe(m.monthly, []),
    safe(m.categories, [...DEFAULT_CATEGORIES]),
    safe(m.recent, []),
    safe(m.totalCount, 0),
    safe(m.budgets, []),
    // null = no se pudo cargar: no se confunde con "no tienes inversiones/carteras".
    safe<PortfolioSummary | null>(getPortfolioSummary(user.id, currency), null),
    safe<WalletsSummary | null>(getWalletsSummary(user.id, currency), null),
    safe<AccountsOverview | null>(m.accounts, null),
    safe(listRecurring(user.id), []),
    safe(listSplits(user.id), []),
    COLLECTION_ENABLED ? safe(tables.cards.count(user.id), 0) : 0,
  ]);

  const portfolioFailed = portfolioOrNull === null;
  const walletsFailed = walletsOrNull === null;
  const portfolio = portfolioOrNull ?? EMPTY_PORTFOLIO;
  const wallets = walletsOrNull ?? { totalCents: 0, wallets: [], asOf: 0, stale: true };
  const firstName = user.name.trim().split(/\s+/)[0] ?? "";
  const hasInvestments = portfolio.positions.length > 0;
  const hasWallets = wallets.wallets.length > 0;
  const accountsFailed = accountsOrNull === null;
  const accounts = accountsOrNull?.accounts ?? [];
  const accountsTotalCents = accountsOrNull?.totalCents ?? 0;
  const hasAccounts = accounts.length > 0;
  const hasAssets = hasInvestments || hasWallets;
  const hasWealth = hasAssets || hasAccounts;
  const loadFailed = portfolioFailed || walletsFailed || accountsFailed;
  const isNewUser = totalCount === 0 && !hasWealth && !loadFailed;

  // ── Cifra principal ─────────────────────────────────────────────────────────
  const cells: HeroCell[] = hasWealth
    ? [
        ...(hasAccounts ? [{ label: "Cuentas", cents: accountsTotalCents, href: routes.accounts }] : []),
        // Con cuentas, inversiones y carteras solo salen si hay algo en ellas.
        ...(hasInvestments || !hasAccounts ? [{ label: "Inversiones", cents: portfolio.valueCents, href: routes.investments }] : []),
        ...(hasWallets || !hasAccounts ? [{ label: "Carteras", cents: wallets.totalCents, href: routes.wallets }] : []),
        { label: `Balance de ${monthName(today)}`, cents: cashflow.netCents, href: routes.transactions, signed: true },
      ]
    : [
        { label: "Ingresos", cents: cashflow.incomeCents, href: `${routes.transactions}?tipo=ingresos` },
        { label: "Gastos", cents: cashflow.expenseCents, href: `${routes.transactions}?tipo=gastos` },
      ];

  // Un saldo de wallet leído hace un rato no es un fallo: se refresca en segundo plano para la próxima visita.
  const walletsNeedAttention = hasWallets && (wallets.needsAttention ?? wallets.stale);
  if (hasWallets && wallets.stale && !walletsNeedAttention) {
    after(() => syncStaleWallets(user.id, STALE_AFTER_MS).then(() => undefined, () => undefined));
  }
  const pricesStale = (hasInvestments && portfolio.stale) || walletsNeedAttention;
  const heroNote =
    loadFailed
      ? hasWealth
        ? "No hemos podido cargar todas tus cuentas, inversiones y carteras: el total puede estar incompleto."
        : "No hemos podido cargar tus cuentas, inversiones y carteras ahora mismo."
      : hasWealth
        ? accountsOrNull?.approximate
          ? "Tienes cuentas en otra moneda sin tipo de cambio disponible: el total es aproximado."
          : pricesStale
            ? "Algún precio no se ha podido actualizar; se muestra el último conocido."
            : undefined
        : cashflow.count === 0
          ? "Aún no hay movimientos este mes."
          : undefined;

  const topCategories = breakdown.slice(0, 5);
  const otherCents = breakdown.slice(5).reduce((sum, item) => sum + item.totalCents, 0);
  const donutSegments = [
    ...topCategories.map((item, i) => {
      const category = findCategory(item.categoryId, categories, "expense");
      return { id: item.categoryId, label: category.name, value: item.totalCents, color: category.color || colorAt(i) };
    }),
    ...(otherCents > 0 ? [{ id: "resto", label: "Resto", value: otherCents, color: "var(--line-strong)" }] : []),
  ];

  const monthsForChart = monthly.map((m) => ({
    label: new Intl.DateTimeFormat("es-ES", { month: "short" }).format(parseISODate(`${m.month}-01`)).replace(".", ""),
    incomeCents: m.incomeCents,
    expenseCents: m.expenseCents,
  }));
  const hasHistory = monthly.some((m) => m.incomeCents > 0 || m.expenseCents > 0);

  const topPositions = [...portfolio.positions].sort((a, b) => b.valueCents - a.valueCents).slice(0, 4);
  const budgetsAtRisk = [...budgets].sort((a, b) => b.ratio - a.ratio).slice(0, 3);

  // Herramientas: resumen de una línea cada una (sin llamadas a terceros: la colección solo cuenta cartas).
  const recurringTotals = summarizeRecurring(recurring, today);
  const nextRecurring = recurring
    .map((r) => ({ r, date: nextCharge(r, today) }))
    .filter((x): x is { r: (typeof recurring)[number]; date: string } => x.date !== null)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const splitTotals = summarizeSplits(splits);
  const tools: ToolTile[] = [
    {
      href: routes.accounts,
      icon: <Landmark className="size-5" />,
      color: "var(--warning)",
      title: "Cuentas",
      text: hasAccounts
        ? `${accounts.length} ${accounts.length === 1 ? "cuenta" : "cuentas"} · ${formatMoney(accountsTotalCents, currency, { trimZeros: true })}`
        : "Banco, ahorro, efectivo… cada una con su saldo",
    },
    {
      href: routes.recurring,
      icon: <CalendarClock className="size-5" />,
      color: "var(--info)",
      title: "Gastos recurrentes",
      text: recurring.length
        ? `${formatMoney(recurringTotals.monthlyCents, currency, { trimZeros: true })} al mes${nextRecurring ? ` · próximo: ${nextRecurring.r.name}, ${formatDate(nextRecurring.date, "day-month")}` : ""}`
        : "Hipoteca, seguros, suscripciones…",
    },
    {
      href: routes.splits,
      icon: <Users className="size-5" />,
      color: "var(--success)",
      title: "Dividir gastos",
      text: splitTotals.owedCents > 0 ? `Te deben ${formatMoney(splitTotals.owedCents, currency, { trimZeros: true })}` : "Reparte una cena y marca quién ha pagado",
    },
    ...(COLLECTION_ENABLED
      ? [
          {
            href: routes.collection,
            icon: <Layers className="size-5" />,
            color: "var(--warning)",
            title: "Mi colección",
            text: cardCount ? `${cardCount} ${cardCount === 1 ? "carta distinta" : "cartas distintas"} · ver valor` : "Tus cartas de Pokémon con su precio",
          },
        ]
      : []),
    {
      href: routes.links,
      icon: <Link2 className="size-5" />,
      color: "var(--brand-fg)",
      title: "Links de interés",
      text: "Bancos, brókers y carteras, explicados",
    },
  ];

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      <header className="flex flex-col gap-0.5">
        <h1 className="text-[28px] font-extrabold leading-tight sm:text-4xl">
          {firstName ? `Hola, ${firstName}` : "Hola"}
        </h1>
        <p className="text-fg-muted first-letter:uppercase">{formatDate(today, "long")}</p>
      </header>

      <DashboardHero
        label={hasAccounts ? "Todo tu dinero, hoy" : hasWealth ? "Inversiones y carteras, a precio de hoy" : `Balance de ${monthName(today, true)}`}
        valueCents={hasWealth ? portfolio.valueCents + wallets.totalCents + accountsTotalCents : cashflow.netCents}
        currency={currency}
        deltaRatio={hasInvestments ? portfolio.pnlRatio : null}
        deltaCents={hasInvestments ? portfolio.pnlCents : null}
        deltaCaption={hasInvestments ? (hasAccounts ? "en tus inversiones" : "desde que invertiste") : undefined}
        note={heroNote}
        cells={cells}
        calm={!hasWealth && cashflow.netCents < 0}
      />

      {/* Accesos rápidos */}
      <nav aria-label="Acciones rápidas" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <QuickLink href={routes.scan} icon={<ScanLine className="size-[18px]" />} label="Escanear ticket" primary />
        <QuickLink
          href={`${routes.transactions}?nuevo=gasto`}
          icon={<ArrowUpRight className="size-[18px]" />}
          label="Gasto"
        />
        <QuickLink
          href={`${routes.transactions}?nuevo=ingreso`}
          icon={<ArrowDownLeft className="size-[18px]" />}
          label="Ingreso"
        />
        <QuickLink
          href={`${routes.investments}?nueva=1`}
          icon={<TrendingUp className="size-[18px]" />}
          label="Inversión"
        />
        <QuickLink href={`${routes.wallets}?nueva=1`} icon={<Wallet className="size-[18px]" />} label="Wallet" />
      </nav>

      {/* Herramientas: arriba, porque en móvil no tienen pestaña propia en la barra inferior. */}
      <section aria-labelledby="herramientas" className="flex flex-col gap-3">
        <h2 id="herramientas" className="text-xl font-bold">
          Herramientas
        </h2>
        <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {tools.map((tool) => (
            <li key={tool.href} className="min-w-0">
              <Link href={tool.href} className="block h-full">
                <Card interactive padding="md" className="flex h-full flex-col gap-3 sm:flex-row sm:items-start">
                  <IconTile icon={tool.icon} color={tool.color} />
                  <span className="min-w-0">
                    <span className="block font-display text-base font-bold leading-tight text-fg">{tool.title}</span>
                    <span className="mt-0.5 line-clamp-2 text-sm text-fg-muted">{tool.text}</span>
                  </span>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {isNewUser ? <FirstSteps /> : null}

      {/* min-w-0 en cada tarjeta: sin él, el ancho medido de los gráficos impide que la columna encoja.
          Dos columnas desde xl: entre 1024 y 1280 px, con el lateral, cada tarjeta se quedaba en ~330 px
          y los importes se partían en dos líneas. */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2 xl:gap-6 [&>*]:min-w-0">
        {/* Ingresos y gastos */}
        <Card radius="blob" padding="lg" className="flex flex-col gap-5">
          <SectionHeading title="Ingresos y gastos" href={routes.transactions} linkLabel="Ver movimientos" />
          {/* min-w-0 + overflow-wrap: "12.345,67 €" no tiene espacios partibles y a 360 px desbordaba la tarjeta. */}
          <dl className="grid grid-cols-2 gap-3">
            <div className="min-w-0 rounded-card bg-surface-sunken p-4">
              <dt className="text-sm text-fg-muted">Ingresos de {monthName(today)}</dt>
              <dd className="money mt-1 text-xl font-bold text-success-fg [overflow-wrap:anywhere] sm:text-2xl">
                {formatMoney(cashflow.incomeCents, currency, { trimZeros: true })}
              </dd>
            </div>
            <div className="min-w-0 rounded-card bg-surface-sunken p-4">
              <dt className="text-sm text-fg-muted">Gastos de {monthName(today)}</dt>
              <dd className="money mt-1 text-xl font-bold text-fg [overflow-wrap:anywhere] sm:text-2xl">
                {formatMoney(cashflow.expenseCents, currency, { trimZeros: true })}
              </dd>
            </div>
          </dl>
          {hasHistory ? (
            <CashflowBars months={monthsForChart} currency={currency} />
          ) : (
            <InlineEmpty
              text="Cuando apuntes ingresos y gastos, aquí verás cómo evoluciona cada mes."
              href={`${routes.transactions}?nuevo=gasto`}
              cta="Añadir el primero"
            />
          )}
          {cashflow.approximate ? (
            <p className="text-xs text-fg-subtle">
              Hay movimientos en otra moneda sin tipo de cambio disponible: el total es aproximado.
            </p>
          ) : null}
        </Card>

        {/* Reparto del gasto */}
        <Card radius="blob" padding="lg" className="flex flex-col gap-5">
          <SectionHeading title={`En qué se va ${monthName(today)}`} href={routes.transactions} linkLabel="Ver detalle" />
          {donutSegments.length > 0 ? (
            <div className="flex flex-col items-center gap-5 sm:max-xl:flex-row sm:max-xl:items-center">
              <div className="shrink-0">
                <CategoryDonut segments={donutSegments} totalCents={cashflow.expenseCents} currency={currency} />
              </div>
              <ul className="flex w-full min-w-0 flex-col gap-2.5">
                {topCategories.map((item) => {
                  const category = findCategory(item.categoryId, categories, "expense");
                  return (
                    <li key={item.categoryId}>
                      <Link
                        href={`${routes.transactions}?categoria=${encodeURIComponent(item.categoryId)}`}
                        className="group flex items-center gap-3 rounded-btn py-1 transition-colors"
                      >
                        <IconTile
                          icon={<CategoryIcon name={category.icon} className="size-4" />}
                          color={category.color}
                          size="sm"
                        />
                        <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-fg group-hover:text-brand-fg">
                          {category.name}
                        </span>
                        <span className="tabular text-sm text-fg-subtle">{Math.round(item.share * 100)} %</span>
                        <span className="money shrink-0 text-right text-[15px] font-bold text-fg">
                          {formatMoney(item.totalCents, currency, { trimZeros: true })}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <InlineEmpty
              text="Sin gastos este mes. Escanea un ticket y aparecerá aquí clasificado."
              href={routes.scan}
              cta="Escanear ticket"
            />
          )}
        </Card>

        {/* Últimos movimientos */}
        <Card radius="blob" padding="none" className="flex flex-col overflow-hidden">
          <div className="px-6 pt-6">
            <SectionHeading title="Últimos movimientos" href={routes.transactions} linkLabel="Ver todos" />
          </div>
          {recent.length > 0 ? (
            <ul className="mt-2 flex flex-col divide-y divide-line pb-2">
              {recent.map((tx) => (
                <li key={tx.id}>
                  <TransactionRow
                    transaction={toTransactionDTO(tx)}
                    category={findCategory(tx.categoryId, categories, tx.kind)}
                    href={`${routes.transactions}?editar=${encodeURIComponent(tx.id)}`}
                    showDate
                    className="px-6"
                  />
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-6 pt-4">
              <InlineEmpty
                text="Todavía no has apuntado nada."
                href={`${routes.transactions}?nuevo=gasto`}
                cta="Añadir un gasto"
              />
            </div>
          )}
        </Card>

        {/* Inversiones */}
        <Card radius="blob" padding="lg" className="flex flex-col gap-4">
          <SectionHeading title="Tus inversiones" href={routes.investments} linkLabel="Ver cartera" />
          {topPositions.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {topPositions.map((position) => (
                <li key={position.assetId}>
                  <Link
                    href={`${routes.investments}/${encodeURIComponent(position.assetId)}`}
                    className="group flex min-h-[56px] items-center gap-3 rounded-btn py-1.5"
                  >
                    {/* Logo con referrerPolicy="no-referrer" y baldosa de respaldo si la imagen remota falla. */}
                    <AssetLogo logoUrl={position.logoUrl} kind={position.kind} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-fg group-hover:text-brand-fg">
                        {position.name}
                      </span>
                      <span className="block font-mono text-xs uppercase text-fg-subtle">{position.symbol}</span>
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <span className="money text-[15px] font-bold text-fg">
                        {formatMoney(position.valueCents, currency)}
                      </span>
                      <Delta ratio={position.pnlRatio} size="sm" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : portfolioFailed ? (
            <InlineEmpty
              text="No hemos podido cargar tus inversiones ahora mismo. Vuelve a intentarlo en un momento."
              href={routes.investments}
              cta="Abrir inversiones"
            />
          ) : (
            <InlineEmpty
              text={`Apunta cuánto invertiste y cuándo: ${site.name} te dice cuánto vale hoy.`}
              href={`${routes.investments}?nueva=1`}
              cta="Añadir inversión"
            />
          )}
        </Card>

        {/* Presupuestos */}
        {budgetsAtRisk.length > 0 ? (
          <Card radius="blob" padding="lg" className="flex flex-col gap-4 xl:col-span-2">
            <SectionHeading title="Presupuestos del mes" href={BUDGETS_PATH} linkLabel="Gestionar" />
            <ul className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
              {budgetsAtRisk.map(({ budget, category, spentCents, limitCents, ratio }) => (
                <li key={budget.id} className="flex flex-col gap-2">
                  <div className="flex items-center gap-2.5">
                    <IconTile
                      icon={<CategoryIcon name={category.icon} className="size-4" />}
                      color={category.color}
                      size="sm"
                    />
                    <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-fg">{category.name}</span>
                    <span className="tabular text-sm text-fg-muted">
                      {formatMoney(spentCents, currency, { trimZeros: true })} de{" "}
                      {formatMoney(limitCents, currency, { trimZeros: true })}
                    </span>
                  </div>
                  <ProgressBar value={ratio} autoTone ariaLabel={`Presupuesto de ${category.name}`} />
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>

      {/* Links de interés: siempre al final */}
      <section aria-labelledby="links-interes" className="flex flex-col gap-3">
        <SectionHeading title="Links de interés" href={routes.links} linkLabel="Ver todos" id="links-interes" />
        <LinksGrid links={INTEREST_LINKS} compact className="xl:grid-cols-4" />
      </section>
    </div>
  );
}

interface ToolTile {
  href: string;
  icon: React.ReactNode;
  color: string;
  title: string;
  text: string;
}

function SectionHeading({ title, href, linkLabel, id }: { title: string; href: string; linkLabel: string; id?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 id={id} className="text-xl font-bold first-letter:uppercase">
        {title}
      </h2>
      <Link
        href={href}
        className="group inline-flex min-h-11 shrink-0 items-center gap-0.5 text-sm font-semibold text-brand-fg"
      >
        {linkLabel}
        <ChevronRight className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" />
      </Link>
    </div>
  );
}

function QuickLink({
  href,
  icon,
  label,
  primary = false,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  primary?: boolean;
}) {
  return (
    <Link
      href={href}
      className={
        primary
          ? "bg-brand-gradient inline-flex h-11 shrink-0 items-center gap-2 rounded-pill px-4 font-display text-sm font-bold text-white shadow-glow transition-transform duration-200 active:scale-95"
          : "inline-flex h-11 shrink-0 items-center gap-2 rounded-pill border border-line bg-surface px-4 font-display text-sm font-semibold text-fg shadow-e1 transition-[transform,border-color] duration-200 hover:border-brand-500/40 active:scale-95"
      }
    >
      {icon}
      {label}
    </Link>
  );
}

function InlineEmpty({ text, href, cta }: { text: string; href: string; cta: string }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-card bg-surface-sunken p-5">
      <p className="text-[15px] text-fg-muted">{text}</p>
      <Link href={href} className={buttonClasses({ variant: "soft", size: "sm" })}>
        {cta}
      </Link>
    </div>
  );
}

/** Bienvenida para cuentas recién creadas: tres caminos reales para empezar. */
function FirstSteps() {
  const steps = [
    {
      href: routes.scan,
      icon: <ScanLine className="size-5" />,
      color: "var(--brand-500)",
      title: "Escanea tu primer ticket",
      text: "Haz una foto y el gasto se rellena solo.",
    },
    {
      href: `${routes.investments}?nueva=1`,
      icon: <PiggyBank className="size-5" />,
      color: "var(--info)",
      title: "Apunta una inversión",
      text: "Dinos cuánto pusiste y cuándo; verás lo que vale hoy.",
    },
    {
      href: `${routes.wallets}?nueva=1`,
      icon: <Wallet className="size-5" />,
      color: "var(--warning)",
      title: "Conecta una wallet",
      text: "Solo con tu dirección pública, en modo lectura.",
    },
  ];
  return (
    <section aria-labelledby="primeros-pasos" className="flex flex-col gap-3">
      <h2 id="primeros-pasos" className="text-xl font-bold">
        Por dónde empezar
      </h2>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {steps.map((step) => (
          <li key={step.href}>
            <Link href={step.href} className="block h-full">
              <Card interactive padding="md" className="flex h-full items-start gap-3">
                <IconTile icon={step.icon} color={step.color} />
                <span className="min-w-0">
                  <span className="block font-display text-base font-bold text-fg">{step.title}</span>
                  <span className="block text-sm text-fg-muted">{step.text}</span>
                </span>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
