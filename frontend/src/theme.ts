import { useEffect, useState } from "react";

export type ThemeMode = "light" | "dark";

const media = typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;

function readStored(): ThemeMode | null {
  try {
    const t = localStorage.getItem("theme");
    return t === "light" || t === "dark" ? t : null;
  } catch {
    return null;
  }
}

export function currentTheme(): ThemeMode {
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "light" || attr === "dark") return attr;
  return media?.matches ? "dark" : "light";
}

const listeners = new Set<(m: ThemeMode) => void>();
function emit() {
  const m = currentTheme();
  listeners.forEach((l) => l(m));
  const meta = document.querySelectorAll('meta[name="theme-color"]');
  meta.forEach((el) => el.setAttribute("content", m === "dark" ? "#0e171e" : "#f5f1e8"));
}
media?.addEventListener("change", () => {
  if (!readStored()) emit();
});

export function setTheme(mode: ThemeMode) {
  document.documentElement.setAttribute("data-theme", mode);
  try {
    localStorage.setItem("theme", mode);
  } catch {
    /* private mode — theme still applies for this visit */
  }
  emit();
}

/** Current resolved theme; re-renders on OS change or toggle. */
export function useTheme(): ThemeMode {
  const [mode, setMode] = useState<ThemeMode>(() => (typeof document === "undefined" ? "light" : currentTheme()));
  useEffect(() => {
    listeners.add(setMode);
    return () => {
      listeners.delete(setMode);
    };
  }, []);
  return mode;
}

/** Resolve "var(--x)" strings (used in chart options) to the current computed value. */
export function cssVar(value: string): string {
  const m = value.match(/^var\((--[\w-]+)\)$/);
  if (!m) return value;
  return getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim() || value;
}
