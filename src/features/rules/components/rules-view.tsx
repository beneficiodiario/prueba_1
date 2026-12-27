"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Ellipsis, History, Pencil, Plus, Store, Tags, Trash2, Undo2, Wand2 } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, ConfirmDialog, EmptyState, IconButton, IconTile, Menu, PageHeader, SegmentedControl, Switch, toast } from "@/components/ui";
import type { AccountOption } from "@/features/accounts/calc";
import { CategoryTile } from "@/features/transactions/components/category-tile";
import { useUrlParams } from "@/features/transactions/components/use-url-params";
import type { Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import type { RuleRun, TransactionRule } from "@/lib/db/schema";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { deleteRuleAction, moveRuleAction, previewRuleAction, setRuleEnabledAction } from "../actions";
import { describeActions, describeConditions, ruleProblem, ruleTitle, type RuleContext } from "../describe";
import type { RuleDraftInput } from "../suggest";
import type { RulePreview, TagOption } from "../types";
import { RuleSheet, useUndoRun } from "./rule-sheet";
import { TagDot } from "./tag-dot";
import { TagSheet } from "./tag-sheet";

export type RulesTab = "reglas" | "etiquetas";

export interface RulesViewProps {
  /** Por prioridad. */
  rules: TransactionRule[];
  tags: TagOption[];
  /** Movimientos que llevan cada etiqueta. */
  usage: Record<string, number>;
  categories: Category[];
  accounts: AccountOption[];
  baseCurrency: string;
  /** Última regla aplicada a lo que ya había, si aún se puede deshacer. */
  lastRun: RuleRun | null;
  /** Regla propuesta a partir del movimiento de la URL: se abre al entrar. */
  draft: RuleDraftInput | null;
  /** En móvil se ve una de las dos listas. */
  tab: RulesTab;
}

type RuleSheetState = { open: boolean; session: number; rule: TransactionRule | null; draft: RuleDraftInput | null; preview: RulePreview | null };
type TagSheetState = { open: boolean; session: number; tag: TagOption | null };

export function RulesView({ rules, tags, usage, categories, accounts, baseCurrency, lastRun, draft, tab }: RulesViewProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const router = useRouter();
  const { update } = useUrlParams();
  const [ruleSheet, setRuleSheet] = useState<RuleSheetState>({ open: draft !== null, session: 0, rule: null, draft, preview: null });
  const [tagSheet, setTagSheet] = useState<TagSheetState>({ open: false, session: 0, tag: null });
  const [removing, setRemoving] = useState<TransactionRule | null>(null);
  const [busy, setBusy] = useState(false);
  const ctx: RuleContext = { categories, tags, accounts };

  const openRule = (rule: TransactionRule | null, preview: RulePreview | null = null) =>
    setRuleSheet((s) => ({ open: true, session: s.session + 1, rule, draft: null, preview }));
  const openTag = (tag: TagOption | null) => setTagSheet((s) => ({ open: true, session: s.session + 1, tag }));

  /** Una acción sin formulario: avisa si falla y vuelve a cargar la lista. */
  async function run<T>(action: Promise<ActionResult<T>>): Promise<T | null> {
    setBusy(true);
    const result = await action;
    setBusy(false);
    router.refresh();
    if (result.ok) return result.data;
    toast.error(result.error);
    return null;
  }

  async function applyToExisting(rule: TransactionRule) {
    const preview = await run(previewRuleAction(rule.id));
    if (!preview) return;
    if (preview.count > 0) openRule(rule, preview);
    else toast.info(t("No hay nada que cambiar", "Nothing to change"), { description: t("Tus movimientos ya están como dice la regla.", "Your transactions already match the rule.") });
  }

  async function remove() {
    if (!removing) return;
    setBusy(true);
    const result = await deleteRuleAction(removing.id);
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setRemoving(null);
    router.refresh();
    toast.success(t("Regla eliminada", "Rule deleted"));
  }

  return (
    <>
      <PageHeader
        title={t("Reglas y etiquetas", "Rules and tags")}
        subtitle={t("Para que lo que apuntas se ordene solo", "So whatever you add sorts itself")}
        back={{ href: routes.transactions, label: t("Movimientos", "Transactions") }}
        className="pb-4"
      />

      <SegmentedControl<RulesTab>
        ariaLabel={t("Qué quieres ver", "What to show")}
        fullWidth
        className="mb-5 lg:hidden"
        value={tab}
        onChange={(next) => update({ ver: next === "reglas" ? null : next })}
        options={[
          { value: "reglas", label: t("Reglas", "Rules") },
          { value: "etiquetas", label: t("Etiquetas", "Tags") },
        ]}
      />

      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <section aria-labelledby="reglas-titulo" className={cn("min-w-0 flex-col gap-3 lg:flex", tab === "reglas" ? "flex" : "hidden")}>
          <SectionTitle id="reglas-titulo" title={t("Reglas", "Rules")}>
            {rules.length > 0 && (
              <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => openRule(null)}>
                {t("Nueva regla", "New rule")}
              </Button>
            )}
          </SectionTitle>
          {lastRun && <LastRunCard run={lastRun} />}
          {rules.length === 0 ? (
            <EmptyState
              icon={<Wand2 />}
              title={t("Aún no tienes reglas", "No rules yet")}
              description={t(
                "Una regla pone la categoría y las etiquetas por ti: «si el comercio contiene Mercadona, es Supermercado».",
                "A rule sets the category and tags for you: “if the merchant contains Tesco, it's Groceries”.",
              )}
              action={
                <Button leftIcon={<Plus strokeWidth={2.6} />} onClick={() => openRule(null)}>
                  {t("Crear una regla", "Create a rule")}
                </Button>
              }
              className="rounded-card border border-dashed border-line-strong py-8"
            />
          ) : (
            <>
              {rules.length > 1 && (
                <p className="px-1 text-sm text-fg-muted">{t("Si dos reglas chocan, manda la que está más arriba.", "If two rules clash, the one higher up wins.")}</p>
              )}
              <ol className="divide-y divide-line/80 rounded-card border border-line bg-surface shadow-e1">
                {rules.map((rule, i) => {
                  const title = ruleTitle(rule, ctx, i18n);
                  const problem = ruleProblem(rule, ctx, i18n);
                  const conditions = describeConditions(rule, ctx, i18n);
                  const then = describeActions(rule, ctx, i18n).join(", ");
                  return (
                    <li key={rule.id} className="flex items-center gap-1 pr-2">
                      <button
                        type="button"
                        onClick={() => openRule(rule)}
                        className="flex min-h-[68px] min-w-0 flex-1 items-center gap-3 rounded-card py-3 pl-4 pr-2 text-left transition-colors hover:bg-surface-sunken/70 focus-visible:-outline-offset-2"
                      >
                        {/* En móvil, el sitio es para el texto: con el interruptor y el menú queda poco. */}
                        <RuleTile rule={rule} categories={categories} className={cn("transition-opacity max-sm:hidden", !rule.enabled && "opacity-45")} />
                        <span className="min-w-0 flex-1">
                          <span className={cn("block text-[15px] font-medium leading-snug [overflow-wrap:anywhere]", rule.enabled ? "text-fg" : "text-fg-muted")}>{title}</span>
                          <span className="mt-0.5 block text-sm leading-snug text-fg-muted [overflow-wrap:anywhere]">
                            {conditions}
                            {rule.name && then ? ` → ${then}` : ""}
                          </span>
                          {problem && <span className="mt-1 block text-sm leading-snug text-warning-fg">{problem}</span>}
                          <span className="sr-only">{t(" · Editar", " · Edit")}</span>
                        </span>
                      </button>
                      <Switch
                        checked={rule.enabled}
                        disabled={busy}
                        onCheckedChange={(on) => void run(setRuleEnabledAction(rule.id, on))}
                        aria-label={t(`Activa: ${title}`, `On: ${title}`)}
                      />
                      <Menu
                        label={t(`Opciones de ${title}`, `Options for ${title}`)}
                        trigger={(p) => (
                          <IconButton {...p} aria-label={t(`Opciones de ${title}`, `Options for ${title}`)}>
                            <Ellipsis />
                          </IconButton>
                        )}
                        items={[
                          { label: t("Editar", "Edit"), icon: <Pencil />, onSelect: () => openRule(rule) },
                          { label: t("Aplicar a los que ya tienes", "Apply to existing ones"), icon: <History />, disabled: !rule.enabled || busy, onSelect: () => void applyToExisting(rule) },
                          { label: t("Subir", "Move up"), icon: <ArrowUp />, disabled: i === 0 || busy, onSelect: () => void run(moveRuleAction(rule.id, "up")) },
                          { label: t("Bajar", "Move down"), icon: <ArrowDown />, disabled: i === rules.length - 1 || busy, onSelect: () => void run(moveRuleAction(rule.id, "down")) },
                          { label: t("Eliminar", "Delete"), icon: <Trash2 />, tone: "danger", onSelect: () => setRemoving(rule) },
                        ]}
                      />
                    </li>
                  );
                })}
              </ol>
            </>
          )}
        </section>

        <section aria-labelledby="etiquetas-titulo" className={cn("min-w-0 flex-col gap-3 lg:flex", tab === "etiquetas" ? "flex" : "hidden")}>
          <SectionTitle id="etiquetas-titulo" title={t("Etiquetas", "Tags")}>
            {tags.length > 0 && (
              <Button size="sm" variant="secondary" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => openTag(null)}>
                {t("Nueva etiqueta", "New tag")}
              </Button>
            )}
          </SectionTitle>
          {tags.length === 0 ? (
            <EmptyState
              icon={<Tags />}
              title={t("Aún no tienes etiquetas", "No tags yet")}
              description={t("Sirven para juntar gastos de varias categorías: un viaje, la reforma, el coche…", "Use them to group spending across categories: a trip, the renovation, the car…")}
              action={
                <Button variant="secondary" leftIcon={<Plus />} onClick={() => openTag(null)}>
                  {t("Crear una etiqueta", "Create a tag")}
                </Button>
              }
              className="rounded-card border border-dashed border-line-strong py-8"
            />
          ) : (
            <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
              {tags.map((tag) => {
                const n = usage[tag.id] ?? 0;
                return (
                  <li key={tag.id}>
                    <button
                      type="button"
                      onClick={() => openTag(tag)}
                      className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-surface-sunken/70 focus-visible:-outline-offset-2"
                    >
                      <TagDot color={tag.color} className="size-3.5" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium text-fg">{tag.name}</span>
                        <span className="block text-sm text-fg-muted">
                          {n === 0 ? t("Sin movimientos", "No transactions") : `${n} ${n === 1 ? t("movimiento", "transaction") : t("movimientos", "transactions")}`}
                        </span>
                      </span>
                      <span className="text-sm font-medium text-brand-fg">{t("Editar", "Edit")}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <RuleSheet
        key={`regla-${ruleSheet.session}`}
        open={ruleSheet.open}
        onClose={() => {
          setRuleSheet((s) => ({ ...s, open: false }));
          // Al recargar o volver atrás no se abre otra vez la regla que ya se ha visto.
          if (ruleSheet.draft) update({ movimiento: null });
        }}
        rule={ruleSheet.rule}
        draft={ruleSheet.draft}
        preview={ruleSheet.preview}
        categories={categories}
        tags={tags}
        accounts={accounts}
        baseCurrency={baseCurrency}
      />
      <TagSheet
        key={`etiqueta-${tagSheet.session}`}
        open={tagSheet.open}
        onClose={() => setTagSheet((s) => ({ ...s, open: false }))}
        tag={tagSheet.tag}
        tags={tags}
        usage={tagSheet.tag ? (usage[tagSheet.tag.id] ?? 0) : 0}
      />
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => void remove()}
        loading={busy}
        title={t("¿Eliminar esta regla?", "Delete this rule?")}
        description={t("Dejará de aplicarse a lo nuevo. Los movimientos que ya cambió se quedan como están.", "It will stop applying to new transactions. The ones it already changed stay as they are.")}
        confirmLabel={t("Eliminar", "Delete")}
      />
    </>
  );
}

function SectionTitle({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <h2 id={id} className="px-1 font-display text-lg font-bold text-fg">
        {title}
      </h2>
      {children}
    </div>
  );
}

/** Icono de lo principal que hace la regla. */
function RuleTile({ rule, categories, className }: { rule: TransactionRule; categories: Category[]; className?: string }) {
  const category = categories.find((c) => c.id === rule.actions.categoryId);
  if (category) return <CategoryTile category={category} className={className} />;
  return <IconTile icon={rule.actions.tagIds.length > 0 || !rule.actions.merchant ? <Tags /> : <Store />} className={className} />;
}

function LastRunCard({ run }: { run: RuleRun }) {
  const { t } = useI18n();
  const undo = useUndoRun();
  const [pending, setPending] = useState(false);
  return (
    <Card padding="sm" className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <p className="min-w-48 flex-1 text-sm text-fg-muted">
        <span className="font-medium text-fg [overflow-wrap:anywhere]">{run.ruleName}</span>{" "}
        {t(`cambió ${run.count} ${run.count === 1 ? "movimiento" : "movimientos"} que ya tenías.`, `changed ${run.count} ${run.count === 1 ? "transaction" : "transactions"} you already had.`)}
      </p>
      <Button
        variant="soft"
        size="sm"
        leftIcon={<Undo2 />}
        loading={pending}
        onClick={() => {
          setPending(true);
          void undo(run.id).finally(() => setPending(false));
        }}
      >
        {t("Deshacer", "Undo")}
      </Button>
    </Card>
  );
}
