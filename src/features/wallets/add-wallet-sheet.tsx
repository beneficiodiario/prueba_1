"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, CircleCheck, ClipboardPaste, KeyRound, Layers, ShieldAlert, ShieldCheck } from "lucide-react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { Button, Chip, Field, Input, Select, Sheet } from "@/components/ui";
import { translator, type Lang } from "@/lib/i18n";
import { formatMoney, formatUnits } from "@/lib/money";
import { detectSecret } from "@/server/chains/secrets";
import { CHAINS, detectChains, getChainMeta, validateForChain } from "@/server/chains/validate";
import { ChainLogo } from "./chain-logo";
import { ClientApiError, useWalletsApi } from "./client-api";
import { getSource, sources } from "./sources";
import { ALL_EVM, type AddWalletResponse, type WalletSource } from "./types";

export interface AddWalletSheetProps {
  open: boolean;
  onClose: () => void;
  onAdded: (response: AddWalletResponse) => void;
}

/** Redes que se ven sin desplegar la lista (una dirección 0x… vale en más de 40). */
const VISIBLE_NETWORKS = 8;

const EXPO = [0.16, 1, 0.3, 1] as const;

function chainLabel(id: string, lang: Lang): string {
  return id === ALL_EVM ? translator(lang)("Todas las redes EVM", "All EVM networks") : (getChainMeta(id)?.name ?? id);
}

