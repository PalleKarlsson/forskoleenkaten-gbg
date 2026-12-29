import type { RegistryEntry, SchoolEntry } from "../data/client.ts";
import { haversineKm } from "./geo.ts";

/** A school without a result this year still gets a pin if it has one this recent. */
export const OLDER_RESULT_YEARS = 3;
/** Register entries this close to a survey school are taken to be the same preschool. */
export const SAME_PLACE_KM = 0.15;

interface PinBase {
  key: string;
  lat: number;
  lng: number;
  name: string;
  fristaende: boolean;
}

export type Pin =
  /** Has a result for the selected year */
  | (PinBase & { kind: "current"; school: SchoolEntry })
  /** No result this year; school is its latest earlier result */
  | (PinBase & { kind: "older"; school: SchoolEntry })
  /** In SCB's register but no recent result; lastSchool is a long-ago result at the same place, if any */
  | (PinBase & { kind: "none"; reg: RegistryEntry; lastSchool: SchoolEntry | null });

/** Independent (non-municipal) preschools are filed under a "Fristående …" area. */
export function isFristaende(s: SchoolEntry): boolean {
  return /fristående/i.test(s.areaName);
}

const hasCoords = (s: SchoolEntry): s is SchoolEntry & { lat: number; lng: number } => s.lat != null && s.lng != null;

function schoolPin(kind: "current" | "older", s: SchoolEntry & { lat: number; lng: number }): Pin {
  return { kind, key: `s${s.id}`, lat: s.lat, lng: s.lng, name: s.name, fristaende: isFristaende(s), school: s };
}

/**
 * Every pin for the selected year: schools with a result that year, schools
 * whose latest result is from the last few years, and — in the latest year,
 * since the register is current — register preschools with neither nearby.
 */
export function buildPins(schools: SchoolEntry[], registry: RegistryEntry[], year: number, latestYear: number): Pin[] {
  const pins: Pin[] = [];
  const thisYear = new Set<number>();
  for (const s of schools) {
    if (s.year !== year) continue;
    thisYear.add(s.id);
    if (hasCoords(s)) pins.push(schoolPin("current", s));
  }

  // Latest result per school up to the selected year
  const latest = new Map<number, SchoolEntry & { lat: number; lng: number }>();
  for (const s of schools) {
    if (s.year > year || !hasCoords(s)) continue;
    const prev = latest.get(s.id);
    if (!prev || s.year > prev.year) latest.set(s.id, s);
  }
  for (const s of latest.values()) {
    if (!thisYear.has(s.id) && s.year >= year - OLDER_RESULT_YEARS) pins.push(schoolPin("older", s));
  }

  if (year === latestYear) {
    const surveyPins = pins.slice();
    const near = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => haversineKm(a.lat, a.lng, b.lat, b.lng) <= SAME_PLACE_KM;
    registry.forEach((r, i) => {
      if (surveyPins.some((p) => near(p, r))) return;
      let lastSchool: SchoolEntry | null = null;
      for (const s of latest.values()) {
        if (near(s, r) && (!lastSchool || s.year > lastSchool.year)) lastSchool = s;
      }
      pins.push({ kind: "none", key: `r${i}`, lat: r.lat, lng: r.lng, name: r.name, fristaende: r.fristaende, reg: r, lastSchool });
    });
  }
  return pins;
}
