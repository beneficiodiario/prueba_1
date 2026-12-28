"use client";

import { useState } from "react";
import { CircleAlert } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Checkbox, Chip, EmptyState, Money, Sheet } from "@/components/ui";
import { TagLine } from "@/features/rules/components/tag-dot";
import { tagsOf, type TagOption } from "@/features/rules/types";
import { categoryName, findCategory, type Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { CategoryPicker } from "../../components/category-picker";
import { CategoryTile } from "../../components/category-tile";
import type { SuggestedRow } from "../match";
import type { ReadFile } from "../read-file";
import type { RowIssue, RowProblem } from "../rows";

export interface ReviewRow extends Omit<SuggestedRow, "suggestion" | "categoryId"> {
  categoryId: string;
  /** Fecha del apunte al que se parece, o null. */
  repeatedOn: string | null;
  selected: boolean;
}

type Filter = "all" | "repeated" | "issues";
/** Un extracto puede traer miles de filas: se pintan por tandas. */
const PAGE = 50;

export interface ImportListProps {
  rows: ReviewRow[];
  issues: RowIssue[];
  source: ReadFile["source"];
  categories: Category[];
  tags: TagOption[];
  disabled: boolean;
  onMark: (indexes: number[], value: boolean) => void;
  onCategory: (group: string, categoryId: string) => void;
}

/** Vista previa: qué se importa, qué parece repetido y qué filas no se han podido leer. */
export function ImportList({ rows, issues, source, categories, tags, disabled, onMark, onCategory }: ImportListProps) {
  const { t, locale } = useI18n();
  const [wanted, setFilter] = useState<Filter>("all");
  const [shown, setShown] = useState(PAGE);
  const [editing, setEditing] = useState<{ open: boolean; row: ReviewRow | null }>({ open: false, row: null });

  const repeated = rows.filter((r) => r.repeatedOn !== null);
  // Al corregir una columna, el filtro elegido puede quedarse sin filas.
  const filter = (wanted === "repeated" && repeated.length === 0) || (wanted === "issues" && issues.length === 0) ? "all" : wanted;
  const visible = filter === "repeated" ? repeated : rows;
  const length = filter === "issues" ? issues.length : visible.length;
  const anySelected = visible.some((r) => r.selected);

  const changeFilter = (next: Filter) => {
    setFilter(next);
    setShown(PAGE);
  };
  const chip = (value: Filter, label: string, n: number) => (
    <Chip selected={filter === value} onClick={() => changeFilter(value)}>
      {label} · {n.toLocaleString(locale)}
    </Chip>
  );

  const editingRow = editing.row;
  const sameGroup = editingRow ? rows.filter((r) => r.group === editingRow.group).length : 0;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div role="group" aria-label={t("Filtrar filas", "Filter rows")} className="flex flex-wrap gap-2">
          {chip("all", t("Todos", "All"), rows.length)}
          {repeated.length > 0 && chip("repeated", t("Repetidos", "Repeated"), repeated.length)}
          {issues.length > 0 && chip("issues", t("Con error", "With errors"), issues.length)}
        </div>
        {filter !== "issues" && visible.length > 0 && (
          <Button variant="ghost" size="sm" className="ml-auto" disabled={disabled} onClick={() => onMark(visible.map((r) => r.index), !anySelected)}>
            {anySelected ? t("Desmarcar todos", "Untick all") : t("Marcar todos", "Tick all")}
          </Button>
        )}
      </div>

      {filter === "repeated" && (
        <p className="px-1 text-sm text-fg-muted">
          {t("Se parecen a algo que ya tienes apuntado. Marca los que sean distintos.", "They look like something you've already added. Tick the ones that are different.")}
        </p>
      )}
      {filter === "issues" && (
        <p className="px-1 text-sm text-fg-muted">
          {t("Estas filas no se importan. Si son muchas, revisa las columnas del archivo.", "These rows aren't imported. If there are many, check the file's columns.")}
        </p>
      )}

      {length === 0 ? (
        <EmptyState
          title={t("No hay movimientos que mostrar", "No transactions to show")}
          description={t("Prueba con otra cuenta o revisa las columnas del archivo.", "Try another account or check the file's columns.")}
          className="rounded-card border border-dashed border-line-strong"
        />
      ) : (
        <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
          {filter === "issues"
            ? issues.slice(0, shown).map((issue, i) => <IssueRow key={i} issue={issue} source={source} />)
            : visible.slice(0, shown).map((row) => (
                <PreviewRow
                  key={row.index}
                  row={row}
                  category={findCategory(row.categoryId, categories, row.kind)}
                  tags={tagsOf(row.tagIds, tags)}
                  disabled={disabled}
                  onMark={onMark}
                  onEdit={() => setEditing({ open: true, row })}
                />
              ))}
        </ul>
      )}
      {length > shown && (
        <Button variant="secondary" className="self-center" onClick={() => setShown((n) => n + PAGE)}>
          {t(`Ver más (${shown} de ${length.toLocaleString(locale)})`, `Show more (${shown} of ${length.toLocaleString(locale)})`)}
        </Button>
      )}

      <Sheet
        open={editing.open}
        onClose={() => setEditing((e) => ({ ...e, open: false }))}
        title={editingRow?.merchant ?? t("Categoría", "Category")}
        description={sameGroup > 1 ? t(`Se aplica a sus ${sameGroup} movimientos del archivo.`, `Applies to all ${sameGroup} of its transactions in the file.`) : undefined}
      >
        {editingRow && (
          <CategoryPicker
            categories={categories.filter((c) => c.kind === editingRow.kind)}
            value={rows.find((r) => r.index === editingRow.index)?.categoryId ?? null}
            onChange={(id) => {
              onCategory(editingRow.group, id);
              setEditing((e) => ({ ...e, open: false }));
            }}
            // Salir de aquí perdería lo revisado.
            manageHref={null}
          />
        )}
      </Sheet>
    </>
  );
}

