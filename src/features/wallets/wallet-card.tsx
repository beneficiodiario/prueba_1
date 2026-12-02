"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDown, Copy, Ellipsis, ExternalLink, Pencil, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import { Button, IconButton, Menu, Switch, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatMoney, formatPrice, formatUnits } from "@/lib/money";
import { formatTimeAgo } from "@/lib/dates";
import { getChainMeta } from "@/server/chains/validate";
import { ChainLogo, TokenAvatar } from "./chain-logo";
import type { WalletBalanceView, WalletView } from "./types";

const EXPO = [0.16, 1, 0.3, 1] as const;

export function shortAddress(address: string): string {
  return address.length <= 14 ? address : `${address.slice(0, 6)}…${address.slice(-6)}`;
}

export interface WalletCardProps {
  wallet: WalletView;
  currency: string;
  syncing: boolean;
  now: number;
  onSync: () => void;
  onRename: () => void;
  onRemove: () => void;
}

function BalanceRow({ balance, chain, currency }: { balance: WalletBalanceView; chain: string; currency: string }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      {balance.native ? <ChainLogo chain={chain} size={36} /> : <TokenAvatar symbol={balance.symbol} />}
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-fg">
          <span className="font-mono text-[13px] font-semibold">{balance.symbol}</span>
          <span className="ml-2 text-sm font-normal text-fg-subtle">{balance.name}</span>
        </p>
        <p className="truncate text-sm text-fg-muted tabular">
          {formatUnits(balance.amount)}
          {balance.unitPrice !== null && <span className="text-fg-subtle"> · {formatPrice(balance.unitPrice, currency)}</span>}
        </p>
      </div>
      <span className={cn("money shrink-0 text-[15px] font-semibold", balance.valueCents === null ? "text-fg-subtle" : "text-fg")}>
        {balance.valueCents === null ? "Sin precio" : formatMoney(balance.valueCents, currency)}
      </span>
    </li>
  );
}

