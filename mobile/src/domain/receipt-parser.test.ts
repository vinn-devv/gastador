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

test("joins a two-line wrapped item name and preserves both source lines", () => {
  const result = parseGeneralReceipt(["Local Shop", "Organic Whole Grain", "Bread 85.00", "SUBTOTAL 85.00", "TOTAL 85.00"].join("\n"));
  assert.equal(result.items[0].name, "Organic Whole Grain Bread");
  assert.deepEqual(result.items[0].sourceLines, [1, 2]);
});

test("joins a three-line wrapped item name in reading order", () => {
  const result = parseGeneralReceipt(["Local Shop", "Organic", "Whole Grain", "Bread 85.00", "SUBTOTAL 85.00", "TOTAL 85.00"].join("\n"));
  assert.equal(result.items[0].name, "Organic Whole Grain Bread");
  assert.deepEqual(result.items[0].sourceLines, [1, 2, 3]);
});

test("keeps a wrapped item name that begins the receipt out of merchant detection", () => {
  const result = parseGeneralReceipt([
    "Organic Whole Grain",
    "Bread 85.00",
    "SUBTOTAL 85.00",
    "TOTAL 85.00",
  ].join("\n"));
  assert.equal(result.merchant, "Unknown merchant");
  assert.equal(result.items[0].name, "Organic Whole Grain Bread");
  assert.deepEqual(result.items[0].sourceLines, [0, 1]);
  assert.equal(result.status, "needs_review");
});

test("detects a real merchant header above a wrapped item name", () => {
  const result = parseGeneralReceipt([
    "Local Shop",
    "Organic Whole Grain",
    "Bread 85.00",
    "SUBTOTAL 85.00",
    "TOTAL 85.00",
  ].join("\n"));
  assert.equal(result.merchant, "Local Shop");
  assert.equal(result.items[0].name, "Organic Whole Grain Bread");
  assert.deepEqual(result.items[0].sourceLines, [1, 2]);
});

test("joins wrapped names above a separate quantity and unit price line", () => {
  const result = parseGeneralReceipt([
    "Local Restaurant",
    "Chicken",
    "Meal",
    "2 x 45.00",
    "90.00",
    "SUBTOTAL 90.00",
    "TOTAL 90.00",
  ].join("\n"));
  assert.deepEqual(result.items.map((item) => [item.name, item.quantity, item.unitPrice, item.amount]), [
    ["Chicken Meal", 2, "45.00", "90.00"],
  ]);
  assert.deepEqual(result.items[0].sourceLines, [1, 2, 3, 4]);
});

test("does not join an unpriced name across a blank line", () => {
  const result = parseGeneralReceipt([
    "Local Shop",
    "Organic Whole Grain",
    "",
    "Bread 85.00",
    "SUBTOTAL 85.00",
    "TOTAL 85.00",
  ].join("\n"));
  assert.deepEqual(result.items.map((item) => item.name), ["Bread"]);
  assert.deepEqual(result.items[0].sourceLines, [3]);
});

test("does not join metadata above an item into its name", () => {
  const result = parseGeneralReceipt([
    "Local Shop",
    "Register 4",
    "Bread 85.00",
    "SUBTOTAL 85.00",
    "TOTAL 85.00",
  ].join("\n"));
  assert.deepEqual(result.items.map((item) => item.name), ["Bread"]);
  assert.deepEqual(result.items[0].sourceLines, [2]);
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
  assert.ok(result.warnings.some((warning) => warning.includes("does not match")));
  assert.ok(result.suspiciousRows.length > 0);
});

test("resolves ambiguous numeric dates using the configured Philippine locale", () => {
  const result = parseGeneralReceipt(["Shop", "01/02/2026", "Milk 20.00", "TOTAL 20.00"].join("\n"));
  assert.equal(result.date, "2026-02-01");
  assert.equal(result.ambiguousDate, true);
  assert.ok(result.warnings.some((warning) => warning.toLowerCase().includes("ambiguous date")));
});

