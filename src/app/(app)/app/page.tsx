import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { ArrowDownLeft, ArrowUpRight, Building2, CalendarClock, ChevronRight, Landmark, Layers, Link2, ScanLine, Target, TrendingUp, Users, Wallet } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { colorAt } from "@/components/charts";
import { Card, Delta, IconTile, ProgressBar, buttonClasses } from "@/components/ui";
import { CashflowBars, CategoryDonut } from "@/features/dashboard/charts";
import { DailyCard } from "@/features/daily/components/daily-card";
import { requestTimeZone } from "@/features/daily/server/time-zone";
import { DashboardHero, type HeroCell } from "@/features/dashboard/hero";
import { HomePager } from "@/features/dashboard/home-pager";
import { startDashboardMovements } from "@/features/dashboard/movements";
import { NetWorthPanel } from "@/features/dashboard/net-worth-panel";
import { getWealth } from "@/features/dashboard/wealth";
import { WealthBreakdown, hasBreakdown } from "@/features/dashboard/wealth-breakdown";
import { SharedAccountsList } from "@/features/accounts/components/shared-accounts-list";
import { toAccountOption } from "@/features/accounts/calc";
import type { AccountsOverview } from "@/features/accounts/service";
import { listSharedAccounts } from "@/features/accounts/sharing";
import { goalInBrief } from "@/features/goals/text";
import { AssetLogo } from "@/features/investments/components/bits";
import { INTEREST_LINKS } from "@/features/links/catalog";
import { LinksGrid } from "@/features/links/components/links-grid";
import { ShareTile } from "@/features/links/components/share-tile";
import { getSlotView } from "@/features/links/server";
import { MonthReviewLink } from "@/features/month-review/components/review-link";
import { monthToInvite } from "@/features/month-review/months";
import { listProperties } from "@/features/property/service";
import { isIncome, nextCharge } from "@/features/recurring/calc";
import { listRecurring, recurringTotals as sumRecurring } from "@/features/recurring/service";
import { FirstSteps } from "@/features/onboarding/components/first-steps";
import { AskName } from "@/features/profile/components/ask-name";
import { CurrencyPicker } from "@/features/settings/currency-picker";
import { guideStatus, type GuideSteps } from "@/features/onboarding/guide";
import { pendingClaims, summarizeSplits } from "@/features/splits/calc";
import { listSplits } from "@/features/splits/service";
import { tables } from "@/lib/db";
import { getPortfolioSummary } from "@/features/investments/service";
import type { PortfolioSummary } from "@/features/investments/types";
import { TransactionRow } from "@/features/transactions/components";
import { createFxConverter } from "@/features/transactions/queries";
import { BUDGETS_PATH } from "@/features/transactions/paths";
import { toTransactionDTO } from "@/features/transactions/types";
import { STALE_AFTER_MS, getWalletsSummary, syncStaleWallets } from "@/features/wallets/service";
import type { WalletsSummary } from "@/features/wallets/types";
import { DEFAULT_CATEGORIES, categoryName, findCategory } from "@/lib/categories";
import { formatDate, parseISODate, todayISO } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { COLLECTION_ENABLED, DAILY_ENABLED, routes, site } from "@/lib/site";
import { describeError } from "@/server/api";
import { getI18n, withLang } from "@/server/i18n";
import { getSession, requireUser } from "@/server/session";
import { getUserSettings, updateUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Inicio", "Home") };
}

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

function monthName(iso: string, locale: string, withYear = false): string {
  return new Intl.DateTimeFormat(locale, withYear ? { month: "long", year: "numeric" } : { month: "long" }).format(
    parseISODate(iso),
  );
}

