"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Chip } from "@/components/ui";
import { MAX_TAGS_PER_TRANSACTION } from "../limits";
import type { TagOption } from "../types";
import { NewTagField } from "./new-tag-field";
import { TagDot } from "./tag-dot";

/** Con más etiquetas, el resto se despliega: el formulario no puede empezar por una pared de botones. */
const VISIBLE = 12;

export interface TagPickerProps {
  tags: readonly TagOption[];
  value: readonly string[];
  /** Pone o quita una etiqueta. */
  onToggle: (id: string) => void;
  /** Id del título visible. */
  labelledBy: string;
}

/** Elige varias etiquetas y permite crear una nueva sin salir del formulario. */
export function TagPicker({ tags, value, onToggle, labelledBy }: TagPickerProps) {
  const { t } = useI18n();
  // Recién creadas aquí: se ven ya, sin esperar a que la página vuelva a cargar la lista.
  const [created, setCreated] = useState<TagOption[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [adding, setAdding] = useState(false);

  const all = [...tags, ...created.filter((c) => !tags.some((tag) => tag.id === c.id))];
  const visible = expanded || all.length <= VISIBLE ? all : all.filter((tag, i) => i < VISIBLE || value.includes(tag.id));
  const full = value.length >= MAX_TAGS_PER_TRANSACTION;

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-labelledby={labelledBy} className="flex flex-wrap gap-2">
        {visible.map((tag) => {
          const selected = value.includes(tag.id);
          return (
            <Chip
              key={tag.id}
              selected={selected}
              disabled={full && !selected}
              onClick={() => onToggle(tag.id)}
              icon={<TagDot color={tag.color} />}
              className="max-w-full disabled:opacity-50"
            >
              <span className="truncate">{tag.name}</span>
            </Chip>
          );
        })}
        {visible.length < all.length && (
          <Chip onClick={() => setExpanded(true)} aria-pressed={undefined}>{t(`Ver las ${all.length}`, `Show all ${all.length}`)}</Chip>
        )}
        {!adding && (
          <Chip onClick={() => setAdding(true)} icon={<Plus aria-hidden />} aria-pressed={undefined} className="border-dashed">
            {t("Nueva etiqueta", "New tag")}
          </Chip>
        )}
      </div>
      {adding && (
        <NewTagField
          autoFocus
          onCreated={(tag) => {
            setCreated((prev) => [...prev, tag]);
            onToggle(tag.id);
          }}
        />
      )}
      {full && (
        <p className="text-sm text-fg-subtle">
          {t(`Un movimiento puede llevar hasta ${MAX_TAGS_PER_TRANSACTION} etiquetas.`, `A transaction can have up to ${MAX_TAGS_PER_TRANSACTION} tags.`)}
        </p>
      )}
    </div>
  );
}