export function WalletCard({ wallet, currency, syncing, now, onSync, onRename, onRemove }: WalletCardProps) {
  const reduced = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const meta = getChainMeta(wallet.chain);
  const explorer = wallet.kind === "address" && meta ? meta.explorer.replace("{a}", encodeURIComponent(wallet.address)) : null;
  const listId = `wallet-${wallet.id}-tokens`;
  const rows = showAll ? [...wallet.balances, ...wallet.unpricedBalances] : wallet.balances;
  const tokenCount = wallet.balances.length + wallet.unpricedBalances.length;

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(wallet.address);
      toast.success(wallet.kind === "xpub" ? "Clave pública copiada" : "Dirección copiada");
    } catch {
      toast.error("No se pudo copiar. Selecciónala y cópiala a mano.");
    }
  }

  return (
    <motion.li
      layout={!reduced}
      initial={reduced ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.5, ease: EXPO }}
      className="overflow-hidden rounded-card border border-line bg-surface shadow-e2"
    >
      <div className="flex items-start gap-3 p-4 sm:p-5">
        <ChainLogo chain={wallet.chain} />
        <div className="min-w-0 flex-1">
          {/* En móvil el valor va debajo del nombre para no recortar el nombre ni la dirección. */}
          <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
            <div className="min-w-0">
              <h3 className="truncate font-display text-[17px] font-bold leading-snug tracking-tight text-fg">{wallet.label}</h3>
              <p className="flex min-w-0 items-center gap-1 text-sm text-fg-muted">
                <span className="shrink-0">{wallet.chainName}</span>
                <span aria-hidden className="text-fg-subtle">·</span>
                <span className="min-w-0 truncate font-mono text-[12.5px]" title={wallet.address}>
                  {shortAddress(wallet.address)}
                </span>
                <button
                  type="button"
                  onClick={copyAddress}
                  aria-label={wallet.kind === "xpub" ? "Copiar clave pública" : "Copiar dirección"}
                  className="relative -m-1 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-fg-subtle transition-colors after:absolute after:-inset-1.5 after:content-[''] hover:bg-surface-sunken hover:text-fg"
                >
                  <Copy aria-hidden className="size-3.5" />
                </button>
              </p>
            </div>
            <div className="min-w-0 sm:shrink-0 sm:text-right">
              <p className={cn("money text-xl font-bold", wallet.valueCents === null ? "text-fg-subtle" : "text-fg")}>
                {wallet.valueCents === null ? "—" : formatMoney(wallet.valueCents, currency)}
              </p>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
            {wallet.lastError ? (
              <span className="inline-flex items-center gap-1.5 text-[13px] text-warning-fg">
                <TriangleAlert aria-hidden className="size-3.5 shrink-0" />
                <span className="line-clamp-2">{wallet.lastError}</span>
              </span>
            ) : (
              <span className="text-[13px] text-fg-subtle">
                {syncing ? "Actualizando…" : wallet.lastSyncedAt ? `Actualizada ${formatTimeAgo(wallet.lastSyncedAt, now)}` : "Pendiente de leer"}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 border-t border-line/70 px-2 py-1.5 sm:px-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls={listId}
          rightIcon={
            <ChevronDown aria-hidden className={cn("transition-transform duration-300 ease-out-expo", expanded && "rotate-180")} />
          }
        >
          {tokenCount === 1 ? "1 activo" : `${tokenCount} activos`}
        </Button>
        <span className="flex-1" />
        {wallet.lastError ? (
          <Button variant="soft" size="sm" onClick={onSync} loading={syncing} leftIcon={<RefreshCw />}>
            Reintentar
          </Button>
        ) : (
          <IconButton aria-label={`Actualizar ${wallet.label}`} onClick={onSync} disabled={syncing} aria-busy={syncing || undefined}>
            <RefreshCw className={cn(syncing && "animate-spin")} />
          </IconButton>
        )}
        <Menu
          label={`Opciones de ${wallet.label}`}
          trigger={(p) => (
            <IconButton {...p} aria-label="Más opciones">
              <Ellipsis />
            </IconButton>
          )}
          items={[
            { label: "Cambiar nombre", icon: <Pencil />, onSelect: onRename },
            ...(explorer
              ? [{ label: "Ver en el explorador", icon: <ExternalLink />, onSelect: () => window.open(explorer, "_blank", "noopener,noreferrer") }]
              : []),
            { label: "Dejar de seguir", icon: <Trash2 />, tone: "danger" as const, onSelect: onRemove },
          ]}
        />
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            id={listId}
            key="tokens"
            initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={reduced ? { opacity: 1 } : { height: "auto", opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: 0.4, ease: EXPO }}
            className="overflow-hidden"
          >
            <div className="border-t border-line/70 bg-surface-2 px-4 pb-3 pt-1 sm:px-5">
              {rows.length === 0 ? (
                <p className="py-4 text-sm text-fg-muted">
                  {wallet.lastSyncedAt ? "Esta wallet no tiene saldo." : "Aún no hemos podido leer su saldo."}
                </p>
              ) : (
                <ul className="divide-y divide-line/60">
                  {rows.map((b) => (
                    <BalanceRow key={b.id} balance={b} chain={wallet.chain} currency={currency} />
                  ))}
                </ul>
              )}
              {wallet.unpricedBalances.length > 0 && (
                <label className="mt-1 flex min-h-11 cursor-pointer items-center justify-between gap-3 border-t border-line/60 pt-2 text-sm text-fg-muted">
                  <span>
                    Mostrar todos los tokens
                    <span className="block text-[13px] text-fg-subtle">
                      {wallet.unpricedBalances.length} sin precio conocido (a menudo, spam de airdrops)
                    </span>
                  </span>
                  <Switch checked={showAll} onCheckedChange={setShowAll} aria-label="Mostrar todos los tokens" />
                </label>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}
