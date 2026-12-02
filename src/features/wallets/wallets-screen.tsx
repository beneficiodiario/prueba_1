"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Eye, EyeOff, Lock, Plus, RefreshCw, ShieldCheck, Trash2, Wallet } from "lucide-react";
import { AnimatedNumber, Button, ConfirmDialog, EmptyState, Field, IconTile, Input, Sheet, toast } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { formatTimeAgo } from "@/lib/dates";
import { detectSecret } from "@/server/chains/secrets";
import { AddWalletSheet } from "./add-wallet-sheet";
import { ClientApiError, WALLETS_KEY, walletsApi } from "./client-api";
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

const SAFETY = [
  { icon: Eye, title: "Solo datos públicos", text: "Leemos el saldo de la cadena con tu dirección pública, igual que cualquier explorador de bloques." },
  { icon: Lock, title: "No puede mover fondos", text: "No pedimos ni guardamos frases semilla ni claves privadas. Sin ellas nadie puede firmar transacciones." },
  { icon: Trash2, title: "Tú decides", text: "Puedes dejar de seguir una wallet cuando quieras; borramos su dirección y sus saldos." },
  { icon: EyeOff, title: "Ojo con la xpub", text: "Una xpub no permite gastar, pero muestra el saldo y el historial de toda esa cuenta. Compártela solo donde confíes." },
];

