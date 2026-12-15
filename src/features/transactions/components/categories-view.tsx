"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock, Plus, Shapes, Trash2 } from "lucide-react";
import { CHART_COLORS } from "@/components/charts";
import { useI18n } from "@/components/i18n/provider";
import { CategoryIcon } from "@/components/category-icon";
import { Button, ConfirmDialog, EmptyState, Field, FieldError, Input, PageHeader, SegmentedControl, Sheet, toast } from "@/components/ui";
import { CATEGORY_ICON_KEYS, DEFAULT_CATEGORIES, FALLBACK_CATEGORY, categoryName, type Category, type CategoryKind } from "@/lib/categories";
import { cn } from "@/lib/cn";
import type { Lang } from "@/lib/i18n";
import { routes } from "@/lib/site";
import { createCategoryAction, deleteCategoryAction, updateCategoryAction } from "../actions";
import { CategoryTile } from "./category-tile";
import { ColorSwatches } from "./color-swatches";
import { radioGroupKeyDown, radioTabIndex } from "./radio-keys";

export interface CategoriesViewProps {
  /** Solo las personalizadas del usuario. */
  custom: Category[];
  /** Número de movimientos por categoría personalizada. */
  usage: Record<string, number>;
}

type Editing = { open: boolean; category: Category | null; kind: CategoryKind };

const KIND_LABEL: Record<CategoryKind, Record<Lang, string>> = {
  expense: { es: "gasto", en: "expense" },
  income: { es: "ingreso", en: "income" },
};

const ICON_LABELS_ES: Record<string, string> = {
  "shopping-cart": "Carrito", utensils: "Cubiertos", bus: "Autobús", fuel: "Gasolinera", home: "Casa", zap: "Rayo",
  "heart-pulse": "Salud", ticket: "Entrada", "shopping-bag": "Bolsa", repeat: "Repetición", plane: "Avión",
  "graduation-cap": "Birrete", shield: "Escudo", landmark: "Edificio oficial", "paw-print": "Huella", gift: "Regalo",
  tag: "Etiqueta", briefcase: "Maletín", laptop: "Portátil", "trending-up": "Gráfica", key: "Llave", undo: "Devolución",
  coffee: "Café", car: "Coche", baby: "Bebé", dumbbell: "Pesa", music: "Música", gamepad: "Mando", book: "Libro",
  scissors: "Tijeras", wrench: "Llave inglesa", smartphone: "Móvil", shirt: "Camiseta", wine: "Copa", pill: "Pastilla",
  bike: "Bicicleta", train: "Tren", building: "Edificio", "piggy-bank": "Hucha", banknote: "Billete",
};

const ICON_LABELS_EN: Record<string, string> = {
  "shopping-cart": "Trolley", utensils: "Cutlery", bus: "Bus", fuel: "Petrol station", home: "House", zap: "Lightning bolt",
  "heart-pulse": "Health", ticket: "Ticket", "shopping-bag": "Bag", repeat: "Repeat", plane: "Plane",
  "graduation-cap": "Graduation cap", shield: "Shield", landmark: "Public building", "paw-print": "Paw print", gift: "Gift",
  tag: "Tag", briefcase: "Briefcase", laptop: "Laptop", "trending-up": "Chart", key: "Key", undo: "Refund",
  coffee: "Coffee", car: "Car", baby: "Baby", dumbbell: "Dumbbell", music: "Music", gamepad: "Game controller", book: "Book",
  scissors: "Scissors", wrench: "Spanner", smartphone: "Mobile phone", shirt: "T-shirt", wine: "Wine glass", pill: "Pill",
  bike: "Bicycle", train: "Train", building: "Building", "piggy-bank": "Piggy bank", banknote: "Banknote",
};

