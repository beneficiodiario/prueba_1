"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Lock, Plus, Shapes, Trash2 } from "lucide-react";
import { CHART_COLORS } from "@/components/charts";
import { CategoryIcon } from "@/components/category-icon";
import { Button, ConfirmDialog, EmptyState, Field, FieldError, Input, PageHeader, SegmentedControl, Sheet, toast } from "@/components/ui";
import { CATEGORY_ICON_KEYS, DEFAULT_CATEGORIES, FALLBACK_CATEGORY, type Category, type CategoryKind } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { routes } from "@/lib/site";
import { createCategoryAction, deleteCategoryAction, updateCategoryAction } from "../actions";
import { CategoryTile } from "./category-tile";
import { radioGroupKeyDown, radioTabIndex } from "./radio-keys";

export interface CategoriesViewProps {
  /** Solo las personalizadas del usuario. */
  custom: Category[];
  /** Número de movimientos por categoría personalizada. */
  usage: Record<string, number>;
}

type Editing = { open: boolean; category: Category | null; kind: CategoryKind };

const KIND_LABEL: Record<CategoryKind, string> = { expense: "gasto", income: "ingreso" };

const ICON_LABELS: Record<string, string> = {
  "shopping-cart": "Carrito", utensils: "Cubiertos", bus: "Autobús", fuel: "Gasolinera", home: "Casa", zap: "Rayo",
  "heart-pulse": "Salud", ticket: "Entrada", "shopping-bag": "Bolsa", repeat: "Repetición", plane: "Avión",
  "graduation-cap": "Birrete", shield: "Escudo", landmark: "Edificio oficial", "paw-print": "Huella", gift: "Regalo",
  tag: "Etiqueta", briefcase: "Maletín", laptop: "Portátil", "trending-up": "Gráfica", key: "Llave", undo: "Devolución",
  coffee: "Café", car: "Coche", baby: "Bebé", dumbbell: "Pesa", music: "Música", gamepad: "Mando", book: "Libro",
  scissors: "Tijeras", wrench: "Llave inglesa", smartphone: "Móvil", shirt: "Camiseta", wine: "Copa", pill: "Pastilla",
  bike: "Bicicleta", train: "Tren", building: "Edificio", "piggy-bank": "Hucha", banknote: "Billete",
};

const COLOR_LABELS = ["Cian", "Azul océano", "Esmeralda", "Ámbar", "Índigo", "Rosa", "Violeta", "Verde azulado", "Naranja", "Pizarra"];