interface PreviewRowProps {
  row: ReviewRow;
  category: Category;
  tags: TagOption[];
  disabled: boolean;
  onMark: ImportListProps["onMark"];
  onEdit: () => void;
}

function PreviewRow({ row, category, tags, disabled, onMark, onEdit }: PreviewRowProps) {
  const { t, locale, lang } = useI18n();
  const name = categoryName(category, lang);
  const title = row.merchant ?? name;
  return (
    <li className={cn("flex items-center gap-3 px-4 py-2 transition-opacity duration-150", !row.selected && "bg-surface-sunken/40")}>
      <Checkbox
        checked={row.selected}
        disabled={disabled}
        onCheckedChange={(value) => onMark([row.index], value)}
        aria-label={`${t("Importar", "Import")} ${title}, ${formatDate(row.date, "medium", locale)}`}
        className="-my-1 shrink-0"
      />
      <button
        type="button"
        disabled={disabled}
        onClick={onEdit}
        aria-label={t(`Cambiar categoría de ${title}: ${name}`, `Change category of ${title}: ${name}`)}
        className="shrink-0 rounded-[18px] transition-transform duration-150 ease-out-quart active:scale-[0.94]"
      >
        <CategoryTile category={category} />
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn("line-clamp-2 break-words text-[15px] font-medium leading-snug", row.selected ? "text-fg" : "text-fg-muted")}>{title}</p>
        <p className="text-sm text-fg-muted">
          {formatDate(row.date, "medium", locale)} · {name}
          {row.suggestedBy === "history" && ` (${t("sugerida", "suggested")})`}
          {row.suggestedBy === "rule" && ` (${t("por una regla", "from a rule")})`}
        </p>
        {tags.length > 0 && <TagLine tags={tags} className="mt-0.5" />}
        {row.repeatedOn && (
          <Badge tone="warning" size="sm" className="mt-1">
            {row.repeated
              ? t("Repetido en el archivo", "Repeated in the file")
              : t(`Ya apuntado el ${formatDate(row.repeatedOn, "short", locale)}`, `Already added on ${formatDate(row.repeatedOn, "short", locale)}`)}
          </Badge>
        )}
      </div>
      <Money
        cents={row.kind === "income" ? row.amountCents : -row.amountCents}
        currency={row.currency}
        signed
        className={cn("shrink-0 text-[15px] font-semibold", !row.selected ? "text-fg-muted" : row.kind === "income" ? "text-income" : "text-expense")}
      />
    </li>
  );
}

function IssueRow({ issue, source }: { issue: RowIssue; source: ReadFile["source"] }) {
  const { t } = useI18n();
  const problems: Record<RowProblem, string> = {
    date: t("No entendemos la fecha", "We can't read the date"),
    total: t("Es un total o un saldo, no un movimiento", "It's a total or a balance, not a transaction"),
    amount: t("No entendemos el importe", "We can't read the amount"),
    zero: t("El importe es cero", "The amount is zero"),
    both: t("Tiene cargo y abono a la vez", "It has both money out and money in"),
    currency: t("No conocemos la moneda", "We don't know the currency"),
    kind: t("No sabemos si es un gasto o un ingreso", "We can't tell if it's an expense or income"),
    status: t("No se completó: está pendiente, rechazado o anulado", "It wasn't completed: it's pending, declined or reversed"),
    cells: t("Tiene más columnas que la cabecera", "It has more columns than the header"),
  };
  const place = { csv: t("Línea", "Line"), sheet: t("Fila", "Row"), pdf: t("Página", "Page") }[source];
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <CircleAlert aria-hidden className="mt-0.5 size-[18px] shrink-0 text-danger-fg" />
      <div className="min-w-0">
        <p className="text-[15px] font-medium text-fg">
          {place} {issue.line}: {problems[issue.problem]}
        </p>
        <p className="break-words text-sm text-fg-muted">{issue.text}</p>
      </div>
    </li>
  );
}