test("supports negative amounts in parentheses and trailing minus notation", () => {
  const result = parseGeneralReceipt(["Store", "Bread 100.00", "Discount (10.00)", "TOTAL 90.00"].join("\n"));
  assert.equal(result.adjustments[0].amount, "-10.00");
});

test("does not parse street addresses or postal codes as purchased items", () => {
  const result = parseGeneralReceipt([
    "EPIC STEAKHOUSE",
    "369 The Embarcadero, San Francisco, CA 94105",
    "2 FILET MIGNON $98.00",
    "1 RIB EYE $52.00",
    "SUBTOTAL $150.00",
    "TOTAL $150.00",
  ].join("\n"));
  assert.deepEqual(result.items.map((item) => [item.name, item.quantity, item.amount]), [
    ["FILET MIGNON", 2, "98.00"],
    ["RIB EYE", 1, "52.00"],
  ]);
  assert.equal(result.items.some((item) => item.amount === "94105.00"), false);
});

test("does not treat an isolated ZIP-like integer as an amount", () => {
  const result = parseGeneralReceipt(["Local Shop", "94105", "Bread 10.00", "TOTAL 10.00"].join("\n"));
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].amount, "10.00");
});

test("parses trailing x2 and QTY quantity markers without merging quantity digits into prices", () => {
  const result = parseGeneralReceipt([
    "Local Store",
    "BOTTLED WATER x2 50.00",
    "BREAD QTY 3 90.00",
    "CHICKEN MEAL x2 150.00 300.00",
    "RICE 1 x 25.00 25.00",
    "SUBTOTAL 465.00",
    "TOTAL 465.00",
  ].join("\n"));
  assert.deepEqual(result.items.map((item) => [item.name, item.quantity, item.unitPrice, item.amount]), [
    ["BOTTLED WATER", 2, "25.00", "50.00"],
    ["BREAD", 3, "30.00", "90.00"],
    ["CHICKEN MEAL", 2, "150.00", "300.00"],
    ["RICE", 1, "25.00", "25.00"],
  ]);
});

test("rejects a leading street number as quantity when the row is address-like", () => {
  const result = parseGeneralReceipt(["Store", "123 Main Street, Sample City, CA 90210", "Bread 5.00", "TOTAL 5.00"].join("\n"));
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].quantity, 1);
});

test("returns low confidence when only a subtotal is present", () => {
  const result = parseGeneralReceipt(["Store", "Bread 50.00", "SUBTOTAL 50.00"].join("\n"));
  assert.equal(result.total, null);
  assert.equal(result.confidence < 0.55, true);
  assert.equal(result.status, "needs_review");
});

test("returns high confidence for a reconciled Philippine VAT-exclusive total", () => {
  const result = parseGeneralReceipt([
    "SAMPLE PHILIPPINE STORE",
    "OR No. 12345678",
    "1 GROCERY ITEMS P 1,000.00",
    "VATable Sales 1,000.00",
    "VAT Exempt Sales 0.00",
    "Zero Rated Sales 0.00",
    "VAT Amount 120.00",
    "SC/PWD Discount 0.00",
    "SUBTOTAL 1,000.00",
    "TOTAL 1,120.00",
  ].join("\n"));
  assert.equal(result.confidence >= 0.8, true);
  assert.equal(result.status, "ok");
});

test("reports quantity and unit price disagreement as suspicious", () => {
  const result = parseGeneralReceipt([
    "Local Store",
    "CHICKEN MEAL x2 150.00 250.00",
    "SUBTOTAL 250.00",
    "TOTAL 250.00",
  ].join("\n"));
  assert.ok(result.warnings.some((warning) => warning.toLowerCase().includes("unit price")));
  assert.ok(result.suspiciousRows.length > 0);
});

test("recognizes comma-grouped thousands without merging space-separated quantity digits", () => {
  const result = parseGeneralReceipt(["Market", "Rice P 1,000", "SUBTOTAL P 1,000", "TOTAL P 1,000"].join("\n"));
  assert.equal(result.items[0].amount, "1000.00");
  assert.equal(result.total, "1000.00");
});

