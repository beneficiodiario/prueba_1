"use client";

import { Suspense, lazy, startTransition, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { SWRConfig } from "swr";
import { HostProvider, type AppHost } from "@/components/host/host";
import { I18nProvider } from "@/components/i18n/provider";
import { ReferralLink, useReferral } from "@/components/marketing/referral-link";
import { AppShell } from "@/components/shell/app-shell";
import { buttonClasses, toast } from "@/components/ui";
import { DEFAULT_FRAME } from "@/features/profile/catalog";
import { withReferral } from "@/features/profile/ui-logic";
import type { ISODate } from "@/lib/dates";
import { i18nFor, type I18n, type Lang } from "@/lib/i18n";
import { routes, site } from "@/lib/site";
import { HOME, fromHash, hasScreen, hashOf, isAppPath, screenAt, splitPath, type DemoLocation, type ScreenName } from "./location";
import HomeScreen from "./screens/home";
import type { ScreenProps, View } from "./screens/types";
import { createDemoStore, unavailable } from "./store";
import { demoTitle } from "./title";

/** Cada pantalla se baja cuando hace falta: al abrir la demo solo llega el inicio. */
const loaders = {
  transactions: () => import("./screens/transactions"),
  recurring: () => import("./screens/recurring"),
  agenda: () => import("./screens/agenda"),
  goals: () => import("./screens/goals"),
  accounts: () => import("./screens/accounts"),
  investments: () => import("./screens/investments"),
  properties: () => import("./screens/properties"),
  splits: () => import("./screens/splits"),
  wallets: () => import("./screens/wallets"),
} satisfies Record<Exclude<ScreenName, "home">, () => Promise<{ default: ComponentType<ScreenProps> }>>;

const SCREENS: Record<ScreenName, ComponentType<ScreenProps>> = {
  home: HomeScreen,
  transactions: lazy(loaders.transactions),
  recurring: lazy(loaders.recurring),
  agenda: lazy(loaders.agenda),
  goals: lazy(loaders.goals),
  accounts: lazy(loaders.accounts),
  investments: lazy(loaders.investments),
  properties: lazy(loaders.properties),
  splits: lazy(loaders.splits),
  wallets: lazy(loaders.wallets),
};

/** Con el inicio ya en pantalla se van trayendo las demás, para que al tocarlas salgan al momento. */
const PRELOAD_DELAY_MS = 2_000;

const nameOf = (screen: ScreenName, { t }: I18n): string =>
  ({
    home: t("Inicio", "Home"),
    transactions: t("Movimientos", "Transactions"),
    recurring: t("Recurrentes", "Recurring"),
    agenda: t("Agenda", "Calendar"),
    goals: t("Objetivos", "Goals"),
    accounts: t("Cuentas", "Accounts"),
    investments: t("Inversiones", "Investments"),
    properties: t("Inmuebles", "Property"),
    splits: t("Dividir gastos", "Split bills"),
    wallets: t("Carteras", "Wallets"),
  })[screen];

/** Dónde está la persona, según la almohadilla de la dirección. */
function useDemoLocation() {
  const [location, setLocation] = useState<DemoLocation>(HOME);
  const toTop = useRef(false);

  useEffect(() => {
    const follow = () => {
      const next = fromHash(window.location.hash);
      if (next) startTransition(() => setLocation((now) => (now.pathname === next.pathname && now.search === next.search ? now : next)));
    };
    follow();
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, []);

  // Al llegar la pantalla nueva, no al pulsar: la anterior sigue a la vista mientras se baja.
  useEffect(() => {
    if (!toTop.current) return;
    toTop.current = false;
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [location]);

  const go = useCallback((to: string, { replace, scroll }: { replace: boolean; scroll: boolean }) => {
    window.history[replace ? "replaceState" : "pushState"](null, "", hashOf(to));
    if (scroll) toTop.current = true;
    startTransition(() => setLocation(splitPath(to)));
  }, []);

  return { location, go };
}

/**
 * La aplicación con datos inventados y sin cuenta. Son sus mismas pantallas: lo que piden y lo que guardan
 * se resuelve en la memoria de la página (`store.ts`), así que no llega nada al servidor y al recargar
 * vuelve al principio.
 */
export function DemoApp({ today, lang: initialLang }: { today: ISODate; lang: Lang }) {
  const [store] = useState(() => createDemoStore(today, initialLang));
  const { state, lang } = useSyncExternalStore(store.subscribe, store.get, store.get);
  const { location, go } = useDemoLocation();
  const router = useRouter();
  const registerHref = withReferral(routes.register, useReferral());
  const view = useMemo<View>(() => ({ ...i18nFor(lang), today }), [lang, today]);
  const { t } = view;

  const host = useMemo<AppHost>(() => {
    const explain = () => void toast.info(unavailable(lang), { action: { label: t("Crear cuenta", "Create account"), onClick: () => router.push(registerHref) } });
    return {
      ...location,
      owns: isAppPath,
      href: hashOf,
      supports: hasScreen,
      navigate: (to, options) => (hasScreen(to) ? go(to, options) : explain()),
      action: store.action,
      allows(action) {
        const allowed = store.allows(action);
        if (!allowed) explain();
        return allowed;
      },
      read: store.read,
      unavailable: unavailable(lang),
    };
  }, [location, lang, t, go, router, registerHref, store]);

  const screen = screenAt(location.pathname) ?? { name: "home", id: null };
  const Current = SCREENS[screen.name];
  const name = nameOf(screen.name, view);
  const params = useMemo(() => new URLSearchParams(location.search), [location.search]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = screen.name === "home" ? demoTitle(t) : `${name} · ${t(`Demo de ${site.name}`, `${site.name} demo`)}`;
  }, [lang, name, screen.name, t]);

  useEffect(() => {
    const timer = window.setTimeout(() => Object.values(loaders).forEach((load) => void load().catch(() => {})), PRELOAD_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <I18nProvider lang={lang}>
      <HostProvider value={host}>
        <div style={{ "--notice-h": "3.25rem" } as CSSProperties}>
          <AppShell
            user={{ name: t("Cuenta de ejemplo", "Sample account"), email: "", image: null }}
            profile={{ frameId: DEFAULT_FRAME, avatarVersion: null }}
            notice={<DemoNotice i18n={view} pricesInvented={screen.name === "investments" || screen.name === "wallets"} />}
          >
            {/* Al cambiar de pantalla no se carga ninguna página: hay que decirlo a los lectores de pantalla. */}
            <p role="status" className="sr-only">
              {name}
            </p>
            {/* Caché propia: la de la aplicación usa las mismas claves con los datos de la persona. */}
            <SWRConfig key={lang} value={{ provider: () => new Map() }}>
              <Suspense fallback={null}>
                <Current state={state} view={view} id={screen.id} params={params} />
              </Suspense>
            </SWRConfig>
          </AppShell>
        </div>
      </HostProvider>
    </I18nProvider>
  );
}

/** Siempre a la vista: qué es esto y cómo pasar a lo propio. */
function DemoNotice({ i18n: { t }, pricesInvented }: { i18n: I18n; pricesInvented: boolean }) {
  return (
    <div role="note" className="flex h-(--notice-h) items-center justify-center gap-3 border-b border-warning/45 bg-surface px-4 lg:px-8">
      <FlaskConical aria-hidden className="size-5 shrink-0 text-warning-fg" />
      <p className="min-w-0 flex-1 text-sm leading-tight text-fg sm:flex-none">
        <span className="font-semibold">{pricesInvented ? t("Demo: los precios son inventados", "Demo: the prices are made up") : t("Demo con datos inventados", "Demo with made-up data")}</span>
        <span className="hidden text-fg-muted sm:inline">{t(" · al recargar vuelve al principio", " · reloading starts it over")}</span>
      </p>
      <ReferralLink href={routes.register} prefetch={false} className={buttonClasses({ size: "sm" })}>
        {t("Crear cuenta", "Create account")}
      </ReferralLink>
    </div>
  );
}