export function CategoriesView({ custom, usage }: CategoriesViewProps) {
  const { t, lang } = useI18n();
  const [kind, setKind] = useState<CategoryKind>("expense");
  const [editing, setEditing] = useState<Editing>({ open: false, category: null, kind: "expense" });
  const [session, setSession] = useState(0);

  const open = (category: Category | null) => {
    setSession((s) => s + 1);
    setEditing({ open: true, category, kind: category?.kind ?? kind });
  };

  const mine = custom.filter((c) => c.kind === kind);
  const presets = DEFAULT_CATEGORIES.filter((c) => c.kind === kind);

  return (
    <>
      <PageHeader
        title={t("Categorías", "Categories")}
        subtitle={t("Crea las tuyas para ordenar tus movimientos a tu manera", "Create your own to organise your transactions your way")}
        back={{ href: routes.transactions, label: t("Movimientos", "Transactions") }}
        actions={
          <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => open(null)}>
            {t("Nueva", "New")}
          </Button>
        }
        className="pb-4"
      />

      <SegmentedControl
        ariaLabel={t("Tipo de categoría", "Category type")}
        fullWidth
        className="mb-5 sm:w-80"
        value={kind}
        onChange={setKind}
        options={[
          { value: "expense", label: t("Gastos", "Expenses") },
          { value: "income", label: t("Ingresos", "Income") },
        ]}
      />

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
        <section aria-labelledby="cat-mine" className="flex flex-col gap-2">
          <h2 id="cat-mine" className="px-1 text-sm font-semibold text-fg-muted">
            {t("Tus categorías", "Your categories")}
          </h2>
          {mine.length === 0 ? (
            <EmptyState
              icon={<Shapes />}
              title={t(`Sin categorías de ${KIND_LABEL[kind].es} propias`, `No custom ${KIND_LABEL[kind].en} categories`)}
              description={t("Añade las que echas en falta, con su icono y su color.", "Add the ones you're missing, with their own icon and colour.")}
              action={
                <Button variant="secondary" leftIcon={<Plus />} onClick={() => open(null)}>
                  {t("Crear categoría", "Create category")}
                </Button>
              }
              className="rounded-card border border-dashed border-line-strong py-8"
            />
          ) : (
            <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
              {mine.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => open(c)}
                    className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left transition-[background-color,transform] duration-200 ease-out-quart hover:bg-surface-sunken/70 active:scale-[0.985]"
                  >
                    <CategoryTile category={c} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium text-fg">{c.name}</span>
                      <span className="block text-sm text-fg-muted">
                        {usage[c.id] ? `${usage[c.id]} ${usage[c.id] === 1 ? t("movimiento", "transaction") : t("movimientos", "transactions")}` : t("Sin movimientos", "No transactions")}
                      </span>
                    </span>
                    <span className="text-sm font-medium text-brand-fg">{t("Editar", "Edit")}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="cat-presets" className="flex flex-col gap-2">
          <h2 id="cat-presets" className="flex items-center gap-1.5 px-1 text-sm font-semibold text-fg-muted">
            <Lock aria-hidden className="size-3.5" />
            {t("Predefinidas", "Built-in")}
          </h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
            {presets.map((c) => (
              <li key={c.id} className="flex min-h-14 items-center gap-2.5 rounded-card bg-surface-sunken/70 px-3 py-2">
                <CategoryTile category={c} size="sm" />
                <span className="line-clamp-2 text-sm leading-tight text-fg">{categoryName(c, lang)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <CategorySheet
        key={session}
        open={editing.open}
        category={editing.category}
        initialKind={editing.kind}
        usage={editing.category ? (usage[editing.category.id] ?? 0) : 0}
        onClose={() => setEditing((e) => ({ ...e, open: false }))}
      />
    </>
  );
}

function CategorySheet({
  open,
  category,
  initialKind,
  usage,
  onClose,
}: {
  open: boolean;
  category: Category | null;
  initialKind: CategoryKind;
  usage: number;
  onClose: () => void;
}) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const formId = useId();
  const [kind, setKind] = useState<CategoryKind>(category?.kind ?? initialKind);
  const [name, setName] = useState(category?.name ?? "");
  const [icon, setIcon] = useState<string>(category?.icon ?? "tag");
  const [color, setColor] = useState<string>(category?.color ?? CHART_COLORS[0]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const iconLabels = t(ICON_LABELS_ES, ICON_LABELS_EN);
  const fallback = DEFAULT_CATEGORIES.find((c) => c.id === FALLBACK_CATEGORY[kind]);
  const fallbackName = fallback ? categoryName(fallback, lang) : t("Otros", "Other");

  function submit() {
    if (!name.trim()) {
      setErrors({ name: t("Ponle un nombre.", "Give it a name.") });
      return;
    }
    startTransition(async () => {
      const result = category
        ? await updateCategoryAction({ id: category.id, name, icon, color })
        : await createCategoryAction({ kind, name, icon, color });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success(category ? t("Categoría guardada", "Category saved") : t("Categoría creada", "Category created"), { description: result.data.name });
      onClose();
      router.refresh();
    });
  }

  async function remove() {
    if (!category) return;
    setDeleting(true);
    const result = await deleteCategoryAction(category.id);
    setDeleting(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setConfirmOpen(false);
    onClose();
    router.refresh();
    const n = result.data.reassigned;
    toast.success(t("Categoría eliminada", "Category deleted"), {
      description:
        n > 0
          ? t(
              `${n} ${n === 1 ? "movimiento pasó" : "movimientos pasaron"} a «${fallbackName}».`,
              `${n} ${n === 1 ? "transaction" : "transactions"} moved to “${fallbackName}”.`,
            )
          : undefined,
    });
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={pending ? () => {} : onClose}
        title={category ? t("Editar categoría", "Edit category") : t("Nueva categoría", "New category")}
        footer={
          <Button type="submit" form={formId} size="lg" fullWidth loading={pending}>
            {category ? t("Guardar cambios", "Save changes") : t("Crear categoría", "Create category")}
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
          {/* Vista previa */}
          <div className="flex items-center gap-3 rounded-card bg-surface-sunken/70 p-3" aria-hidden>
            <CategoryTile category={{ icon, color }} size="lg" className="transition-colors duration-300" />
            <span className="min-w-0">
              <span className="block truncate font-display text-lg font-bold text-fg">{name.trim() || t("Nombre de la categoría", "Category name")}</span>
              <span className="text-sm text-fg-muted">{t(`Categoría de ${KIND_LABEL[kind].es}`, `Custom ${KIND_LABEL[kind].en} category`)}</span>
            </span>
          </div>

          {!category && (
            <SegmentedControl
              ariaLabel={t("Tipo de categoría", "Category type")}
              fullWidth
              value={kind}
              onChange={setKind}
              options={[
                { value: "expense", label: t("Gasto", "Expense") },
                { value: "income", label: t("Ingreso", "Income") },
              ]}
            />
          )}

          <Field label={t("Nombre", "Name")} error={errors.name}>
            <Input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setErrors((x) => ({ ...x, name: "" }));
              }}
              maxLength={40}
              autoComplete="off"
              placeholder={kind === "expense" ? t("Ej.: Gimnasio", "E.g. Gym") : t("Ej.: Clases particulares", "E.g. Private tuition")}
              data-autofocus={category ? undefined : ""}
            />
          </Field>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium text-fg">{t("Icono", "Icon")}</legend>
            <div
              role="radiogroup"
              aria-label={t("Icono", "Icon")}
              onKeyDown={(e) => radioGroupKeyDown(e, (i) => setIcon(CATEGORY_ICON_KEYS[i]))}
              className="grid grid-cols-6 gap-1.5 sm:grid-cols-8"
            >
              {CATEGORY_ICON_KEYS.map((key, i) => {
                const selected = key === icon;
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={radioTabIndex(i, (CATEGORY_ICON_KEYS as readonly string[]).indexOf(icon))}
                    aria-label={iconLabels[key] ?? key}
                    onClick={() => setIcon(key)}
                    className={cn(
                      "squircle grid aspect-square min-h-11 place-items-center transition-[background-color,color,transform] duration-200 ease-out-quart active:scale-90",
                      selected ? "text-white" : "bg-surface-sunken text-fg-muted hover:text-fg",
                    )}
                    style={selected ? { backgroundColor: color } : undefined}
                  >
                    <CategoryIcon name={key} className="size-5" />
                  </button>
                );
              })}
            </div>
            {errors.icon && <FieldError>{errors.icon}</FieldError>}
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium text-fg">{t("Color", "Colour")}</legend>
            <ColorSwatches value={color} onChange={setColor} />
            {errors.color && <FieldError>{errors.color}</FieldError>}
          </fieldset>

          {category && (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Trash2 />}
              onClick={() => setConfirmOpen(true)}
              className="self-center text-danger-fg hover:bg-danger/10 hover:text-danger-fg"
            >
              {t("Eliminar categoría", "Delete category")}
            </Button>
          )}
        </form>
      </Sheet>
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={remove}
        loading={deleting}
        title={t(`¿Eliminar «${category?.name ?? ""}»?`, `Delete “${category?.name ?? ""}”?`)}
        description={
          usage > 0
            ? t(
                `Sus ${usage} ${usage === 1 ? "movimiento pasará" : "movimientos pasarán"} a «${fallbackName}» y se quitará su presupuesto, si lo tiene.`,
                `Its ${usage} ${usage === 1 ? "transaction" : "transactions"} will move to “${fallbackName}”, and its budget, if any, will be removed.`,
              )
            : t(
                "No tiene movimientos. Se quitará también su presupuesto, si lo tiene.",
                "It has no transactions. Its budget, if any, will be removed too.",
              )
        }
        confirmLabel={t("Eliminar", "Delete")}
      />
    </>
  );
}