export function WalletsScreen({ initial }: { initial: WalletsOverview }) {
  const reduced = useReducedMotion();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const now = useNow(30_000);
  const { data, mutate } = useSWR<WalletsOverview>(WALLETS_KEY, () => walletsApi.list(), {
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
        const fresh = await walletsApi.syncAll(staleOnly);
        await mutate(fresh, { revalidate: false });
        setAnnounce("Saldos actualizados.");
      } catch (err) {
        if (!staleOnly) toast.error(err instanceof ClientApiError ? err.message : "No se pudieron actualizar los saldos.");
      } finally {
        setSyncingAll(false);
        setWalletSyncing(ids, false);
      }
    },
    [mutate],
  );

  // Al entrar: se pinta lo guardado y, en segundo plano, se releen las wallets de hace más de 10 minutos.
  useEffect(() => {
    if (autoSynced.current) return;
    autoSynced.current = true;
    const t = Date.now();
    const stale = initial.wallets.filter((w) => w.lastSyncedAt === null || t - w.lastSyncedAt > STALE_MS).map((w) => w.id);
    void syncMany(true, stale);
  }, [initial.wallets, syncMany]);

  async function syncOne(wallet: WalletView) {
    setWalletSyncing([wallet.id], true);
    try {
      const fresh = await walletsApi.sync(wallet.id);
      await mutate(fresh, { revalidate: false });
      const updated = fresh.wallets.find((w) => w.id === wallet.id);
      if (updated?.lastError) toast.error(updated.lastError);
      else setAnnounce(`${wallet.label} actualizada.`);
    } catch (err) {
      toast.error(err instanceof ClientApiError ? err.message : "No se pudo actualizar.");
    } finally {
      setWalletSyncing([wallet.id], false);
    }
  }

  async function confirmRename() {
    if (!renaming) return;
    const label = renameValue.trim();
    if (!label) {
      setRenameError("Escribe un nombre.");
      return;
    }
    setBusy(true);
    try {
      await mutate(await walletsApi.rename(renaming.id, label), { revalidate: false });
      setRenaming(null);
      toast.success("Nombre actualizado");
    } catch (err) {
      setRenameError(err instanceof ClientApiError ? (err.fieldErrors?._ ?? err.message) : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemove() {
    if (!removing) return;
    setBusy(true);
    try {
      await mutate(await walletsApi.remove(removing.id), { revalidate: false });
      toast.success(`Has dejado de seguir «${removing.label}»`);
      setRemoving(null);
    } catch (err) {
      toast.error(err instanceof ClientApiError ? err.message : "No se pudo quitar.");
    } finally {
      setBusy(false);
    }
  }

  function onAdded(response: AddWalletResponse) {
    void mutate(response.overview, { revalidate: false });
    setAnnounce(response.added.length === 1 ? "Wallet conectada." : `${response.added.length} wallets conectadas.`);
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

      {/* Hero: el total y la promesa de seguridad */}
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
            Carteras
          </h1>
          <span className="inline-flex h-7 items-center gap-1.5 rounded-pill bg-white/18 px-2.5 text-[13px] font-semibold text-white ring-1 ring-white/25 backdrop-blur">
            <ShieldCheck aria-hidden className="size-4" />
            Solo lectura
          </span>
        </div>
        <p className="mt-5 text-sm text-white/95">Valor total</p>
        <AnimatedNumber
          value={overview.totalCents}
          format={(n) => formatMoney(Math.round(n), currency)}
          className="block text-[44px] font-extrabold leading-none tracking-[-0.04em] sm:text-[56px]"
        />
        <p className="mt-2 min-h-5 text-[13px] text-white/95">
          {syncingAll
            ? "Actualizando saldos…"
            : wallets.length === 0
              ? "Conecta tu primera wallet para verla aquí."
              : `${wallets.length === 1 ? "1 wallet" : `${wallets.length} wallets`}${lastSync ? ` · actualizado ${formatTimeAgo(lastSync, now)}` : ""}${hasMissingPrices ? " · algunos precios no están disponibles" : ""}`}
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setLocalAddOpen(true)}
            className="inline-flex h-12 items-center gap-2 rounded-btn bg-white px-5 font-display text-[15px] font-semibold text-brand-700 shadow-e3 transition-[transform,box-shadow] duration-300 ease-out-expo hover:-translate-y-0.5 hover:shadow-e4 active:scale-[0.97] [&_svg]:size-[18px]"
          >
            <Plus aria-hidden />
            Añadir wallet
          </button>
          {wallets.length > 0 && (
            <button
              type="button"
              onClick={() => void syncMany(false, wallets.map((w) => w.id))}
              disabled={syncingAll}
              className="inline-flex h-12 items-center gap-2 rounded-btn bg-white/14 px-5 font-display text-[15px] font-semibold text-white ring-1 ring-white/30 transition-[transform,background-color] duration-300 ease-out-expo hover:bg-white/22 active:scale-[0.97] disabled:opacity-70 [&_svg]:size-[18px]"
            >
              <RefreshCw aria-hidden className={syncingAll ? "animate-spin" : undefined} />
              {syncingAll ? "Actualizando…" : "Actualizar todo"}
            </button>
          )}
        </div>
      </section>

      {wallets.length === 0 ? (
        <EmptyState
          icon={<Wallet />}
          title="Sigue tus wallets sin riesgo"
          description="Pega la dirección pública de tu Ledger, MetaMask o Phantom y verás su saldo aquí: nunca te pediremos tu frase semilla, así que nadie puede mover tus fondos desde ControlDiario."
          action={
            <Button leftIcon={<Plus />} onClick={() => setLocalAddOpen(true)}>
              Conectar mi primera wallet
            </Button>
          }
          className="rounded-blob border border-dashed border-line"
        />
      ) : (
        <section aria-labelledby="mis-wallets">
          <h2 id="mis-wallets" className="sr-only">
            Mis wallets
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
                  onSync={() => void syncOne(w)}
                  onRename={() => {
                    setRenameValue(w.label);
                    setRenameError(null);
                    setRenaming(w);
                  }}
                  onRemove={() => setRemoving(w)}
                />
              ))}
            </AnimatePresence>
          </ul>
        </section>
      )}

      <section aria-labelledby="como-de-seguro" className="rounded-blob bg-surface-sunken p-5 sm:p-7">
        <h2 id="como-de-seguro" className="font-display text-xl font-bold tracking-tight text-fg">
          ¿Cómo de seguro es?
        </h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {SAFETY.map((item, i) => (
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
        title="Cambiar nombre"
        footer={
          <Button fullWidth loading={busy} onClick={() => void confirmRename()}>
            Guardar nombre
          </Button>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void confirmRename();
          }}
        >
          <Field label="Nombre" error={renameError ?? undefined}>
            <Input
              value={renameValue}
              onChange={(e) => {
                const secret = detectSecret(e.target.value);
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
        title={`¿Dejar de seguir «${removing?.label ?? ""}»?`}
        description="Borraremos su dirección y sus saldos de ControlDiario. Tus fondos no se ven afectados: siguen en tu wallet."
        confirmLabel="Dejar de seguir"
      />
    </div>
  );
}
