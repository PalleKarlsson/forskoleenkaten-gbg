import { test } from "node:test";
import assert from "node:assert/strict";
import { registryDisplayName } from "../src/scb.js";

test("municipal register names read like the survey's school names", () => {
  assert.equal(registryDisplayName("FÖRSKOLA DANSKA VÄGEN 61"), "Danska Vägen 61 förskola");
  assert.equal(registryDisplayName("FÖRSKOLA RAMNEBACKEN 40 A"), "Ramnebacken 40 A förskola");
});

test("all-caps names are title-cased and lose the legal form", () => {
  assert.equal(registryDisplayName("FÖRÄLDRAKOOPERATIVET HAGABARN, EK FÖR"), "Föräldrakooperativet Hagabarn");
  assert.equal(registryDisplayName("FÖRÄLDRAKOOPERATIVET LOKOMOTIVET I LUNDBY EK.FÖR"), "Föräldrakooperativet Lokomotivet i Lundby");
  assert.equal(registryDisplayName("KOOPERATIVA FÖRSKOLAN LILJAN EKONOMISK FÖRENING"), "Kooperativa Förskolan Liljan");
  assert.equal(registryDisplayName("THE INTERNATIONAL PRESCHOOL AB"), "The International Preschool");
});

test("names already in mixed case are kept, minus the legal form", () => {
  assert.equal(registryDisplayName("Södra Viktoriagatan 45 förskola"), "Södra Viktoriagatan 45 förskola");
  assert.equal(registryDisplayName("Förskolan Solgården Aurinkopiha Ek. för."), "Förskolan Solgården Aurinkopiha");
});
