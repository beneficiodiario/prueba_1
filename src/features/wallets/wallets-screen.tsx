"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAllows } from "@/components/host/host";
import { usePathname, useRouter, useSearchParams } from "@/components/host/navigation";
import useSWR from "swr";
import { AnimatePresence, motion } from "motion/react";
import { Eye, EyeOff, Lock, Plus, RefreshCw, ShieldCheck, Trash2, Wallet } from "lucide-react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { AnimatedNumber, Button, Card, ConfirmDialog, EmptyState, Field, IconTile, Input, PageHeader, Sheet, toast } from "@/components/ui";
import type { Translate } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { formatTimeAgo } from "@/lib/dates";
import { detectSecret } from "@/server/chains/secrets";
import { AddWalletSheet } from "./add-wallet-sheet";
import { ClientApiError, WALLETS_KEY, useWalletsApi } from "./client-api";
import { STALE_MS } from "./constants";
import { WalletCard } from "./wallet-card";
import type { AddWalletResponse, WalletView, WalletsOverview } from "./types";

const EXPO = [0.16, 1, 0.3, 1] as const;

function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

const safetyPoints = (t: Translate) => [
  { icon: Eye, title: t("Solo datos públicos", "Public data only"), text: t("Leemos el saldo de la cadena con tu dirección pública, igual que cualquier explorador de bloques.", "We read the on-chain balance using your public address, just like any block explorer.") },
  { icon: Lock, title: t("No puede mover fondos", "It can’t move funds"), text: t("No pedimos ni guardamos frases semilla ni claves privadas. Sin ellas nadie puede firmar transacciones.", "We never ask for or store seed phrases or private keys. Without them, nobody can sign transactions.") },
  { icon: Trash2, title: t("Tú decides", "You’re in control"), text: t("Puedes dejar de seguir una wallet cuando quieras; borramos su dirección y sus saldos.", "You can stop tracking a wallet whenever you like; we delete its address and balances.") },
  { icon: EyeOff, title: t("Ojo con la xpub", "Be careful with your xpub"), text: t("Una xpub no permite gastar, pero muestra el saldo y el historial de toda esa cuenta. Compártela solo donde confíes.", "An xpub can’t be used to spend, but it reveals the balance and history of that whole account. Only share it where you trust.") },
];