export default async function DashboardPage() {
  const user = await requireUser();
  // Los movimientos, categorías y presupuestos se cargan UNA vez (3 órdenes), en paralelo con
  // los ajustes, y todos los bloques del panel calculan a partir de ahí.
  const movementBlocks = startDashboardMovements(user.id);
  const { t, locale, lang } = await getI18n();
  const settings = await getUserSettings(user.id);
  const currency = settings.baseCurrency;
  const today = todayISO();
  const m = movementBlocks(currency, today);

  const [cashflow, breakdown, monthly, categories, recent, totalCount, budgets, portfolioOrNull, walletsOrNull, accountsOrNull, sharedAccounts, recurringOrNull, propertiesOrNull, splits, linkSlot, cardCount, hasExpense, daily, session, nearestGoal] = await Promise.all([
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
    safe(listSharedAccounts(user.id), []),
    safe(listRecurring(user.id), null),
    safe(listProperties(user.id), null),
    safe(listSplits(user.id), []),
    safe(getSlotView(user.id), null),
    COLLECTION_ENABLED ? safe(tables.cards.count(user.id), 0) : 0,
    safe(m.hasExpense, false),
    DAILY_ENABLED ? safe(requestTimeZone().then(m.daily), null) : null,
    getSession(),
    safe(m.nearestGoal(), null),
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
  const recurring = recurringOrNull ?? [];
  const properties = propertiesOrNull ?? [];
  const wealth = recurringOrNull && propertiesOrNull ? await safe(getWealth({ properties, recurring, accounts, currency, today }), null) : null;
  const hasProperties = properties.length > 0;
  // Con las de otras personas de las que suma su parte.
  const accountCount = accounts.length + (accountsOrNull?.joined.length ?? 0);
  const hasAccounts = accountCount > 0;
  const hasAssets = hasInvestments || hasWallets;
  const hasWealth = hasAssets || hasAccounts || hasProperties;
  const loadFailed = portfolioFailed || walletsFailed || accountsFailed || wealth === null;

  // ── Primeros pasos ──────────────────────────────────────────────────────────
  const steps: GuideSteps = { expense: hasExpense, investment: hasInvestments, wallet: hasWallets };
  const guide = guideStatus({
    done: settings.onboardingDone,
    accountCreatedAt: session ? new Date(session.user.createdAt).getTime() : 0,
    empty: totalCount === 0 && !hasWealth && recurring.length === 0 && splits.length === 0 && cardCount === 0 && !nearestGoal,
    loadFailed,
    steps,
  });
  // Terminada: se guarda una sola vez, para que no vuelva si más adelante borra algo.
  if (guide === "completed") {
    after(() => updateUserSettings(user.id, { onboardingDone: true }).then(() => undefined, () => undefined));
  }
  /** Cuenta vacía: el inicio se queda con la guía, sin cifras a cero ni otros botones que compitan. */
  const starting = guide === "start";

  // ── Cifra principal ─────────────────────────────────────────────────────────
  const debtsCents = (wealth?.mortgagesCents ?? 0) + (wealth?.loansCents ?? 0);
  const isNetWorth = hasProperties || (hasWealth && debtsCents > 0);
  const cells: HeroCell[] = hasWealth
    ? [
        ...(hasAccounts ? [{ label: t("Cuentas", "Accounts"), cents: accountsTotalCents, href: routes.accounts }] : []),
        // Con cuentas, inversiones y carteras solo salen si hay algo en ellas.
        ...(hasInvestments || !hasAccounts ? [{ label: t("Inversiones", "Investments"), cents: portfolio.valueCents, href: routes.investments }] : []),
        ...(hasWallets || !hasAccounts ? [{ label: t("Carteras", "Wallets"), cents: wallets.totalCents, href: routes.wallets }] : []),
        ...(hasProperties && wealth ? [{ label: t("Inmuebles", "Property"), cents: wealth.propertiesCents, href: routes.properties }] : []),
        ...(debtsCents > 0 ? [{ label: t("Deudas", "Debts"), cents: -debtsCents, href: hasProperties ? routes.properties : routes.recurring }] : []),
        // Corto: «Balance de septiembre» no cabe en la celda de un móvil.
        { label: t("Balance del mes", "This month"), cents: cashflow.netCents, href: routes.transactions, signed: true },
      ]
    : [
        { label: t("Ingresos", "Income"), cents: cashflow.incomeCents, href: `${routes.transactions}?tipo=ingresos` },
        { label: t("Gastos", "Expenses"), cents: cashflow.expenseCents, href: `${routes.transactions}?tipo=gastos` },
      ];

  const totalCents = portfolio.valueCents + wallets.totalCents + accountsTotalCents + (wealth?.netCents ?? 0);
  // Sin todas las partes no hay curva: un hueco parecería una pérdida.
  const accountsHistory =
    hasWealth && accountsOrNull && !loadFailed
      ? await safe(m.accountsHistory(accountsOrNull, [...portfolio.positions.map((p) => p.firstDate), ...(wealth?.firstDates ?? [])]), null)
      : null;
  const estateHistory = accountsHistory && wealth && isNetWorth ? await wealth.history(accountsHistory.map((p) => p.date)) : undefined;

  // Un saldo de wallet leído hace un rato no es un fallo: se refresca en segundo plano para la próxima visita.
  const walletsNeedAttention = hasWallets && (wallets.needsAttention ?? wallets.stale);
  if (hasWallets && wallets.stale && !walletsNeedAttention) {
    after(() => withLang(lang, () => syncStaleWallets(user.id, STALE_AFTER_MS)).then(() => undefined, () => undefined));
  }
  const pricesStale = (hasInvestments && portfolio.stale) || walletsNeedAttention;
  const heroNote =
    loadFailed
      ? hasWealth
        ? t("No hemos podido cargar todas tus cuentas, inversiones y carteras: el total puede estar incompleto.", "We couldn't load all your accounts, investments and wallets, so the total may be incomplete.")
        : t("No hemos podido cargar tus cuentas, inversiones y carteras ahora mismo.", "We couldn't load your accounts, investments and wallets just now.")
      : hasWealth
        ? accountsOrNull?.approximate
          ? t("Tienes cuentas en otra moneda sin tipo de cambio disponible: el total es aproximado.", "Some accounts are in a currency with no exchange rate available, so the total is approximate.")
          : wealth?.approximate
            ? t("Tienes inmuebles o deudas en otra moneda sin tipo de cambio disponible: el total es aproximado.", "Some properties or debts are in a currency with no exchange rate available, so the total is approximate.")
            : pricesStale
              ? t("Algún precio no se ha podido actualizar; se muestra el último conocido.", "Some prices couldn't be updated, so we're showing the last known ones.")
              : undefined
        : cashflow.count === 0
          ? t("Aún no hay movimientos este mes.", "No transactions yet this month.")
          : undefined;

  const topCategories = breakdown.slice(0, 5);
  const otherCents = breakdown.slice(5).reduce((sum, item) => sum + item.totalCents, 0);
  const donutSegments = [
    ...topCategories.map((item, i) => {
      const category = findCategory(item.categoryId, categories, "expense");
      return { id: item.categoryId, label: categoryName(category, lang), value: item.totalCents, color: category.color || colorAt(i) };
    }),
    ...(otherCents > 0 ? [{ id: "resto", label: t("Resto", "Other"), value: otherCents, color: "var(--line-strong)" }] : []),
  ];

  const monthsForChart = monthly.map((m) => ({
    label: new Intl.DateTimeFormat(locale, { month: "short" }).format(parseISODate(`${m.month}-01`)).replace(".", ""),
    incomeCents: m.incomeCents,
    expenseCents: m.expenseCents,
  }));
  const finishedMonth = monthToInvite(monthly, today);
  const hasHistory = monthly.some((m) => m.incomeCents > 0 || m.expenseCents > 0);

  const topPositions = [...portfolio.positions].sort((a, b) => b.valueCents - a.valueCents).slice(0, 4);
  const budgetsAtRisk = [...budgets].sort((a, b) => b.ratio - a.ratio).slice(0, 3);

  // Herramientas: resumen de una línea cada una (la colección solo cuenta cartas; los cambios de moneda se piden solo si hay más de una).
  const fx = createFxConverter(currency);
  const [recurringTotals, splitTotals] = await Promise.all([sumRecurring(recurring, today, fx), summarizeSplits(splits, fx.convert)]);
  const recurringExpenses = recurring.filter((r) => !isIncome(r));
  const splitClaims = pendingClaims(splits);
  const nextRecurring = recurringExpenses
    .map((r) => ({ r, date: nextCharge(r, today) }))
    .filter((x): x is { r: (typeof recurring)[number]; date: string } => x.date !== null)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const tools: ToolTile[] = [
    {
      href: routes.accounts,
      icon: <Landmark className="size-5" />,
      color: "var(--warning)",
      title: t("Cuentas", "Accounts"),
      text: hasAccounts
        ? `${accountCount} ${accountCount === 1 ? t("cuenta", "account") : t("cuentas", "accounts")} · ${formatMoney(accountsTotalCents, currency, { locale, trimZeros: true })}`
        : t("Banco, ahorro, efectivo… cada una con su saldo", "Bank, savings, cash… each with its own balance"),
    },
    {
      href: routes.goals,
      icon: <Target className="size-5" />,
      color: "var(--brand-fg)",
      title: t("Objetivos", "Goals"),
      text: nearestGoal ? goalInBrief(nearestGoal, { t, locale }) : t("Un viaje, un coche, un colchón… con cifra y fecha", "A trip, a car, a safety net… with a figure and a date"),
      progress: nearestGoal?.progress?.percent,
    },
    {
      href: routes.properties,
      icon: <Building2 className="size-5" />,
      color: "var(--brand-fg)",
      title: t("Inmuebles", "Property"),
      text: hasProperties
        ? `${properties.length} ${properties.length === 1 ? t("inmueble", "property") : t("inmuebles", "properties")}${wealth ? ` · ${formatMoney(wealth.propertiesCents, currency, { locale, trimZeros: true })}` : ""}`
        : t("Lo que vale tu casa y lo que te queda de hipoteca", "What your home is worth and what's left on the mortgage"),
    },
    {
      href: routes.recurring,
      icon: <CalendarClock className="size-5" />,
      color: "var(--info)",
      title: t("Gastos recurrentes", "Recurring payments"),
      text: recurringExpenses.length
        ? `${formatMoney(recurringTotals.monthlyCents, currency, { locale, trimZeros: true })} ${t("al mes", "a month")}${nextRecurring ? ` · ${t("próximo", "next")}: ${nextRecurring.r.name}, ${formatDate(nextRecurring.date, "day-month", locale)}` : ""}`
        : t("Hipoteca, seguros, suscripciones…", "Mortgage, insurance, subscriptions…"),
    },
    {
      href: routes.splits,
      icon: <Users className="size-5" />,
      color: "var(--success)",
      title: t("Dividir gastos", "Split bills"),
      text: splitClaims > 0
        ? t(`${splitClaims} ${splitClaims === 1 ? "pago" : "pagos"} por confirmar`, `${splitClaims} ${splitClaims === 1 ? "payment" : "payments"} to confirm`)
        : splitTotals.owedCents > 0 ? `${t("Te deben", "You're owed")} ${formatMoney(splitTotals.owedCents, currency, { locale, trimZeros: true })}` : t("Reparte una cena y marca quién ha pagado", "Split a dinner and tick off who has paid"),
    },
    ...(COLLECTION_ENABLED
      ? [
          {
            href: routes.collection,
            icon: <Layers className="size-5" />,
            color: "var(--warning)",
            title: t("Mi colección", "My collection"),
            text: cardCount ? `${cardCount} ${cardCount === 1 ? t("carta distinta", "unique card") : t("cartas distintas", "unique cards")} · ${t("ver valor", "see value")}` : t("Tus cartas de Pokémon con su precio", "Your Pokémon cards with their prices"),
          },
        ]
      : []),
    {
      href: routes.links,
      icon: <Link2 className="size-5" />,
      color: "var(--brand-fg)",
      title: t("Links de interés", "Useful links"),
      text: t("Bancos, brókers y carteras, explicados", "Banks, brokers and wallets, explained"),
    },
  ];

  const wealthDetail =
    wealth && hasBreakdown(wealth) ? (
      <WealthBreakdown
        wealth={wealth}
        accountsCents={accountsTotalCents}
        investmentsCents={portfolio.valueCents}
        walletsCents={wallets.totalCents}
        currency={currency}
        lang={lang}
      />
    ) : null;

  const netWorthView = (
    <div className="flex flex-col gap-5 pt-1">
      <NetWorthPanel
        totalCents={totalCents}
        walletsCents={wallets.totalCents}
        currency={currency}
        today={today}
        accountsHistory={accountsHistory}
        estateHistory={estateHistory}
        breakdown={wealthDetail}
        hasInvestments={hasInvestments}
        live={hasAssets && !pricesStale && !loadFailed}
        note={hasWealth || loadFailed ? heroNote : undefined}
      />
      {!hasWealth && !loadFailed ? (
        <InlineEmpty
          text={t("Añade una cuenta, una inversión o una cartera y aquí verás cómo evoluciona todo tu dinero.", "Add an account, an investment or a wallet and you'll see how all your money changes over time here.")}
          href={routes.accounts}
          cta={t("Añadir una cuenta", "Add an account")}
        />
      ) : null}

      {donutSegments.length > 0 ? (
        <Link href={routes.transactions} className="block">
          <Card interactive padding="md" className="flex items-center gap-4">
            <span className="pointer-events-none shrink-0">
              <CategoryDonut segments={donutSegments} totalCents={cashflow.expenseCents} currency={currency} compact />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-fg-muted">{t(`Gastos de ${monthName(today, locale)}`, `${monthName(today, locale)} expenses`)}</span>
              <span className="money block text-xl font-bold text-fg [overflow-wrap:anywhere]">
                {formatMoney(cashflow.expenseCents, currency, { locale, trimZeros: true })}
              </span>
              <span className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1">
                {donutSegments.map((s) => (
                  <span key={s.id} className="flex min-w-0 items-center gap-1.5 text-xs text-fg-muted">
                    <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: s.color }} />
                    <span className="truncate">{s.label}</span>
                  </span>
                ))}
              </span>
            </span>
          </Card>
        </Link>
      ) : null}

      {recent.length > 0 || topPositions.length > 0 ? (
        <Card padding="none" className="overflow-hidden">
          <ul className="flex flex-col divide-y divide-line">
            {recent.slice(0, 3).map((tx) => (
              <li key={tx.id}>
                <TransactionRow
                  transaction={toTransactionDTO(tx)}
                  category={findCategory(tx.categoryId, categories, tx.kind)}
                  href={`${routes.transactions}?editar=${encodeURIComponent(tx.id)}`}
                  showDate
                  lang={lang}
                />
              </li>
            ))}
            {topPositions.slice(0, 2).map((position) => (
              <li key={position.assetId}>
                <Link
                  href={`${routes.investments}/${encodeURIComponent(position.assetId)}`}
                  className="flex min-h-[64px] items-center gap-3 px-4 py-2.5 transition-colors active:bg-surface-sunken"
                >
                  <AssetLogo logoUrl={position.logoUrl} kind={position.kind} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-fg">{position.name}</span>
                    <span className="money mt-0.5 block text-sm text-fg-muted">{formatMoney(position.valueCents, currency, { locale })}</span>
                  </span>
                  <Delta ratio={position.pnlRatio} size="sm" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );

  const homeView = (
    <div className="flex flex-col gap-6 lg:gap-8">
      <header className="flex flex-col gap-0.5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="min-w-0 text-[28px] font-extrabold leading-tight break-words sm:text-4xl">
            {firstName ? `${t("Hola", "Hi")}, ${firstName}` : t("Hola", "Hi")}
          </h1>
          <CurrencyPicker baseCurrency={currency} />
        </div>
        <p className="text-fg-muted first-letter:uppercase">{formatDate(today, "long", locale)}</p>
      </header>

      {firstName ? null : <AskName />}

      {guide === "start" || guide === "progress" ? <FirstSteps view={guide} steps={steps} /> : null}

      {starting || !daily ? null : <DailyCard view={daily} categories={categories} accounts={accounts.map(toAccountOption)} currency={currency} name={user.name} />}

      {starting ? null : (
        <>
          <DashboardHero
            label={
              isNetWorth
                ? t("Tu patrimonio neto, hoy", "Your net worth, today")
                : hasAccounts
                  ? t("Todo tu dinero, hoy", "All your money, today")
                  : hasWealth
                    ? t("Inversiones y carteras, a precio de hoy", "Investments and wallets, at today's prices")
                    : t(`Balance de ${monthName(today, locale, true)}`, `${monthName(today, locale, true)} balance`)
            }
            valueCents={hasWealth ? totalCents : cashflow.netCents}
            currency={currency}
            deltaRatio={hasInvestments ? portfolio.pnlRatio : null}
            deltaCents={hasInvestments ? portfolio.pnlCents : null}
            deltaCaption={hasInvestments ? (hasAccounts || isNetWorth ? t("en tus inversiones", "on your investments") : t("desde que invertiste", "since you invested")) : undefined}
            note={heroNote}
            cells={cells}
            calm={!hasWealth && cashflow.netCents < 0}
          />
          {wealthDetail}

          {/* Accesos rápidos */}
          <nav data-no-swipe aria-label={t("Acciones rápidas", "Quick actions")} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <QuickLink href={routes.scan} icon={<ScanLine className="size-[18px]" />} label={t("Escanear ticket", "Scan receipt")} primary />
            <QuickLink
              href={`${routes.transactions}?nuevo=gasto`}
              icon={<ArrowUpRight className="size-[18px]" />}
              label={t("Gasto", "Expense")}
            />
            <QuickLink
              href={`${routes.transactions}?nuevo=ingreso`}
              icon={<ArrowDownLeft className="size-[18px]" />}
              label={t("Ingreso", "Income")}
            />
            <QuickLink
              href={`${routes.investments}?nueva=1`}
              icon={<TrendingUp className="size-[18px]" />}
              label={t("Inversión", "Investment")}
            />
            <QuickLink href={`${routes.wallets}?nueva=1`} icon={<Wallet className="size-[18px]" />} label="Wallet" />
          </nav>

          {finishedMonth ? <MonthReviewLink month={finishedMonth} isNew /> : null}
        </>
      )}

      <SharedAccountsList accounts={sharedAccounts} />

      {/* Herramientas: arriba, porque en móvil no tienen pestaña propia en la barra inferior. */}
      <section aria-labelledby="herramientas" className="flex flex-col gap-3">
        <h2 id="herramientas" className="text-xl font-bold">
          {t("Herramientas", "Tools")}
        </h2>
        <ul className="grid grid-cols-2 gap-3 xl:grid-cols-3">
          {tools.map((tool) => (
            <li key={tool.href} className="min-w-0">
              <Link href={tool.href} className="block h-full">
                <Card interactive padding="md" className="flex h-full flex-col gap-3 sm:flex-row sm:items-start">
                  <IconTile icon={tool.icon} color={tool.color} />
                  <div className="min-w-0 sm:flex-1">
                    <span className="block font-display text-base font-bold leading-tight text-fg">{tool.title}</span>
                    <span className="mt-0.5 line-clamp-2 text-sm text-fg-muted">{tool.text}</span>
                    {tool.progress === undefined ? null : <ProgressBar value={tool.progress / 100} size="sm" tone={tool.progress >= 100 ? "success" : "brand"} ariaLabel={tool.title} className="mt-2" />}
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* min-w-0 en cada tarjeta: sin él, el ancho medido de los gráficos impide que la columna encoja.
          Dos columnas desde xl: entre 1024 y 1280 px, con el lateral, cada tarjeta se quedaba en ~330 px
          y los importes se partían en dos líneas. */}
      {starting ? null : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2 xl:gap-6 [&>*]:min-w-0">
          {/* Ingresos y gastos */}
          <Card radius="blob" padding="lg" className="flex flex-col gap-5">
            <SectionHeading title={t("Ingresos y gastos", "Income and expenses")} href={routes.transactions} linkLabel={t("Ver movimientos", "View transactions")} />
            {/* min-w-0 + overflow-wrap: "12.345,67 €" no tiene espacios partibles y a 360 px desbordaba la tarjeta. */}
            <dl className="grid grid-cols-2 gap-3">
              <div className="min-w-0 rounded-card bg-surface-sunken p-3 min-[360px]:p-4">
                <dt className="text-sm text-fg-muted">{t(`Ingresos de ${monthName(today, locale)}`, `${monthName(today, locale)} income`)}</dt>
                <dd className="money mt-1 text-[clamp(1rem,5vw,1.25rem)] font-bold text-income [overflow-wrap:anywhere] sm:text-2xl">
                  {formatMoney(cashflow.incomeCents, currency, { locale, trimZeros: true })}
                </dd>
              </div>
              <div className="min-w-0 rounded-card bg-surface-sunken p-3 min-[360px]:p-4">
                <dt className="text-sm text-fg-muted">{t(`Gastos de ${monthName(today, locale)}`, `${monthName(today, locale)} expenses`)}</dt>
                <dd className="money mt-1 text-[clamp(1rem,5vw,1.25rem)] font-bold text-expense [overflow-wrap:anywhere] sm:text-2xl">
                  {formatMoney(cashflow.expenseCents, currency, { locale, trimZeros: true })}
                </dd>
              </div>
            </dl>
            {hasHistory ? (
              <CashflowBars months={monthsForChart} currency={currency} />
            ) : (
              <InlineEmpty
                text={t("Cuando apuntes ingresos y gastos, aquí verás cómo evoluciona cada mes.", "Once you add income and expenses, you'll see how each month compares here.")}
                href={`${routes.transactions}?nuevo=gasto`}
                cta={t("Añadir el primero", "Add your first")}
              />
            )}
            {cashflow.approximate ? (
              <p className="text-xs text-fg-subtle">
                {t("Hay movimientos en otra moneda sin tipo de cambio disponible: el total es aproximado.", "Some transactions are in a currency with no exchange rate available, so the total is approximate.")}
              </p>
            ) : null}
          </Card>

          {/* Reparto del gasto */}
          <Card radius="blob" padding="lg" className="flex flex-col gap-5">
            <SectionHeading title={t(`En qué se va ${monthName(today, locale)}`, `Your ${monthName(today, locale)} spending`)} href={routes.transactions} linkLabel={t("Ver detalle", "View details")} />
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
                            {categoryName(category, lang)}
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="money block text-[15px] font-bold leading-tight text-fg">
                              {formatMoney(item.totalCents, currency, { locale, trimZeros: true })}
                            </span>
                            <span className="money block text-xs text-fg-subtle">{t(`${Math.round(item.share * 100)} %`, `${Math.round(item.share * 100)}%`)}</span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <InlineEmpty
                text={t("Sin gastos este mes. Escanea un ticket y aparecerá aquí clasificado.", "No expenses this month. Scan a receipt and it will show up here, sorted by category.")}
                href={routes.scan}
                cta={t("Escanear ticket", "Scan receipt")}
              />
            )}
          </Card>

          {/* Últimos movimientos */}
          <Card radius="blob" padding="none" className="flex flex-col overflow-hidden">
            <div className="px-6 pt-6 sm:px-8 sm:pt-8">
              <SectionHeading title={t("Últimos movimientos", "Latest transactions")} href={routes.transactions} linkLabel={t("Ver todos", "View all")} />
            </div>
            {recent.length > 0 ? (
              <ul className="mt-2 flex flex-col divide-y divide-line pb-2 sm:pb-4">
                {recent.map((tx) => (
                  <li key={tx.id}>
                    <TransactionRow
                      transaction={toTransactionDTO(tx)}
                      category={findCategory(tx.categoryId, categories, tx.kind)}
                      href={`${routes.transactions}?editar=${encodeURIComponent(tx.id)}`}
                      showDate
                      lang={lang}
                      className="px-6! sm:px-8!"
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <div className="p-6 pt-4 sm:px-8 sm:pb-8">
                <InlineEmpty
                  text={t("Todavía no has apuntado nada.", "You haven't added anything yet.")}
                  href={`${routes.transactions}?nuevo=gasto`}
                  cta={t("Añadir un gasto", "Add an expense")}
                />
              </div>
            )}
          </Card>

          {/* Inversiones */}
          <Card radius="blob" padding="lg" className="flex flex-col gap-4">
            <SectionHeading title={t("Tus inversiones", "Your investments")} href={routes.investments} linkLabel={t("Ver cartera", "View portfolio")} />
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
                          {formatMoney(position.valueCents, currency, { locale })}
                        </span>
                        <Delta ratio={position.pnlRatio} size="sm" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : portfolioFailed ? (
              <InlineEmpty
                text={t("No hemos podido cargar tus inversiones ahora mismo. Vuelve a intentarlo en un momento.", "We couldn't load your investments just now. Try again in a moment.")}
                href={routes.investments}
                cta={t("Abrir inversiones", "Open investments")}
              />
            ) : (
              <InlineEmpty
                text={t(
                  `Apunta cuánto invertiste y cuándo: ${site.name} te dice cuánto vale hoy.`,
                  `Enter how much you invested and when, and ${site.name} tells you what it's worth today.`,
                )}
                href={`${routes.investments}?nueva=1`}
                cta={t("Añadir inversión", "Add investment")}
              />
            )}
          </Card>

          {/* Presupuestos */}
          {budgetsAtRisk.length > 0 ? (
            <Card radius="blob" padding="lg" className="flex flex-col gap-4 xl:col-span-2">
              <SectionHeading title={t("Presupuestos del mes", "This month's budgets")} href={BUDGETS_PATH} linkLabel={t("Gestionar", "Manage")} />
              <ul className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                {budgetsAtRisk.map(({ budget, category, spentCents, limitCents, ratio }) => (
                  <li key={budget.id} className="flex flex-col gap-2">
                    <div className="flex items-center gap-2.5">
                      <IconTile
                        icon={<CategoryIcon name={category.icon} className="size-4" />}
                        color={category.color}
                        size="sm"
                      />
                      <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-fg">{categoryName(category, lang)}</span>
                      <span className="tabular text-sm text-fg-muted">
                        {formatMoney(spentCents, currency, { locale, trimZeros: true })} {t("de", "of")}{" "}
                        {formatMoney(limitCents, currency, { locale, trimZeros: true })}
                      </span>
                    </div>
                    <ProgressBar value={ratio} autoTone ariaLabel={t(`Presupuesto de ${categoryName(category, lang)}`, `${categoryName(category, lang)} budget`)} />
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      )}

      {/* Links de interés: siempre al final */}
      <section aria-labelledby="links-interes" className="flex flex-col gap-3">
        <SectionHeading title={t("Links de interés", "Useful links")} href={routes.links} linkLabel={t("Ver todos", "View all")} id="links-interes" />
        <LinksGrid links={INTEREST_LINKS} compact className="xl:grid-cols-3">
          <ShareTile slot={linkSlot} compact />
        </LinksGrid>
      </section>
    </div>
  );

  return starting ? homeView : <HomePager home={homeView} netWorth={netWorthView} />;
}

interface ToolTile {
  href: string;
  icon: React.ReactNode;
  color: string;
  title: string;
  text: string;
  /** Avance en tanto por ciento, si lo tiene. */
  progress?: number;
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