test("does not turn unrelated spaced digit groups into a single price", () => {
  const result = parseGeneralReceipt(["Store", "Store 5759 Register 4", "Bread 25.00", "TOTAL 25.00"].join("\n"));
  assert.deepEqual(result.items.map((item) => item.name), ["Bread"]);
});

test("reconstructs an item with its quantity and unit price on a separate line", () => {
  const result = parseGeneralReceipt([
    "Local Restaurant",
    "Chicken Meal",
    "2 x 45.00",
    "90.00",
    "SUBTOTAL 90.00",
    "TOTAL 90.00",
  ].join("\n"));
  assert.deepEqual(result.items.map((item) => [item.name, item.quantity, item.unitPrice, item.amount]), [
    ["Chicken Meal", 2, "45.00", "90.00"],
  ]);
});

test("recognizes a merchant name that contains digits", () => {
  const result = parseGeneralReceipt(["7-Eleven", "Bottled Water 25.00", "TOTAL 25.00"].join("\n"));
  assert.equal(result.merchant, "7-Eleven");
  assert.equal(result.items[0].name, "Bottled Water");
});

test("does not promote the first split item name to merchant when header contains only metadata", () => {
  const result = parseGeneralReceipt([
    "Store: 5759 | Register 4",
    "Date: 11/25/2025 Time: 10:30",
    "French Fries",
    "3.49",
    "TOTAL 3.49",
  ].join("\n"));
  assert.equal(result.merchant, "Unknown merchant");
  assert.deepEqual(result.items.map((item) => [item.name, item.amount]), [["French Fries", "3.49"]]);
});

test("skips BIR VAT registration metadata when locating the item and summary zones", () => {
  const result = parseGeneralReceipt([
    "PHILIPPINE RETAIL STORE",
    "VAT REG TIN: 123-456-789-000",
    "OR No. 0000123456",
    "Bread P 50.00",
    "SUBTOTAL P 50.00",
    "VAT Amount P 5.36",
    "TOTAL P 50.00",
  ].join("\n"));
  assert.equal(result.merchant, "PHILIPPINE RETAIL STORE");
  assert.deepEqual(result.items.map((item) => item.name), ["Bread"]);
  assert.equal(result.total, "50.00");
});

test("does not infer a leading identifier as quantity without an explicit quantity marker", () => {
  const result = parseGeneralReceipt(["Local Shop", "369 Seasonal Pack 10.00", "TOTAL 10.00"].join("\n"));
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].name, "369 Seasonal Pack");
  assert.equal(result.items[0].quantity, 1);
});

test("normalizes OCR lowercase and uppercase S inside price candidates only", () => {
  const result = parseGeneralReceipt(["Shop", "Bread 1s.00", "Milk 1S.00", "SUBTOTAL 30.00", "TOTAL 30.00"].join("\n"));
  assert.deepEqual(result.items.map((item) => item.amount), ["15.00", "15.00"]);
});

test("reconciles a receipt without a printed subtotal using its purchased item sum", () => {
  const valid = parseGeneralReceipt(["Shop", "Water 25.00", "Bread 45.00", "TOTAL 70.00"].join("\n"));
  assert.equal(valid.status, "ok");
  const mismatch = parseGeneralReceipt(["Shop", "Water 25.00", "Bread 45.00", "TOTAL 75.00"].join("\n"));
  assert.equal(mismatch.status, "needs_review");
  assert.ok(mismatch.warnings.some((warning) => warning.includes("do not reconcile")));
  assert.ok(mismatch.suspiciousRows.length > 0);
});

test("does not treat food names starting with TIN, OR or SI as receipt IDs", () => {
  const result = parseGeneralReceipt([
    "Local Shop",
    "Sinigang 120.00",
    "Tinapa 45.00",
    "Siopao 30.00",
    "Orange Juice 25.00",
    "TIN 123-456-789-000",
    "OR No. 00012345",
    "SUBTOTAL 220.00",
    "TOTAL 220.00",
  ].join("\n"));
  assert.deepEqual(result.items.map((item) => item.name), ["Sinigang", "Tinapa", "Siopao", "Orange Juice"]);
  assert.equal(result.total, "220.00");
});
