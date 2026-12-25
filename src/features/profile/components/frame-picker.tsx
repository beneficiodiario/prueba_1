"use client";

import { useState } from "react";
import { Check, Clock, Gift, Lock, Sparkles } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Sheet } from "@/components/ui";
import { cn } from "@/lib/cn";
import { DAILY_ENABLED } from "@/lib/site";
import { FRAMES, FRAME_GROUPS, frameName, type Frame, type FrameId, type FrameState } from "../catalog";
import type { MilestoneProgress } from "../types";
import { frameHowTo, frameStatusLabel } from "../ui-logic";
import { AvatarFrame } from "./avatar-frame";

export interface FramePickerProps {
  frames: { id: FrameId; state: FrameState }[];
  current: FrameId;
  milestones: MilestoneProgress[];
  name: string;
  photo: string | null;
  /** Marco que se está guardando o reclamando (muestra el estado ocupado). */
  busy: FrameId | null;
  onUse: (id: FrameId) => void;
  onClaim: (id: FrameId) => void;
}

const STATE_ICON: Partial<Record<FrameState, typeof Lock>> = {
  bloqueado: Lock,
  proximamente: Clock,
  reclamable: Sparkles,
};

/** Los de nivel solo se consiguen con las metas diarias: sin ellas no se enseñan. */
const GROUPS = FRAME_GROUPS.filter((g) => DAILY_ENABLED || g.id !== "nivel");

/** Selector de marcos agrupado: gratis, hitos, eventos, regalos y tienda. */
export function FramePicker({ frames, current, milestones, name, photo, busy, onUse, onClaim }: FramePickerProps) {
  const { t, lang } = useI18n();
  const [detail, setDetail] = useState<Frame | null>(null);
  const stateOf = (id: FrameId): FrameState => frames.find((f) => f.id === id)?.state ?? "bloqueado";
  const detailState = detail ? stateOf(detail.id) : "bloqueado";

  function onTile(frame: Frame) {
    const state = stateOf(frame.id);
    if (state === "disponible") {
      if (frame.id !== current) onUse(frame.id);
      return;
    }
    setDetail(frame);
  }

  return (
    <div className="flex flex-col gap-7">
      {GROUPS.map((group) => {
        const items = FRAMES.filter((f) => f.group === group.id);
        if (items.length === 0) return null;
        const headingId = `marcos-${group.id}`;
        const allSoon = items.every((f) => stateOf(f.id) === "proximamente");
        return (
          <section key={group.id} aria-labelledby={headingId}>
            <div className="mb-3 px-1">
              <h3 id={headingId} className="font-display text-base font-bold text-fg">
                {t(group.title, group.titleEn)}
              </h3>
              <p className="text-sm text-fg-muted">
                {t(group.hint, group.hintEn)}
                {allSoon && t(" Próximamente.", " Coming soon.")}
              </p>
            </div>
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {items.map((frame) => {
                const state = stateOf(frame.id);
                const inUse = frame.id === current;
                const usable = state === "disponible";
                const Icon = inUse ? Check : STATE_ICON[state];
                const status = frameStatusLabel(state, inUse, lang);
                return (
                  <li key={frame.id}>
                    <button
                      type="button"
                      onClick={() => onTile(frame)}
                      aria-pressed={usable ? inUse : undefined}
                      aria-busy={busy === frame.id || undefined}
                      data-frame-option={frame.id}
                      className={cn(
                        "group relative flex h-full w-full flex-col items-center gap-1.5 rounded-card border px-1.5 pb-2.5 pt-3 text-center",
                        "transition-[border-color,background-color,transform,box-shadow] duration-200 ease-out-quart active:scale-[0.97]",
                        inUse
                          ? "border-brand-500 bg-brand-500/10 shadow-glow"
                          : "border-line bg-surface hover:border-line-strong hover:shadow-e2",
                        state === "reclamable" && !inUse && "border-warning/60 bg-warning/8",
                        busy === frame.id && "opacity-60",
                      )}
                    >
                      <span className={cn("relative", !usable && state !== "reclamable" && "opacity-55 grayscale-[35%]")}>
                        <AvatarFrame frameId={frame.id} size={64} name={name} src={photo} decorative />
                      </span>
                      <span className="line-clamp-2 text-[13px] font-semibold leading-tight text-fg">{frameName(frame, lang)}</span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 text-xs leading-tight",
                          inUse ? "font-semibold text-brand-fg" : state === "reclamable" ? "font-semibold text-warning-fg" : "text-fg-subtle",
                        )}
                      >
                        {Icon && <Icon aria-hidden className="size-3.5 shrink-0" />}
                        {status}
                      </span>
                      {!usable && <span className="sr-only">{t(". Ver detalles", ". See details")}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <Sheet
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={detail ? t(`Marco «${detail.name}»`, `“${frameName(detail, lang)}” frame`) : ""}
        footer={
          detail && detailState === "reclamable" ? (
            <Button
              fullWidth
              size="lg"
              leftIcon={<Gift aria-hidden />}
              loading={busy === detail.id}
              onClick={() => {
                onClaim(detail.id);
                setDetail(null);
              }}
              data-autofocus=""
            >
              {t("Conseguir y usar", "Get and use")}
            </Button>
          ) : (
            <Button fullWidth size="lg" variant="secondary" onClick={() => setDetail(null)} data-autofocus="">
              {t("Entendido", "Got it")}
            </Button>
          )
        }
      >
        {detail && (
          <div className="flex flex-col items-center gap-4 pb-2 text-center">
            <AvatarFrame frameId={detail.id} size={140} name={name} src={photo} decorative />
            <Badge tone={detailState === "reclamable" ? "warning" : detailState === "proximamente" ? "info" : "neutral"}>
              {frameStatusLabel(detailState, false, lang)}
            </Badge>
            <p className="max-w-sm text-[15px] leading-relaxed text-fg-muted">{frameHowTo(detail, detailState, milestones, lang)}</p>
          </div>
        )}
      </Sheet>
    </div>
  );
}