export function AddWalletSheet({ open, onClose, onAdded }: AddWalletSheetProps) {
  const { t, lang, locale } = useI18n();
  const api = useWalletsApi();
  const reduced = useReducedMotion();
  const inputRef = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<WalletSource>("ledger");
  const [address, setAddress] = useState("");
  const [pickedChain, setPickedChain] = useState<string | null>(null);
  const [showAllNetworks, setShowAllNetworks] = useState(false);
  const [label, setLabel] = useState("");
  const [secretWarning, setSecretWarning] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AddWalletResponse | null>(null);
  const [labelWarning, setLabelWarning] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  // Cada apertura empieza limpia: un aviso o un valor de la vez anterior nunca reaparece.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) reset();
  }

  const help = getSource(source, lang);
  const trimmed = address.trim();
  const detected = useMemo(() => detectChains(trimmed), [trimmed]);
  // Una cuenta 0.0.x solo vale en Hedera; una 0x… vale en todas las redes EVM.
  const isEvm = detected.includes("ethereum");
  const options = detected.length === 0 ? CHAINS.map((c) => c.id) : isEvm ? [ALL_EVM, ...detected] : detected;
  const fallbackChain = isEvm ? ALL_EVM : detected[0] ?? help.defaultChain;
  const chain = pickedChain && options.includes(pickedChain) ? pickedChain : fallbackChain;
  const listed = options.filter((id, i) => showAllNetworks || i <= VISIBLE_NETWORKS || id === chain);
  const validation = trimmed ? validateForChain(chain === ALL_EVM ? "ethereum" : chain, trimmed, lang) : null;
  const isXpub = validation?.ok === true && validation.kind === "xpub";
  const showInvalid = validation !== null && !validation.ok && (touched || trimmed.length >= 26);

  function reset() {
    setAddress("");
    setPickedChain(null);
    setShowAllNetworks(false);
    setLabel("");
    setSecretWarning(null);
    setTouched(false);
    setSubmitting(false);
    setError(null);
    setResult(null);
    setLabelWarning(null);
  }

  function close() {
    if (submitting) return;
    reset();
    onClose();
  }

  /** Guardarraíl: si parece un secreto, se borra al instante y nunca sale del dispositivo. */
  function changeAddress(value: string) {
    const secret = detectSecret(value, lang);
    if (secret) {
      setAddress("");
      setSecretWarning(secret.message);
      setError(null);
      const el = inputRef.current;
      if (el) {
        // Quitar el foco cierra la composición del teclado (IME/predictivo) para que no vuelva a
        // insertar las palabras borradas al pulsar el siguiente botón.
        el.blur();
        el.value = "";
      }
      return;
    }
    // En cuanto el campo tiene otra cosa que no es un secreto, el aviso anterior ya no aplica.
    setSecretWarning(null);
    setError(null);
    setAddress(value);
  }

  function changeLabel(value: string) {
    const secret = detectSecret(value, lang);
    if (secret) {
      setLabel("");
      setLabelWarning(secret.message);
      return;
    }
    setLabelWarning(null);
    setLabel(value.slice(0, 40));
  }

  async function pasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      changeAddress(text.trim());
      setTouched(true);
    } catch {
      inputRef.current?.focus();
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (detectSecret(address)) {
      changeAddress(address);
      return;
    }
    if (!validation?.ok) {
      inputRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const response = await api.add({ chain, address: validation.normalized, label: label.trim() || undefined, source });
      setResult(response);
      onAdded(response);
    } catch (err) {
      setError(err instanceof ClientApiError ? (err.fieldErrors?.address ?? err.message) : t("Algo ha fallado. Inténtalo de nuevo.", "Something went wrong. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  const chainList = (ids: string[]) => ids.map((id) => chainLabel(id, lang)).join(", ");
  /** Con muchas redes, el número dice más que una lista de cuarenta nombres. */
  const skippedList = (ids: string[]) =>
    ids.length > VISIBLE_NETWORKS ? t(`otras ${ids.length} redes EVM`, `${ids.length} other EVM networks`) : chainList(ids);
  const added = result ? result.overview.wallets.filter((w) => result.added.includes(w.id)) : [];

  return (
    <Sheet
      open={open}
      onClose={close}
      size="lg"
      title={result ? t("Wallet conectada", "Wallet connected") : t("Conectar wallet", "Connect wallet")}
      description={result ? t("Ya puedes seguir su saldo en Velora.", "You can now track its balance in Velora.") : t("Solo lectura: pega una dirección pública o una xpub.", "Read-only: paste a public address or an xpub.")}
      footer={
        result ? (
          <Button fullWidth onClick={close} data-autofocus="">
            {t("Listo", "Done")}
          </Button>
        ) : (
          <Button type="submit" form="add-wallet-form" fullWidth loading={submitting} leftIcon={<ShieldCheck />} disabled={!validation?.ok}>
            {t("Conectar en modo lectura", "Connect as read-only")}
          </Button>
        )
      }
    >
      <AnimatePresence mode="wait" initial={false}>
        {result ? (
          <motion.div
            key="done"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: EXPO }}
            className="flex flex-col gap-3"
            aria-live="polite"
          >
            {added.map((w) => (
              <div key={w.id} className="flex items-center gap-3 rounded-card bg-surface-sunken p-4">
                <ChainLogo chain={w.chain} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display font-bold text-fg">{w.label}</p>
                  <p className="truncate text-sm text-fg-muted">
                    {w.lastError
                      ? w.lastError
                      : w.balances
                          .slice(0, 3)
                          .map((b) => `${formatUnits(b.amount, locale)} ${b.symbol}`)
                          .join(" · ") || `0 ${w.nativeSymbol}`}
                  </p>
                </div>
                <span className="money text-lg font-bold text-fg">
                  {w.valueCents !== null ? formatMoney(w.valueCents, result.overview.currency, { locale }) : "—"}
                </span>
              </div>
            ))}
            {result.skipped.length > 0 && (
              <p className="text-sm text-fg-muted">
                {t(`Sin saldo en ${skippedList(result.skipped)}: no las hemos añadido.`, `No balance on ${skippedList(result.skipped)}, so we haven’t added them.`)}
              </p>
            )}
            {result.failed.length > 0 && (
              <p className="text-sm text-warning-fg">
                {t(
                  `No pudimos consultar ${chainList(result.failed)}. Prueba a añadirlas más tarde.`,
                  `We couldn’t check ${chainList(result.failed)}. Try adding them later.`,
                )}
              </p>
            )}
            <p className="flex items-center gap-2 text-sm text-fg-subtle">
              <CircleCheck aria-hidden className="size-4 text-success-fg" />
              {t("Solo guardamos datos públicos. Puedes quitarla cuando quieras.", "We only store public data. You can remove it whenever you like.")}
            </p>
          </motion.div>
        ) : (
          <motion.form
            key="form"
            id="add-wallet-form"
            onSubmit={submit}
            noValidate
            exit={{ opacity: 0 }}
            className="flex min-w-0 flex-col gap-6"
            autoComplete="off"
          >
            {/* min-w-0: un <fieldset> tiene min-width: min-content por defecto y la fila de chips (nowrap) lo ensancharía. */}
            <fieldset className="flex min-w-0 flex-col gap-2.5">
              <legend className="mb-2.5 text-sm font-medium text-fg">{t("¿Desde qué app?", "Which app is it from?")}</legend>
              <div className="-mx-1 flex min-w-0 gap-2 overflow-x-auto px-1 pb-1 no-scrollbar">
                {sources(lang).map((s) => (
                  <Chip
                    key={s.value}
                    selected={source === s.value}
                    onClick={() => {
                      setSource(s.value);
                      setPickedChain(null);
                    }}
                  >
                    {s.label}
                  </Chip>
                ))}
              </div>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={source}
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.3, ease: EXPO }}
                  className="mt-1 flex min-w-0 flex-col gap-3 break-words rounded-card bg-surface-sunken p-4 [overflow-wrap:anywhere]"
                >
                  {help.steps.map((step) => (
                    <div key={step.title}>
                      <p className="text-sm font-semibold text-fg">{step.title}</p>
                      <ol className="mt-1.5 flex list-decimal flex-col gap-1 pl-5 text-sm text-fg-muted marker:text-fg-subtle">
                        {step.items.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ol>
                    </div>
                  ))}
                  <p className="flex items-start gap-2 text-[13px] text-fg-subtle">
                    <KeyRound aria-hidden className="mt-0.5 size-4 shrink-0" />
                    {t(
                      "Nunca te pediremos las 12 o 24 palabras de recuperación ni claves privadas.",
                      "We’ll never ask for your 12 or 24 recovery words or your private keys.",
                    )}
                  </p>
                </motion.div>
              </AnimatePresence>
            </fieldset>

            <div className="flex flex-col gap-2">
              <Field
                label={t("Dirección pública o xpub", "Public address or xpub")}
                error={showInvalid && !secretWarning && validation && !validation.ok ? validation.reason : error && !secretWarning ? error : undefined}
                hint={
                  isXpub
                    ? t("Clave pública extendida: leeremos todas las direcciones de esa cuenta.", "Extended public key: we’ll read every address in that account.")
                    : detected.length > 0
                      ? `${t("Detectada", "Detected")}: ${isEvm ? t("dirección EVM (Ethereum, Base, Polygon…)", "EVM address (Ethereum, Base, Polygon…)") : chainList(detected)}`
                      : undefined
                }
              >
                <Input
                  ref={inputRef}
                  value={address}
                  onChange={(e) => changeAddress(e.target.value)}
                  onBlur={() => setTouched(true)}
                  placeholder={help.defaultChain === "ethereum" ? "0x…" : help.defaultChain === "solana" ? t("Dirección de Solana", "Solana address") : "bc1q…, xpub…, 0x…"}
                  className="font-mono text-[15px]"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  inputMode="text"
                  data-autofocus=""
                  data-1p-ignore=""
                  data-lpignore="true"
                />
              </Field>
              <Button type="button" variant="ghost" size="sm" leftIcon={<ClipboardPaste />} onClick={pasteFromClipboard} className="w-fit">
                {t("Pegar", "Paste")}
              </Button>

              <AnimatePresence initial={false}>
                {secretWarning && (
                  <motion.div
                    key="secret"
                    role="alert"
                    initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.35, ease: EXPO }}
                    className="flex items-start gap-3 rounded-card border border-danger/40 bg-danger/10 p-4"
                  >
                    <ShieldAlert aria-hidden className="mt-0.5 size-6 shrink-0 text-danger-fg" />
                    <div className="min-w-0 break-words [overflow-wrap:anywhere]">
                      <p className="font-display font-bold text-danger-fg">{t("Hemos borrado lo que pegaste", "We’ve cleared what you pasted")}</p>
                      <p className="mt-1 text-sm text-fg">{secretWarning}</p>
                      <p className="mt-1.5 text-[13px] text-fg-muted">
                        {t(
                          "No se ha enviado ni guardado nada. Si alguien te la ha pedido, es una estafa.",
                          "Nothing has been sent or saved. If someone asked you for it, it’s a scam.",
                        )}
                      </p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="flex flex-col gap-2.5">
              <span id="network-label" className="text-sm font-medium text-fg">
                {t("Red", "Network")}
              </span>
              {detected.length > 0 ? (
                <div role="group" aria-labelledby="network-label" className="flex flex-wrap gap-2">
                  {listed.map((id) => (
                    <Chip
                      key={id}
                      selected={chain === id}
                      onClick={() => setPickedChain(id)}
                      icon={id === ALL_EVM ? <Layers /> : <ChainLogo chain={id} size={16} className="shadow-none ring-0" />}
                    >
                      {chainLabel(id, lang)}
                    </Chip>
                  ))}
                  {!showAllNetworks && listed.length < options.length && (
                    <Chip onClick={() => setShowAllNetworks(true)} icon={<ChevronDown />}>
                      {t(`Ver ${options.length - listed.length} redes más`, `Show ${options.length - listed.length} more networks`)}
                    </Chip>
                  )}
                </div>
              ) : (
                <Select aria-labelledby="network-label" value={chain} onChange={(e) => setPickedChain(e.target.value)}>
                  {CHAINS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.nativeSymbol})
                    </option>
                  ))}
                </Select>
              )}
              {chain === ALL_EVM && (
                <p className="text-sm text-fg-subtle">
                  {t(
                    `Revisaremos las ${detected.length} redes EVM y añadiremos las que tengan saldo.`,
                    `We’ll check all ${detected.length} EVM networks and add the ones with a balance.`,
                  )}
                </p>
              )}
            </div>

            <Field label={t("Nombre (opcional)", "Name (optional)")} error={labelWarning ?? undefined}>
              <Input
                value={label}
                onChange={(e) => changeLabel(e.target.value)}
                placeholder={`${help.value === "other" ? "" : `${help.label} · `}${chainLabel(chain === ALL_EVM ? "ethereum" : chain, lang)}`}
                maxLength={40}
              />
            </Field>

            <div className="flex items-start gap-3 rounded-card border border-line p-4">
              <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success-fg" />
              <p className="text-sm text-fg-muted">
                <span className="font-semibold text-fg">{t("Modo solo lectura.", "Read-only mode.")}</span>{" "}
                {t(
                  "Con una dirección pública se puede ver el saldo, pero nunca mover fondos.",
                  "A public address lets us see the balance, but never move funds.",
                )}
              </p>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </Sheet>
  );
}
