"use client";

import { useId, useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { FieldError, IconButton, Input } from "@/components/ui";
import { createTagAction } from "../actions";
import { toTagOption, type TagOption } from "../types";

/** Crea una etiqueta escribiendo solo su nombre: el color se le asigna solo y se cambia en «Etiquetas». */
export function NewTagField({ onCreated, autoFocus = false }: { onCreated: (tag: TagOption) => void; autoFocus?: boolean }) {
  const createTag = useAction(createTagAction);
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const errorId = useId();

  function create() {
    if (pending || !name.trim()) return;
    startTransition(async () => {
      const result = await createTag({ name });
      if (!result.ok) {
        setError(result.fieldErrors?.name ?? result.error);
        return;
      }
      setName("");
      setError(null);
      onCreated(toTagOption(result.data));
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            // Va dentro de otros formularios: Intro crea la etiqueta, no guarda el movimiento.
            e.preventDefault();
            create();
          }}
          autoFocus={autoFocus}
          maxLength={30}
          autoComplete="off"
          enterKeyHint="done"
          aria-label={t("Nombre de la nueva etiqueta", "New tag name")}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          placeholder={t("Ej.: Vacaciones", "E.g. Holidays")}
        />
        <IconButton aria-label={t("Crear etiqueta", "Create tag")} variant="soft" size="md" onClick={create} disabled={pending || !name.trim()} className="shrink-0">
          <Plus />
        </IconButton>
      </div>
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}
