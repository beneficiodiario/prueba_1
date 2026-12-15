"use client";

import { Moon, Sun } from "lucide-react";
import { useCallback, useSyncExternalStore } from "react";
import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";

export type ThemePreference = "light" | "dark" | "system";

const STORAGE_KEY = "theme";
const EVENT = "controldiario:theme";

function readPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

function resolveDark(pref: ThemePreference): boolean {
  return pref === "dark" || (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
}

/** Cambia el tema y lo recuerda en este dispositivo. */
export function setThemePreference(pref: ThemePreference): void {
  try {
    if (pref === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    /* almacenamiento no disponible: se aplica solo en esta sesión */
  }
  const dark = resolveDark(pref);
  document.documentElement.classList.toggle("dark", dark);
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((m) => m.setAttribute("content", dark ? "#080c18" : "#ffffff"));
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(callback: () => void): () => void {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onSystemChange = () => {
    if (readPreference() === "system") {
      document.documentElement.classList.toggle("dark", media.matches);
    }
    callback();
  };
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  media.addEventListener("change", onSystemChange);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
    media.removeEventListener("change", onSystemChange);
  };
}

/** Preferencia de tema y si ahora mismo se ve oscuro. */
export function useTheme(): { preference: ThemePreference; isDark: boolean; setTheme: (p: ThemePreference) => void } {
  const preference = useSyncExternalStore(subscribe, readPreference, () => "system" as ThemePreference);
  const isDark = useSyncExternalStore(
    subscribe,
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
  const setTheme = useCallback((p: ThemePreference) => setThemePreference(p), []);
  return { preference, isDark, setTheme };
}

/** Botón redondo que alterna claro/oscuro. */
export function ThemeToggle({ className }: { className?: string }) {
  const { isDark, setTheme } = useTheme();
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      aria-label={isDark ? t("Cambiar a tema claro", "Switch to light theme") : t("Cambiar a tema oscuro", "Switch to dark theme")}
      title={isDark ? t("Tema claro", "Light theme") : t("Tema oscuro", "Dark theme")}
      className={cn(
        "relative inline-flex size-11 items-center justify-center rounded-full text-fg-muted",
        "transition-[background-color,color,transform] duration-200 hover:bg-surface-sunken hover:text-fg active:scale-90",
        className,
      )}
    >
      <Sun
        className={cn(
          "absolute size-5 transition-all duration-500 ease-out-expo",
          isDark ? "rotate-90 scale-0 opacity-0" : "rotate-0 scale-100 opacity-100",
        )}
      />
      <Moon
        className={cn(
          "absolute size-5 transition-all duration-500 ease-out-expo",
          isDark ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-0 opacity-0",
        )}
      />
    </button>
  );
}
