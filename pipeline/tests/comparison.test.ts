import { describe, it } from "node:test";
import { strictEqual } from "node:assert";
import { comparisonName } from "../src/parser/tables.js";

describe("comparisonName", () => {
  it("reads GR-first headers (2022+)", () => {
    const t = "intro\n                    GR      Göteborg     Nordost 1    Kanngjutaregatan 1 förskola\n" +
      "        GR    Göteborg   Nordost 1     gatan 1     2025   2024\n";
    strictEqual(comparisonName(t), "Nordost 1");
  });
  it("reads Göteborgsregionen-first headers (2018, 2020 units)", () => {
    strictEqual(comparisonName("   Göteborgsregionen        Göteborg      Lundby       Taklöksvägen 1 förskola\n"), "Lundby");
  });
  it("reads school-first headers (2020–21)", () => {
    strictEqual(comparisonName("            Arken     Fristående Västra Göteborg     Göteborg     GR\n"), "Fristående Västra Göteborg");
  });
  it("reads pipe headers (2020 units)", () => {
    strictEqual(comparisonName("Göteborg|Västra 1|Pilegården 9|Röda gruppen\n"), "Västra 1");
  });
  it("completes a wrapped header and ignores wrapped school names on later pages", () => {
    const t = "      Fristående Västra     Göteborg   GR\n" +
      "  Arken     Fristående Västra Göteborg     Göteborg     GR\n" +
      "  förskolan Tindra     Göteborg     GR\n";
    strictEqual(comparisonName(t), "Fristående Västra Göteborg");
  });
  it("skips year columns and expands Gbg", () => {
    strictEqual(comparisonName("  Rosen/Solen 2021 Rosen/Solen 2020     Göteborg     GR\n   GR   Göteborg   Gbg fristående   X\n"), "Göteborg fristående");
  });
  it("returns null without a header", () => {
    strictEqual(comparisonName("nothing here\n"), null);
  });
});
