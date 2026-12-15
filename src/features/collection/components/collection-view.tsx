"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Layers, Plus, Search, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import {
  AmountInput,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  PageHeader,
  SegmentedControl,
  Sheet,
  Spinner,
  toast,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";
import { addCardAction, deleteCardAction, updateCardAction } from "../actions";
import { collectionTotals, type CollectionRow } from "../value";

interface SearchResult {
  id: string;
  name: string;
  number: string;
  imageBase: string | null;
}

const img = (base: string | null, q: "low" | "high" = "low") => (base ? `${base}/${q}.webp` : null);

export function CollectionView({ rows }: { rows: CollectionRow[] }) {
  const { t, locale } = useI18n();
  const eur = (cents: number | null) => (cents === null ? "—" : formatMoney(cents, "EUR", { locale }));
  const [adding, setAdding] = useState<{ result: SearchResult | null; key: number }>({ result: null, key: 0 });
  const [editing, setEditing] = useState<{ row: CollectionRow | null; key: number }>({ row: null, key: 0 });
  const totals = collectionTotals(rows);
  const gain = totals.paidCents > 0 ? totals.avgCents - totals.paidCents : null;

  return (
    <>
      <PageHeader title={t("Mi colección", "My collection")} subtitle={t("Tus cartas de Pokémon TCG con su precio de Cardmarket", "Your Pokémon TCG cards with their Cardmarket price")} />

      <div className="flex flex-col gap-6">
        {rows.length > 0 && (
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={t("Valor medio", "Average value")} value={eur(totals.avgCents)} hint={t("Precio medio de venta", "Average selling price")} />
            <Stat label={t("Valor floor", "Floor value")} value={eur(totals.floorCents)} hint={t("Lo más barato a la venta", "Cheapest on sale")} />
            <Stat label={t("Cartas", "Cards")} value={String(totals.count)} hint={`${totals.distinct} ${totals.distinct === 1 ? t("distinta", "different") : t("distintas", "different")}`} />
            <Stat
              label={t("Ganancia", "Gain")}
              value={gain === null ? "—" : formatMoney(gain, "EUR", { signed: true, locale })}
              tone={gain === null ? undefined : gain >= 0 ? "up" : "down"}
              hint={totals.paidCents ? t(`Pagaste ${eur(totals.paidCents)}`, `You paid ${eur(totals.paidCents)}`) : t("Apunta lo que pagaste", "Add what you paid")}
            />
          </dl>
        )}

        <CardSearch onPick={(result) => setAdding((a) => ({ result, key: a.key + 1 }))} />

        {rows.length === 0 ? (
          <EmptyState
            icon={<Layers />}
            title={t("Tu colección está vacía", "Your collection is empty")}
            description={t(
              "Busca una carta por su nombre (Charizard, Pikachu…), elige la tuya y verás cuánto vale en Cardmarket.",
              "Search for a card by name (Charizard, Pikachu…), pick yours and see what it’s worth on Cardmarket.",
            )}
            className="rounded-card border border-dashed border-line-strong"
          />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label={t("Cartas de tu colección", "Cards in your collection")}>
            {rows.map((row) => (
              <li key={row.card.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => setEditing((e) => ({ row, key: e.key + 1 }))}
                  className="group flex h-full w-full flex-col overflow-hidden rounded-card border border-line bg-surface text-left shadow-e1 transition-[transform,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-e3"
                >
                  <span className="relative block aspect-[245/342] bg-surface-sunken">
                    {row.card.imageBase ? (
                      // eslint-disable-next-line @next/next/no-img-element -- imágenes de TCGdex
                      <img src={img(row.card.imageBase)!} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-contain p-2" />
                    ) : (
                      <Layers aria-hidden className="absolute inset-0 m-auto size-10 text-fg-subtle" />
                    )}
                    {row.card.quantity > 1 && (
                      <span className="absolute right-2 top-2 rounded-pill bg-slate-950/80 px-2 py-0.5 text-xs font-bold text-white">×{row.card.quantity}</span>
                    )}
                  </span>
                  <span className="flex flex-1 flex-col gap-0.5 p-3">
                    <span className="truncate text-sm font-semibold text-fg">{row.card.name}</span>
                    <span className="truncate text-xs text-fg-subtle">
                      {row.card.setName} · {row.card.number}
                      {row.card.finish === "holo" ? " · holo" : ""}
                    </span>
                    <span className="mt-auto flex items-end justify-between gap-2 pt-2">
                      <span>
                        <span className="block text-[11px] text-fg-subtle">{t("Medio", "Average")}</span>
                        <span className="money text-sm font-bold text-fg">{eur(row.avgCents)}</span>
                      </span>
                      <span className="text-right">
                        <span className="block text-[11px] text-fg-subtle">Floor</span>
                        <span className="money text-sm font-semibold text-fg-muted">{eur(row.floorCents)}</span>
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <p className="text-xs text-fg-subtle">
          {t(
            "Precios de Cardmarket (EUR) vía TCGdex, actualizados cada día y guardados unas horas. «Floor» es el precio más bajo a la venta; «medio», la media de ventas. Son orientativos: el estado de tu carta cambia mucho el precio real.",
            "Cardmarket prices (EUR) via TCGdex, updated daily and stored for a few hours. “Floor” is the lowest price on sale; “average” is the average of sales. They’re a guide only: your card’s condition makes a big difference to the real price.",
          )}
        </p>
      </div>

      <AddSheet key={`a${adding.key}`} result={adding.result} onClose={() => setAdding((a) => ({ ...a, result: null }))} />
      <EditSheet key={`e${editing.key}`} row={editing.row} onClose={() => setEditing((e) => ({ ...e, row: null }))} />
    </>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "up" | "down" }) {
  return (
    <div className="min-w-0 rounded-card border border-line bg-surface p-4 shadow-e1">
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd className={cn("money mt-1 text-xl font-bold [overflow-wrap:anywhere]", tone === "up" ? "text-success-fg" : tone === "down" ? "text-danger-fg" : "text-fg")}>
        {value}
      </dd>
      {hint && <dd className="mt-0.5 text-xs text-fg-subtle">{hint}</dd>}
    </div>
  );
}

function CardSearch({ onPick }: { onPick: (result: SearchResult) => void }) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      controller.current?.abort();
      return;
    }
    const timer = setTimeout(async () => {
      controller.current?.abort();
      const ctrl = new AbortController();
      controller.current = ctrl;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/collection/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        const json = (await res.json()) as SearchResult[] | { error: string };
        if (!res.ok || !Array.isArray(json)) throw new Error("error" in json ? json.error : t("No se pudo buscar.", "The search didn’t work."));
        setResults(json);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError((e as Error).message || t("No se pudo buscar.", "The search didn’t work."));
      } finally {
        if (controller.current === ctrl) setLoading(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [query, t]);

  const showResults = query.trim().length >= 2;

  return (
    <Card padding="md" className="flex flex-col gap-4">
      <Input
        type="search"
        leftIcon={<Search />}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("Busca una carta: Charizard, Pikachu, Mewtwo…", "Search for a card: Charizard, Pikachu, Mewtwo…")}
        aria-label={t("Buscar carta de Pokémon", "Search for a Pokémon card")}
        maxLength={60}
      />
      {showResults && (
        <div aria-live="polite">
          {loading && !results ? (
            <div className="flex justify-center py-6">
              <Spinner label={t("Buscando cartas", "Searching for cards")} />
            </div>
          ) : error ? (
            <p className="text-sm text-danger-fg">{error}</p>
          ) : results && results.length === 0 ? (
            <p className="text-sm text-fg-muted">{t("No hay cartas con ese nombre.", "There are no cards with that name.")}</p>
          ) : results ? (
            <ul className={cn("grid max-h-[420px] grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-5 lg:grid-cols-6", loading && "opacity-60")}>
              {results.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => onPick(r)}
                    className="flex w-full flex-col items-center gap-1 rounded-field p-1.5 text-center transition-colors hover:bg-surface-sunken"
                    aria-label={t(`Añadir ${r.name} (${r.id})`, `Add ${r.name} (${r.id})`)}
                  >
                    <span className="flex aspect-[245/342] w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-md bg-surface-sunken">
                      {r.imageBase ? (
                        // eslint-disable-next-line @next/next/no-img-element -- imágenes de TCGdex
                        <img src={img(r.imageBase)!} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-contain" />
                      ) : (
                        <>
                          <Layers aria-hidden className="size-6 text-fg-subtle" />
                          <span className="text-[10px] text-fg-subtle">{t("Sin imagen", "No image")}</span>
                        </>
                      )}
                    </span>
                    <span className="w-full truncate text-xs font-medium text-fg">{r.name}</span>
                    <span className="w-full truncate font-mono text-[10px] text-fg-subtle">{r.id}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </Card>
  );
}

function CardFields({
  quantity,
  setQuantity,
  finish,
  setFinish,
  purchase,
  setPurchase,
}: {
  quantity: string;
  setQuantity: (v: string) => void;
  finish: "normal" | "holo";
  setFinish: (v: "normal" | "holo") => void;
  purchase: number | null;
  setPurchase: (v: number | null) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <SegmentedControl
        ariaLabel={t("Acabado", "Finish")}
        fullWidth
        value={finish}
        onChange={setFinish}
        options={[
          { value: "normal", label: "Normal" },
          { value: "holo", label: "Holo / reverse" },
        ]}
      />
      <div className="grid grid-cols-2 gap-4">
        <Field label={t("Cantidad", "Quantity")}>
          <Input type="number" inputMode="numeric" min={1} max={999} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </Field>
        <Field label={t("Pagaste (unidad)", "You paid (each)")} hint={t("Opcional", "Optional")}>
          <AmountInput currency="EUR" valueCents={purchase} onChangeCents={setPurchase} />
        </Field>
      </div>
    </>
  );
}

function AddSheet({ result, onClose }: { result: SearchResult | null; onClose: () => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const formId = useId();
  const [quantity, setQuantity] = useState("1");
  const [finish, setFinish] = useState<"normal" | "holo">("normal");
  const [purchase, setPurchase] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    if (!result) return;
    startTransition(async () => {
      const res = await addCardAction({ externalId: result.id, quantity: Number(quantity) || 1, finish, purchaseCents: purchase });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(t(`${res.data.name} añadida a tu colección`, `${res.data.name} added to your collection`));
      onClose();
      router.refresh();
    });
  }

  return (
    <Sheet
      open={result !== null}
      onClose={pending ? () => {} : onClose}
      title={result ? t(`Añadir ${result.name}`, `Add ${result.name}`) : t("Añadir carta", "Add card")}
      description={result ? t(`Referencia ${result.id}`, `Reference ${result.id}`) : undefined}
      footer={
        <Button type="submit" form={formId} size="lg" fullWidth loading={pending} leftIcon={<Plus />}>
          {t("Añadir a mi colección", "Add to my collection")}
        </Button>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex flex-col gap-5"
      >
        {result?.imageBase && (
          // eslint-disable-next-line @next/next/no-img-element -- imágenes de TCGdex
          <img src={img(result.imageBase, "high")!} alt={result.name} referrerPolicy="no-referrer" className="mx-auto h-64 w-auto rounded-lg shadow-e3" />
        )}
        <CardFields quantity={quantity} setQuantity={setQuantity} finish={finish} setFinish={setFinish} purchase={purchase} setPurchase={setPurchase} />
      </form>
    </Sheet>
  );
}

function EditSheet({ row, onClose }: { row: CollectionRow | null; onClose: () => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const formId = useId();
  const [quantity, setQuantity] = useState(String(row?.card.quantity ?? 1));
  const [finish, setFinish] = useState<"normal" | "holo">(row?.card.finish ?? "normal");
  const [purchase, setPurchase] = useState<number | null>(row?.card.purchaseCents ?? null);
  const [pending, startTransition] = useTransition();
  const [confirm, setConfirm] = useState(false);

  function submit() {
    if (!row) return;
    startTransition(async () => {
      const res = await updateCardAction(row.card.id, { quantity: Number(quantity) || 1, finish, purchaseCents: purchase });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onClose();
      router.refresh();
    });
  }

  async function remove() {
    if (!row) return;
    const res = await deleteCardAction(row.card.id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setConfirm(false);
    onClose();
    router.refresh();
  }

  return (
    <>
      <Sheet
        open={row !== null}
        onClose={pending ? () => {} : onClose}
        title={row?.card.name ?? t("Carta", "Card")}
        description={row ? `${row.card.setName} · ${row.card.number}${row.card.rarity ? ` · ${row.card.rarity}` : ""}` : undefined}
        footer={
          <Button type="submit" form={formId} size="lg" fullWidth loading={pending}>
            {t("Guardar", "Save")}
          </Button>
        }
      >
        {row && (
          <form
            id={formId}
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            className="flex flex-col gap-5"
          >
            <div className="flex gap-4">
              {row.card.imageBase && (
                // eslint-disable-next-line @next/next/no-img-element -- imágenes de TCGdex
                <img src={img(row.card.imageBase, "high")!} alt={row.card.name} referrerPolicy="no-referrer" className="h-48 w-auto rounded-lg shadow-e3" />
              )}
              <dl className="flex flex-1 flex-col gap-2 text-sm">
                <PriceLine label="Floor" cents={row.floorCents} />
                <PriceLine label={t("Medio", "Average")} cents={row.avgCents} />
                <PriceLine label={t("Tendencia", "Trend")} cents={row.trendCents} />
                {row.gainCents !== null && (
                  <PriceLine label={t("Ganancia", "Gain")} cents={row.gainCents} signed />
                )}
                {row.fallbackFinish && <Badge size="sm" tone="warning">{t("Precio de la otra variante", "Price of the other version")}</Badge>}
              </dl>
            </div>
            <CardFields quantity={quantity} setQuantity={setQuantity} finish={finish} setFinish={setFinish} purchase={purchase} setPurchase={setPurchase} />
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Trash2 />}
              onClick={() => setConfirm(true)}
              className="self-center text-danger-fg hover:bg-danger/10 hover:text-danger-fg"
            >
              {t("Quitar de la colección", "Remove from collection")}
            </Button>
          </form>
        )}
      </Sheet>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={remove} title={t("¿Quitar esta carta?", "Remove this card?")} confirmLabel={t("Quitar", "Remove")} tone="danger" />
    </>
  );
}

function PriceLine({ label, cents, signed = false }: { label: string; cents: number | null; signed?: boolean }) {
  const { locale } = useI18n();
  return (
    <div className="flex items-center justify-between gap-2 rounded-field bg-surface-sunken px-3 py-2">
      <dt className="text-fg-muted">{label}</dt>
      <dd className="money font-bold text-fg">{cents === null ? "—" : formatMoney(cents, "EUR", { signed, locale })}</dd>
    </div>
  );
}
