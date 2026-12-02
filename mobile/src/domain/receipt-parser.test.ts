import assert from "node:assert/strict";
import test from "node:test";
import { parseGeneralReceipt } from "./receipt-parser";

test("parses metadata, dates, time and item rows without treating metadata as purchases", () => {
  const result = parseGeneralReceipt(["Corner Cafe", "Store: 5759 | Register 4", "Date: 11/25/2025 Time: 10:30", "Fries 3.49", "Soft Drink 2.29", "SUBTOTAL 5.78", "TAX 0.46", "TOTAL 6.24"].join("\n"));
  assert.equal(result.merchant, "Corner Cafe");
  assert.deepEqual(result.items.map((item) => item.name), ["Fries", "Soft Drink"]);
  assert.equal(result.date, "2025-11-25");
  assert.equal(result.time, "10:30");
  assert.equal(result.total, "6.24");
});

test("parses grocery quantities and discount adjustments", () => {
  const result = parseGeneralReceipt(["Neighborhood Market", "2 x Apples 90.00", "Rice 120.00", "SUBTOTAL 210.00", "Senior Discount -10.00", "TOTAL 200.00"].join("\n"));
  assert.equal(result.items.length, 2);
  assert.equal(result.adjustments[0].type, "discount");
  assert.equal(result.total, "200.00");
});

test("joins a wrapped item name to its priced continuation", () => {
  const result = parseGeneralReceipt(["Local Shop", "Organic Whole Grain", "Bread 85.00", "SUBTOTAL 85.00", "TOTAL 85.00"].join("\n"));
  assert.equal(result.items[0].name, "Organic Whole Grain Bread");
});

test("recognizes Philippine VAT receipt rows without treating VAT sales bases as tax", () => {
  const result = parseGeneralReceipt(["Retail Store", "Milk P 100.00", "VATable Sales P 89.29", "VAT Amount P 10.71", "SUBTOTAL P 100.00", "TOTAL P 100.00"].join("\n"));
  assert.equal(result.currency, "PHP");
  assert.equal(result.tax, "10.71");
  assert.equal(result.items.length, 1);
  assert.equal(result.total, "100.00");
});

test("supports receipts without a subtotal", () => {
  const result = parseGeneralReceipt(["Convenience Store", "Water 25.00", "Bread 45.00", "TOTAL 70.00"].join("\n"));
  assert.equal(result.items.length, 2);
  assert.equal(result.total, "70.00");
});

test("normalizes comma decimal amounts", () => {
  const result = parseGeneralReceipt(["Cafe", "Coffee 4,50", "SUBTOTAL 4,50", "TOTAL 4,50"].join("\n"), { locale: "EU" });
  assert.equal(result.items[0].amount, "4.50");
  assert.equal(result.total, "4.50");
});

test("handles common OCR O and zero substitutions in amount tokens", () => {
  const result = parseGeneralReceipt(["Market", "Milk 1O.OO", "SUBT0TAL 1O.OO", "T0TAL 1O.OO"].join("\n"));
  assert.equal(result.items[0].amount, "10.00");
  assert.equal(result.total, "10.00");
});

test("extracts tip as a separate adjustment", () => {
  const result = parseGeneralReceipt(["Restaurant", "Meal 100.00", "SUBTOTAL 100.00", "TIP 10.00", "TOTAL 110.00"].join("\n"));
  assert.equal(result.adjustments[0].type, "tip");
  assert.equal(result.total, "110.00");
});

test("accepts tax-inclusive totals with VAT breakdown", () => {
  const result = parseGeneralReceipt(["Store", "Goods 100.00", "VAT 10.71", "SUBTOTAL 100.00", "TOTAL 100.00"].join("\n"));
  assert.equal(result.total, "100.00");
  assert.ok(!result.warnings.some((warning) => warning.includes("do not reconcile")));
});

test("marks a subtotal mismatch for review and identifies suspicious item rows", () => {
  const result = parseGeneralReceipt(["Store", "Bread 45.00", "SUBTOTAL 50.00", "TOTAL 50.00"].join("\n"));
  assert.equal(result.status, "needs_review");
  assert.ok(result.warnings.some((warning) => warning.includes("reconcile")));
  assert.ok(result.suspiciousRows.length > 0);
});

test("resolves ambiguous numeric dates using the configured Philippine locale", () => {
  const result = parseGeneralReceipt(["Shop", "01/02/2026", "Milk 20.00", "TOTAL 20.00"].join("\n"));
  assert.equal(result.date, "2026-02-01");
  assert.equal(result.ambiguousDate, true);
});

test("supports negative amounts in parentheses and trailing minus notation", () => {
  const result = parseGeneralReceipt(["Store", "Bread 100.00", "Discount (10.00)", "TOTAL 90.00"].join("\n"));
  assert.equal(result.adjustments[0].amount, "-10.00");
});