export function CategoriesView({ custom, usage }: CategoriesViewProps) {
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
        title="Categorías"
        subtitle="Crea las tuyas para ordenar tus movimientos a tu manera"
        back={{ href: routes.transactions, label: "Movimientos" }}
        actions={
          <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => open(null)}>
            Nueva
          </Button>
        }
        className="pb-4"
      />

      <SegmentedControl
        ariaLabel="Tipo de categoría"
        fullWidth
        className="mb-5 sm:w-80"
        value={kind}
        onChange={setKind}
        options={[
          { value: "expense", label: "Gastos" },
          { value: "income", label: "Ingresos" },
        ]}
      />

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
        <section aria-labelledby="cat-mine" className="flex flex-col gap-2">
          <h2 id="cat-mine" className="px-1 text-sm font-semibold text-fg-muted">
            Tus categorías
          </h2>
          {mine.length === 0 ? (
            <EmptyState
              icon={<Shapes />}
              title={`Sin categorías de ${KIND_LABEL[kind]} propias`}
              description="Añade las que echas en falta, con su icono y su color."
              action={
                <Button variant="secondary" leftIcon={<Plus />} onClick={() => open(null)}>
                  Crear categoría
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
                        {usage[c.id] ? `${usage[c.id]} ${usage[c.id] === 1 ? "movimiento" : "movimientos"}` : "Sin movimientos"}
                      </span>
                    </span>
                    <span className="text-sm font-medium text-brand-fg">Editar</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="cat-presets" className="flex flex-col gap-2">
          <h2 id="cat-presets" className="flex items-center gap-1.5 px-1 text-sm font-semibold text-fg-muted">
            <Lock aria-hidden className="size-3.5" />
            Predefinidas
          </h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
            {presets.map((c) => (
              <li key={c.id} className="flex min-h-14 items-center gap-2.5 rounded-card bg-surface-sunken/70 px-3 py-2">
                <CategoryTile category={c} size="sm" />
                <span className="line-clamp-2 text-sm leading-tight text-fg">{c.name}</span>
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

  const fallbackName = DEFAULT_CATEGORIES.find((c) => c.id === FALLBACK_CATEGORY[kind])?.name ?? "Otros";

  function submit() {
    if (!name.trim()) {
      setErrors({ name: "Ponle un nombre." });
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
      toast.success(category ? "Categoría guardada" : "Categoría creada", { description: result.data.name });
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
    toast.success("Categoría eliminada", {
      description: n > 0 ? `${n} ${n === 1 ? "movimiento pasó" : "movimientos pasaron"} a «${fallbackName}».` : undefined,
    });
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={pending ? () => {} : onClose}
        title={category ? "Editar categoría" : "Nueva categoría"}
        footer={
          <Button type="submit" form={formId} size="lg" fullWidth loading={pending}>
            {category ? "Guardar cambios" : "Crear categoría"}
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
              <span className="block truncate font-display text-lg font-bold text-fg">{name.trim() || "Nombre de la categoría"}</span>
              <span className="text-sm text-fg-muted">Categoría de {KIND_LABEL[kind]}</span>
            </span>
          </div>

          {!category && (
            <SegmentedControl
              ariaLabel="Tipo de categoría"
              fullWidth
              value={kind}
              onChange={setKind}
              options={[
                { value: "expense", label: "Gasto" },
                { value: "income", label: "Ingreso" },
              ]}
            />
          )}

          <Field label="Nombre" error={errors.name}>
            <Input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setErrors((x) => ({ ...x, name: "" }));
              }}
              maxLength={40}
              autoComplete="off"
              placeholder={kind === "expense" ? "Ej.: Gimnasio" : "Ej.: Clases particulares"}
              data-autofocus={category ? undefined : ""}
            />
          </Field>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium text-fg">Icono</legend>
            <div
              role="radiogroup"
              aria-label="Icono"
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
                    aria-label={ICON_LABELS[key] ?? key}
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
            <legend className="mb-2 text-sm font-medium text-fg">Color</legend>
            <div
              role="radiogroup"
              aria-label="Color"
              onKeyDown={(e) => radioGroupKeyDown(e, (i) => setColor(CHART_COLORS[i]))}
              className="flex flex-wrap gap-2.5"
            >
              {CHART_COLORS.map((c, i) => {
                const selected = c.toLowerCase() === color.toLowerCase();
                return (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={radioTabIndex(i, CHART_COLORS.findIndex((x) => x.toLowerCase() === color.toLowerCase()))}
                    aria-label={COLOR_LABELS[i] ?? `Color ${i + 1}`}
                    onClick={() => setColor(c)}
                    className={cn(
                      "grid size-11 place-items-center rounded-full transition-transform duration-300 ease-spring active:scale-90",
                      selected && "scale-110 ring-2 ring-fg/80 ring-offset-2 ring-offset-surface",
                    )}
                    style={{ backgroundColor: c }}
                  >
                    {selected && <Check aria-hidden className="size-5 text-white" strokeWidth={3} />}
                  </button>
                );
              })}
            </div>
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
              Eliminar categoría
            </Button>
          )}
        </form>
      </Sheet>
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={remove}
        loading={deleting}
        title={`¿Eliminar «${category?.name ?? ""}»?`}
        description={
          usage > 0
            ? `Sus ${usage} ${usage === 1 ? "movimiento pasará" : "movimientos pasarán"} a «${fallbackName}» y se quitará su presupuesto, si lo tiene.`
            : "No tiene movimientos. Se quitará también su presupuesto, si lo tiene."
        }
        confirmLabel="Eliminar"
      />
    </>
  );
}