export function WalletsScreen({ initial }: { initial: WalletsOverview }) {
  const { t, lang, locale } = useI18n();
  const api = useWalletsApi();
  const allows = useAllows();
  const reduced = useReducedMotion();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const now = useNow(30_000);
  const { data, mutate } = useSWR<WalletsOverview>(WALLETS_KEY, () => api.list(), {
    fallbackData: initial,
    revalidateOnFocus: false,
    revalidateOnMount: false,
  });
  const overview = data ?? initial;
  const [syncing, setSyncing] = useState<Set<string>>(new Set());
  const [syncingAll, setSyncingAll] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [localAddOpen, setLocalAddOpen] = useState(false);
  const [renaming, setRenaming] = useState<WalletView | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<WalletView | null>(null);
  const [busy, setBusy] = useState(false);
  const autoSynced = useRef(false);

  const addOpen = localAddOpen || searchParams.get("nueva") === "1";

  const closeAdd = useCallback(() => {
    setLocalAddOpen(false);
    if (searchParams.get("nueva") !== null) {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("nueva");
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }
  }, [pathname, router, searchParams]);

  const setWalletSyncing = (ids: string[], on: boolean) =>
    setSyncing((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  const syncMany = useCallback(
    async (staleOnly: boolean, ids: string[]) => {
      if (ids.length === 0) return;
      setSyncingAll(true);
      setWalletSyncing(ids, true);
      try {
        const fresh = await api.syncAll(staleOnly);
        await mutate(fresh, { revalidate: false });
        setAnnounce(t("Saldos actualizados.", "Balances updated."));
      } catch (err) {
        if (!staleOnly) toast.error(err instanceof ClientApiError ? err.message : t("No se pudieron actualizar los saldos.", "Couldn’t update the balances."));
      } finally {
        setSyncingAll(false);
        setWalletSyncing(ids, false);
      }
    },
    [mutate, api, t],
  );

  // Al entrar: se pinta lo guardado y, en segundo plano, se releen las wallets de hace más de 10 minutos.
  useEffect(() => {
    if (autoSynced.current) return;
    autoSynced.current = true;
    const startedAt = Date.now();
    const stale = initial.wallets.filter((w) => w.lastSyncedAt === null || startedAt - w.lastSyncedAt > STALE_MS).map((w) => w.id);
    void syncMany(true, stale);
  }, [initial.wallets, syncMany]);

  async function syncOne(wallet: WalletView) {
    setWalletSyncing([wallet.id], true);
    try {
      const fresh = await api.sync(wallet.id);
      await mutate(fresh, { revalidate: false });
      const updated = fresh.wallets.find((w) => w.id === wallet.id);
      if (updated?.lastError) toast.error(updated.lastError);
      else setAnnounce(t(`${wallet.label} actualizada.`, `${wallet.label} updated.`));
    } catch (err) {
      toast.error(err instanceof ClientApiError ? err.message : t("No se pudo actualizar.", "Couldn’t update it."));
    } finally {
      setWalletSyncing([wallet.id], false);
    }
  }

  async function confirmRename() {
    if (!renaming) return;
    const label = renameValue.trim();
    if (!label) {
      setRenameError(t("Escribe un nombre.", "Enter a name."));
      return;
    }
    setBusy(true);
    try {
      await mutate(await api.rename(renaming.id, label), { revalidate: false });
      setRenaming(null);
      toast.success(t("Nombre actualizado", "Name updated"));
    } catch (err) {
      setRenameError(err instanceof ClientApiError ? (err.fieldErrors?._ ?? err.message) : t("No se pudo guardar.", "Couldn’t save it."));
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemove() {
    if (!removing) return;
    setBusy(true);
    try {
      await mutate(await api.remove(removing.id), { revalidate: false });
      toast.success(t(`Has dejado de seguir «${removing.label}»`, `You’ve stopped tracking “${removing.label}”`));
      setRemoving(null);
    } catch (err) {
      toast.error(err instanceof ClientApiError ? err.message : t("No se pudo quitar.", "Couldn’t remove it."));
    } finally {
      setBusy(false);
    }
  }

  function onAdded(response: AddWalletResponse) {
    void mutate(response.overview, { revalidate: false });
    setAnnounce(response.added.length === 1 ? t("Wallet conectada.", "Wallet connected.") : t(`${response.added.length} wallets conectadas.`, `${response.added.length} wallets connected.`));
  }

  const wallets = overview.wallets;
  const currency = overview.currency;
  const lastSync = wallets.reduce<number | null>((max, w) => (w.lastSyncedAt && (!max || w.lastSyncedAt > max) ? w.lastSyncedAt : max), null);
  const hasMissingPrices = !overview.pricesAvailable || wallets.some((w) => w.balances.some((b) => b.amount > 0 && b.valueCents === null));

  return (
    <div className="flex flex-col gap-8">
      <p aria-live="polite" className="sr-only">
        {announce}
      </p>

      {/* Hero: el total y la promesa de seguridad. Sin wallets no hay total que enseñar. */}
      {wallets.length === 0 ? (
        <PageHeader
          title={t("Carteras", "Wallets")}
          subtitle={t("Tus wallets de cripto, en solo lectura", "Your crypto wallets, read-only")}
          className="-mb-7"
        />
      ) : (
        <section
          aria-labelledby="carteras-title"
          className="relative isolate overflow-hidden rounded-blob bg-brand-gradient px-5 pb-6 pt-6 text-white shadow-glow sm:px-8 sm:pb-8 sm:pt-8"
        >
          <svg aria-hidden viewBox="0 0 200 220" className="pointer-events-none absolute -right-10 -top-6 -z-10 h-[230px] w-[210px] text-white/10 sm:right-4">
            <path
              d="M100 8 182 40v62c0 52-34 90-82 110C52 192 18 154 18 102V40Z"
              fill="currentColor"
              stroke="rgb(255 255 255 / 0.18)"
              strokeWidth="2"
            />
            <path d="m66 108 24 24 46-50" fill="none" stroke="rgb(255 255 255 / 0.16)" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div className="flex flex-wrap items-center gap-2">
            <h1 id="carteras-title" className="font-display text-lg font-bold tracking-tight text-white/90">
              {t("Carteras", "Wallets")}
            </h1>
            <span className="inline-flex h-7 items-center gap-1.5 rounded-pill bg-white/18 px-2.5 text-[13px] font-semibold text-white ring-1 ring-white/25 backdrop-blur">
              <ShieldCheck aria-hidden className="size-4" />
              {t("Solo lectura", "Read-only")}
            </span>
          </div>
          <p className="mt-5 text-sm text-white/95">{t("Valor total", "Total value")}</p>
          <AnimatedNumber
            value={overview.totalCents}
            format={(n) => formatMoney(Math.round(n), currency, { locale })}
            className="block text-[44px] font-extrabold leading-none tracking-[-0.04em] sm:text-[56px]"
          />
          <p className="mt-2 min-h-5 text-[13px] text-white/95" suppressHydrationWarning>
            {syncingAll
              ? t("Actualizando saldos…", "Updating balances…")
              : `${wallets.length === 1 ? "1 wallet" : `${wallets.length} wallets`}${lastSync ? ` · ${t("actualizado", "updated")} ${formatTimeAgo(lastSync, now, locale)}` : ""}${hasMissingPrices ? t(" · algunos precios no están disponibles", " · some prices aren’t available") : ""}`}
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => allows(api.add) && setLocalAddOpen(true)}
              className="inline-flex h-12 items-center gap-2 rounded-btn bg-white px-5 font-display text-[15px] font-semibold text-brand-700 shadow-e3 transition-[transform,box-shadow] duration-300 ease-out-expo hover:-translate-y-0.5 hover:shadow-e4 active:scale-[0.97] [&_svg]:size-[18px]"
            >
              <Plus aria-hidden />
              {t("Añadir wallet", "Add wallet")}
            </button>
            <button
              type="button"
              onClick={() => allows(api.syncAll) && void syncMany(false, wallets.map((w) => w.id))}
              disabled={syncingAll}
              // Etiqueta corta y fija: con «Actualizar todo» o «Actualizando…» los dos botones no cabían juntos en un móvil.
              aria-label={t("Actualizar todas las wallets", "Refresh all wallets")}
              aria-busy={syncingAll || undefined}
              className="inline-flex h-12 items-center gap-2 rounded-btn bg-white/14 px-5 font-display text-[15px] font-semibold text-white ring-1 ring-white/30 transition-[transform,background-color] duration-300 ease-out-expo hover:bg-white/22 active:scale-[0.97] disabled:opacity-70 [&_svg]:size-[18px]"
            >
              <RefreshCw aria-hidden className={syncingAll ? "animate-spin" : undefined} />
              {t("Actualizar", "Refresh")}
            </button>
          </div>
        </section>
      )}

      {wallets.length === 0 ? (
        <Card padding="lg" radius="blob">
          <EmptyState
            icon={<Wallet />}
            title={t("Sigue tus wallets sin riesgo", "Track your wallets risk-free")}
            description={t(
              "Pega la dirección pública de tu Ledger, MetaMask o Phantom y verás su saldo aquí: nunca te pediremos tu frase semilla, así que nadie puede mover tus fondos desde Velora.",
              "Paste the public address of your Ledger, MetaMask or Phantom to see its balance here. We’ll never ask for your seed phrase, so nobody can move your funds from Velora.",
            )}
            action={
              <Button size="lg" leftIcon={<Plus />} onClick={() => allows(api.add) && setLocalAddOpen(true)}>
                {t("Conectar wallet", "Connect wallet")}
              </Button>
            }
          />
        </Card>
      ) : (
        <section aria-labelledby="mis-wallets">
          <h2 id="mis-wallets" className="sr-only">
            {t("Mis wallets", "My wallets")}
          </h2>
          <ul className="grid gap-3 lg:grid-cols-2">
            <AnimatePresence initial={false}>
              {wallets.map((w) => (
                <WalletCard
                  key={w.id}
                  wallet={w}
                  currency={currency}
                  now={now}
                  syncing={syncing.has(w.id)}
                  onSync={() => allows(api.sync) && void syncOne(w)}
                  onRename={() => {
                    if (!allows(api.rename)) return;
                    setRenameValue(w.label);
                    setRenameError(null);
                    setRenaming(w);
                  }}
                  onRemove={() => allows(api.remove) && setRemoving(w)}
                />
              ))}
            </AnimatePresence>
          </ul>
        </section>
      )}

      <section aria-labelledby="como-de-seguro" className="rounded-blob bg-surface-sunken p-5 sm:p-7">
        <h2 id="como-de-seguro" className="font-display text-xl font-bold tracking-tight text-fg">
          {t("¿Cómo de seguro es?", "How safe is it?")}
        </h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {safetyPoints(t).map((item, i) => (
            <motion.li
              key={item.title}
              initial={reduced ? false : { opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.5, ease: EXPO, delay: i * 0.05 }}
              className="flex gap-3"
            >
              <IconTile icon={item.icon} size="sm" color={i === 3 ? "var(--warning)" : "var(--success)"} />
              <div>
                <p className="font-semibold text-fg">{item.title}</p>
                <p className="mt-0.5 text-sm text-fg-muted">{item.text}</p>
              </div>
            </motion.li>
          ))}
        </ul>
      </section>

      <AddWalletSheet open={addOpen} onClose={closeAdd} onAdded={onAdded} />

      <Sheet
        open={renaming !== null}
        onClose={() => !busy && setRenaming(null)}
        title={t("Cambiar nombre", "Rename wallet")}
        footer={
          <Button fullWidth loading={busy} onClick={() => void confirmRename()}>
            {t("Guardar nombre", "Save name")}
          </Button>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void confirmRename();
          }}
        >
          <Field label={t("Nombre", "Name")} error={renameError ?? undefined}>
            <Input
              value={renameValue}
              onChange={(e) => {
                const secret = detectSecret(e.target.value, lang);
                if (secret) {
                  setRenameValue("");
                  setRenameError(secret.message);
                  return;
                }
                setRenameValue(e.target.value.slice(0, 40));
                setRenameError(null);
              }}
              maxLength={40}
              data-autofocus=""
            />
          </Field>
        </form>
      </Sheet>

      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => void confirmRemove()}
        loading={busy}
        title={t(`¿Dejar de seguir «${removing?.label ?? ""}»?`, `Stop tracking “${removing?.label ?? ""}”?`)}
        description={t(
          "Borraremos su dirección y sus saldos de Velora. Tus fondos no se ven afectados: siguen en tu wallet.",
          "We’ll delete its address and balances from Velora. Your funds aren’t affected: they stay in your wallet.",
        )}
        confirmLabel={t("Dejar de seguir", "Stop tracking")}
      />
    </div>
  );
}
