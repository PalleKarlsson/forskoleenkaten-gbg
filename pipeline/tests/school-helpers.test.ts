/**
 * Unit tests for school-helpers pure functions.
 */
import { describe, it } from "node:test";
import { strictEqual } from "node:assert";
import { schoolUnitSeparator } from "../src/school-helpers.js";

const split = (s: string) => {
  const i = schoolUnitSeparator(s);
  return i < 0 ? [s, null] : [s.slice(0, i), s.slice(i + 1)];
};

describe("schoolUnitSeparator (2020 file names)", () => {
  it("splits school from unit at a plain hyphen", () => {
    strictEqual(split("Albotorget 5-Junibacken")[1], "Junibacken");
    strictEqual(split("Albotorget 5")[1], null);
  });
  it("keeps house-number ranges in the school name", () => {
    strictEqual(split("Prästgårdsängen 2-6-Dag & Natt")[0], "Prästgårdsängen 2-6");
    strictEqual(split("Prästgårdsängen 2-6-Dag & Natt")[1], "Dag & Natt");
    strictEqual(split("Kålhagen 3-7")[1], null);
  });
  it("keeps parenthesised age ranges in the school name", () => {
    strictEqual(split("Bergsgårdsgärdet 54 (1-2 år)-Solrosen")[0], "Bergsgårdsgärdet 54 (1-2 år)");
    strictEqual(split("Bergsgårdsgärdet 54 (1-2 år)")[1], null);
  });
  it("keeps '1- 5 år' style unit names intact", () => {
    strictEqual(split("Lasarettsgatan 7 A-1- 5 år")[1], "1- 5 år");
  });
});
