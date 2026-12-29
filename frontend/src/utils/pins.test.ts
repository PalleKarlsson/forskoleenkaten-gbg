import { describe, expect, it } from "vitest";
import { buildPins } from "./pins.ts";
import type { RegistryEntry, SchoolEntry } from "../data/client.ts";

const school = (id: number, year: number, lat: number | null, lng: number | null, extra: Partial<SchoolEntry> = {}): SchoolEntry => ({
  id,
  areaId: 1,
  year,
  name: `School ${id}`,
  areaName: "Centrum 1",
  reportId: id * 1000 + year,
  avgMean: 4,
  avgNormalized: 75,
  respondents: 10,
  responseRate: 50,
  lat,
  lng,
  ...extra,
});

const reg = (name: string, lat: number, lng: number, fristaende = false): RegistryEntry => ({ name, address: "", lat, lng, fristaende });

// ~0.001° latitude ≈ 111 m, 0.01° ≈ 1.1 km
const kinds = (pins: ReturnType<typeof buildPins>) => pins.map((p) => `${p.kind}:${p.key}`).sort();

describe("buildPins", () => {
  it("shows this year's schools as current pins", () => {
    const pins = buildPins([school(1, 2026, 57.7, 11.9)], [], 2026, 2026);
    expect(kinds(pins)).toEqual(["current:s1"]);
  });

  it("shows a school without a result this year, but with one in the last 3 years, as an older pin", () => {
    const schools = [school(1, 2026, 57.7, 11.9), school(2, 2023, 57.71, 11.9), school(2, 2025, 57.71, 11.9)];
    const pins = buildPins(schools, [], 2026, 2026);
    expect(kinds(pins)).toEqual(["current:s1", "older:s2"]);
    const older = pins.find((p) => p.kind === "older")!;
    expect(older.kind === "older" && older.school.year).toBe(2025);
  });

  it("drops schools whose latest result is older than 3 years", () => {
    const pins = buildPins([school(1, 2022, 57.7, 11.9)], [], 2026, 2026);
    expect(pins).toEqual([]);
  });

  it("only looks back from the selected year, never forward", () => {
    const pins = buildPins([school(1, 2025, 57.7, 11.9)], [], 2024, 2026);
    expect(pins).toEqual([]);
  });

  it("shows register preschools with no pin within 150 m as gray pins, in the latest year only", () => {
    const schools = [school(1, 2026, 57.7, 11.9)];
    const registry = [reg("Near", 57.7005, 11.9), reg("Far", 57.72, 11.9)];
    expect(kinds(buildPins(schools, registry, 2026, 2026))).toEqual(["current:s1", "none:r1"]);
    expect(kinds(buildPins(schools, registry, 2025, 2026))).toEqual([]);
  });

  it("a register preschool next to an older pin is not shown again as gray", () => {
    const pins = buildPins([school(1, 2025, 57.7, 11.9)], [reg("Same", 57.7003, 11.9)], 2026, 2026);
    expect(kinds(pins)).toEqual(["older:s1"]);
  });

  it("links a gray pin to a long-ago result at the same place", () => {
    const pins = buildPins([school(1, 2009, 57.7, 11.9)], [reg("Old", 57.7002, 11.9)], 2026, 2026);
    expect(pins).toHaveLength(1);
    const p = pins[0];
    expect(p.kind).toBe("none");
    expect(p.kind === "none" && p.lastSchool?.year).toBe(2009);
  });

  it("marks independent preschools", () => {
    const schools = [school(1, 2026, 57.7, 11.9, { areaName: "Fristående" })];
    const pins = buildPins(schools, [reg("Coop", 57.75, 11.9, true)], 2026, 2026);
    expect(pins.map((p) => p.fristaende)).toEqual([true, true]);
  });

  it("skips schools without coordinates", () => {
    expect(buildPins([school(1, 2026, null, null)], [], 2026, 2026)).toEqual([]);
  });
});
