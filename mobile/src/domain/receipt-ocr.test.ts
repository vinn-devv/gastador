import assert from "node:assert/strict";
import test from "node:test";
import { parseReceiptText, type ReceiptOcrBlock } from "./receipt-ocr";

const epicLines = [
  "EPIC STEAKHOUSE",
  "369 The Embarcadero, San Francisco, CA 94105",
  "2 FILET MIGNON $98.00",
  "1 RIB EYE $52.00",
  "1 CAESAR SALAD $14.50",
  "1 CREAMED SPINACH $11.00",
  "1 BAKED POTATO $9.50",
  "SUBTOTAL $185.00",
  "TAX 17.02",
  "TIP $75.00",
  "TOTAL $277.02",
];

const epicText = epicLines.join("\n");

function assertEpic(result: ReturnType<typeof parseReceiptText>) {
  assert.equal(result.amount, "277.02");
  assert.equal(result.subtotal, "185.00");
  assert.equal(result.tax, "17.02");
  assert.equal(result.tip, "75.00");
  assert.equal(result.items.length, 5);
  assert.equal(result.confidence, "high");
  assert.equal(result.merchant, "EPIC STEAKHOUSE");
  assert.equal(result.address, "369 The Embarcadero, San Francisco, CA 94105");
  assert.deepEqual(result.items[0], {
    quantity: 2,
    name: "FILET MIGNON",
    unitPrice: "49.00",
    lineTotal: "98.00",
  });
}

test("extracts Epic Steakhouse receipt fields and arithmetic total from clean text", () => {
  assertEpic(parseReceiptText(epicText));
});

test("pairs shifted label and amount lines without borrowing another field amount", () => {
  const shifted = [
    "EPIC STEAKHOUSE",
    "369 The Embarcadero, San Francisco, CA 94105",
    "2 FILET MIGNON $98.00",
    "1 RIB EYE $52.00",
    "1 CAESAR SALAD $14.50",
    "1 CREAMED SPINACH $11.00",
    "1 BAKED POTATO $9.50",
    "SUBTOTAL",
    "185.00",
    "TAX",
    "17.02",
    "TIP",
    "75.00",
    "TOTAL",
    "277.02",
  ].join("\n");
  assertEpic(parseReceiptText(shifted));
});

test("pairs tilted visual OCR blocks into rows", () => {
  const blocks: ReceiptOcrBlock[] = [
    { text: "EPIC STEAKHOUSE", boundingBox: { x: 0.1, y: 0.05, width: 0.4, height: 0.03 } },
    { text: "2 FILET MIGNON", boundingBox: { x: 0.1, y: 0.3, width: 0.35, height: 0.03 } },
    { text: "$98.00", boundingBox: { x: 0.72, y: 0.35, width: 0.15, height: 0.03 } },
    { text: "1 RIB EYE", boundingBox: { x: 0.1, y: 0.4, width: 0.35, height: 0.03 } },
    { text: "$52.00", boundingBox: { x: 0.72, y: 0.45, width: 0.15, height: 0.03 } },
    { text: "1 CAESAR SALAD", boundingBox: { x: 0.1, y: 0.5, width: 0.35, height: 0.03 } },
    { text: "$14.50", boundingBox: { x: 0.72, y: 0.55, width: 0.15, height: 0.03 } },
    { text: "1 CREAMED SPINACH", boundingBox: { x: 0.1, y: 0.6, width: 0.4, height: 0.03 } },
    { text: "$11.00", boundingBox: { x: 0.72, y: 0.65, width: 0.15, height: 0.03 } },
    { text: "1 BAKED POTATO", boundingBox: { x: 0.1, y: 0.7, width: 0.35, height: 0.03 } },
    { text: "$9.50", boundingBox: { x: 0.72, y: 0.75, width: 0.15, height: 0.03 } },
    { text: "SUBTOTAL", boundingBox: { x: 0.1, y: 0.8, width: 0.25, height: 0.03 } },
    { text: "$185.00", boundingBox: { x: 0.72, y: 0.85, width: 0.15, height: 0.03 } },
    { text: "TAX", boundingBox: { x: 0.1, y: 0.86, width: 0.1, height: 0.03 } },
    { text: "17.02", boundingBox: { x: 0.72, y: 0.91, width: 0.15, height: 0.03 } },
    { text: "TIP", boundingBox: { x: 0.1, y: 0.92, width: 0.1, height: 0.03 } },
    { text: "75.00", boundingBox: { x: 0.72, y: 0.97, width: 0.15, height: 0.03 } },
    { text: "TOTAL", boundingBox: { x: 0.1, y: 1.02, width: 0.15, height: 0.03 } },
    { text: "277.02", boundingBox: { x: 0.72, y: 1.07, width: 0.15, height: 0.06 } },
  ];
  const result = parseReceiptText(epicText, blocks);
  assert.equal(result.amount, "277.02");
  assert.equal(result.subtotal, "185.00");
  assert.equal(result.tax, "17.02");
  assert.equal(result.tip, "75.00");
  assert.equal(result.confidence, "high");
  assert.deepEqual(result.items.map((item) => [item.name, item.quantity, item.lineTotal]), [
    ["FILET MIGNON", 2, "98.00"],
    ["RIB EYE", 1, "52.00"],
    ["CAESAR SALAD", 1, "14.50"],
    ["CREAMED SPINACH", 1, "11.00"],
    ["BAKED POTATO", 1, "9.50"],
  ]);
});

test("splits multiline OCR item blocks and matches each item to its own amount", () => {
  const blocks: ReceiptOcrBlock[] = [
    { text: "EPIC STEAKHOUSE", boundingBox: { x: 0.1, y: 0.05, width: 0.4, height: 0.03 } },
    { text: "2 FILET MIGNON\n1 RIB EYE\n1 CAESAR SALAD\n1 CREAMED SPINACH\n1 BAKED POTATO", boundingBox: { x: 0.1, y: 0.29, width: 0.4, height: 0.2 } },
    ...["$98.00", "$52.00", "$14.50", "$11.00", "$9.50"].map((text, index) => ({
      text,
      boundingBox: { x: 0.72, y: 0.30 + index * 0.04, width: 0.15, height: 0.02 },
    })),
    { text: "SUBTOTAL $185.00", boundingBox: { x: 0.1, y: 0.55, width: 0.8, height: 0.03 } },
    { text: "TAX $17.02", boundingBox: { x: 0.1, y: 0.60, width: 0.8, height: 0.03 } },
    { text: "TIP $75.00", boundingBox: { x: 0.1, y: 0.65, width: 0.8, height: 0.03 } },
    { text: "TOTAL $277.02", boundingBox: { x: 0.1, y: 0.70, width: 0.8, height: 0.03 } },
  ];
  const result = parseReceiptText(epicText, blocks);
  assert.deepEqual(result.items.map((item) => [item.name, item.quantity, item.lineTotal]), [
    ["FILET MIGNON", 2, "98.00"],
    ["RIB EYE", 1, "52.00"],
    ["CAESAR SALAD", 1, "14.50"],
    ["CREAMED SPINACH", 1, "11.00"],
    ["BAKED POTATO", 1, "9.50"],
  ]);
});

test("extracts quantities without leaving them in distinct item names", () => {
  const text = [
    "EPIC STEAKHOUSE",
    "2x FILET MIGNON $98.00",
    "1x RIB EYE $52.00",
    "SUBTOTAL $150.00",
    "TAX $0.00",
    "TIP $0.00",
    "TOTAL $150.00",
  ].join("\n");
  const result = parseReceiptText(text);
  assert.deepEqual(result.items.map((item) => [item.name, item.quantity, item.lineTotal]), [
    ["FILET MIGNON", 2, "98.00"],
    ["RIB EYE", 1, "52.00"],
  ]);
});

test("keeps closely spaced receipt item rows separate", () => {
  const labels = ["EPIC STEAKHOUSE", "2 FILET MIGNON", "1 RIB EYE", "1 CAESAR SALAD", "1 CREAMED SPINACH", "1 BAKED POTATO", "SUBTOTAL", "TAX", "TIP", "TOTAL"];
  const amounts = ["$98.00", "$52.00", "$14.50", "$11.00", "$9.50", "$185.00", "17.02", "$75.00", "$277.02"];
  const blocks: ReceiptOcrBlock[] = [
    { text: labels[0], boundingBox: { x: 0.1, y: 0.05, width: 0.4, height: 0.03 } },
    ...labels.slice(1).map((text, index) => ({ text, boundingBox: { x: 0.1, y: 0.3 + index * 0.04, width: 0.4, height: 0.03 } })),
    ...amounts.map((text, index) => ({ text, boundingBox: { x: 0.72, y: 0.305 + index * 0.04, width: 0.15, height: 0.03 } })),
  ];
  const result = parseReceiptText(epicText, blocks);
  assert.equal(result.items.length, 5);
  assert.deepEqual(result.items.map((item) => item.name), ["FILET MIGNON", "RIB EYE", "CAESAR SALAD", "CREAMED SPINACH", "BAKED POTATO"]);
  assert.equal(result.amount, "277.02");
});

test("supports alternate receipt total labels and GST/VAT tax labels", () => {
  const result = parseReceiptText([
    "NORTHSIDE MARKET",
    "COFFEE 4.50",
    "BREAD 3.50",
    "SUB TOTAL 8.00",
    "GST 0.80",
    "AMOUNT PAID 8.80",
  ].join("\n"));
  assert.equal(result.subtotal, "8.00");
  assert.equal(result.tax, "0.80");
  assert.equal(result.amount, "8.80");
  assert.equal(result.confidence, "high");
});

test("recognizes quantity at the end of an item description", () => {
  const result = parseReceiptText([
    "LOCAL STORE",
    "BOTTLED WATER x 2 50.00",
    "BREAD QTY 3 90.00",
    "SUBTOTAL 140.00",
    "TAX 0.00",
    "TOTAL PAYABLE 140.00",
  ].join("\n"));
  assert.deepEqual(result.items.map((item) => [item.name, item.quantity, item.lineTotal]), [
    ["BOTTLED WATER", 2, "50.00"],
    ["BREAD", 3, "90.00"],
  ]);
});

test("recognizes explicit international currency markers without guessing dollar currency", () => {
  assert.equal(parseReceiptText("STORE\nWATER US$2.50\nSUBTOTAL US$2.50\nTOTAL US$2.50").currency, "USD");
  assert.equal(parseReceiptText("STORE\nWATER RM 2.50\nSUBTOTAL RM 2.50\nTOTAL RM 2.50").currency, "MYR");
  assert.equal(parseReceiptText("STORE\nWATER $2.50\nSUBTOTAL $2.50\nTOTAL $2.50").currency, null);
});

test("prioritizes Philippine receipt VAT breakdowns without mistaking sales bases for tax", () => {
  const result = parseReceiptText([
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
  assert.equal(result.currency, "PHP");
  assert.equal(result.tax, "120.00");
  assert.equal(result.discount, "0.00");
  assert.equal(result.amount, "1,120.00".replace(",", ""));
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].name, "GROCERY ITEMS");
  assert.equal(result.confidence, "high");
});

test("recognizes Philippine peso amounts with P prefix and service charge", () => {
  const result = parseReceiptText([
    "LOCAL RESTAURANT",
    "2 CHICKEN MEAL P 300.00",
    "SUBTOTAL P 300.00",
    "VAT P 36.00",
    "SERVICE CHARGE P 15.00",
    "TOTAL P 351.00",
  ].join("\n"));
  assert.equal(result.currency, "PHP");
  assert.equal(result.subtotal, "300.00");
  assert.equal(result.tax, "36.00");
  assert.equal(result.tip, "15.00");
  assert.equal(result.amount, "351.00");
  assert.equal(result.items[0].name, "CHICKEN MEAL");
});

test("recognizes senior citizen and PWD discounts as discounts", () => {
  const result = parseReceiptText([
    "PHARMACY",
    "MEDICINE P 500.00",
    "SUBTOTAL P 500.00",
    "VAT P 0.00",
    "Senior Citizen Discount P 50.00",
    "TOTAL P 450.00",
  ].join("\n"));
  assert.equal(result.discount, "50.00");
  assert.equal(result.amount, "450.00");
});

test("recognizes noisy total labels T0TAL and TOTA L", () => {
  assert.equal(parseReceiptText(epicText.replace("TOTAL $277.02", "T0TAL $277.02")).amount, "277.02");
  assert.equal(parseReceiptText(epicText.replace("TOTAL $277.02", "TOTA L $277.02")).amount, "277.02");
});

test("uses a visible bottom amount when arithmetic verifies a missing total label", () => {
  const text = [
    "CAFE",
    "ITEM A 100.00",
    "ITEM B 85.00",
    "SUBTOTAL 185.00",
    "TAX 17.02",
    "TIP 75.00",
    "277.02",
  ].join("\n");
  const result = parseReceiptText(text);
  assert.equal(result.amount, "277.02");
  assert.equal(result.confidence, "high");
});

test("does not guess when no amount is reliable", () => {
  const result = parseReceiptText("CORNER STORE\nBREAD\nMILK\nTHANK YOU");
  assert.equal(result.amount, null);
  assert.equal(result.confidence, "low");
});

test("does not silently return subtotal as total", () => {
  const result = parseReceiptText("STORE\nITEM ONE 50.00\nITEM TWO 50.00\nSUBTOTAL 100.00");
  assert.equal(result.amount, null);
  assert.equal(result.subtotal, "100.00");
  assert.equal(result.confidence, "low");
});

test("reads totals printed without a currency symbol after labels ending in O, I, L or S", () => {
  const text = ["SM SUPERMARKET", "1 MILK 120.00", "1 EGGS 95.50", "SUBTOTAL 215.50", "TOTAL 215.50"].join("\n");
  const result = parseReceiptText(text);
  assert.equal(result.amount, "215.50");
  assert.equal(result.subtotal, "215.50");
  assert.equal(result.items.length, 2);
});

test("does not list the total line as a purchased item", () => {
  const result = parseReceiptText(epicText);
  assert.equal(result.items.some((item) => /total/i.test(item.name)), false);
  assert.equal(result.items.length, 5);
});


test("returns schema-ready receipt fields, categories, currency, and a verified status", () => {
  const text = [
    "SM SUPERMARKET",
    "2026-11-30",
    "1 BOTTLED WATER ₱25.00",
    "1 BREAD ₱45.00",
    "SUBTOTAL ₱70.00",
    "TAX ₱0.00",
    "TIP ₱0.00",
    "TOTAL ₱70.00",
  ].join("\n");
  const result = parseReceiptText(text);
  assert.equal(result.status, "ok");
  assert.equal(result.currency, "PHP");
  assert.equal(result.needsReview, false);
  assert.equal(result.confidenceScore > 0, true);
  assert.equal(result.retakeTip, null);
  assert.deepEqual(result.schemaItems.map((item) => [item.name, item.amount, item.category, item.uncertain]), [
    ["BOTTLED WATER", 25, "drinks", false],
    ["BREAD", 45, "groceries", false],
  ]);
});

test("flags arithmetic mismatches and missing fields for manual review", () => {
  const result = parseReceiptText([
    "SM SUPERMARKET",
    "1 BREAD ₱45.00",
    "SUBTOTAL ₱50.00",
    "TAX ₱0.00",
    "TIP ₱0.00",
    "TOTAL ₱50.00",
  ].join("\n"));
  assert.equal(result.status, "partial");
  assert.equal(result.needsReview, true);
  assert.ok(result.issues.some((issue) => issue.includes("does not match")));
  assert.ok(result.retakeTip);
});

test("resolves ambiguous numeric receipt dates with the Philippine locale and flags them for confirmation", () => {
  const result = parseReceiptText("STORE\n01/02/2026\n1 BREAD ₱45.00\nSUBTOTAL ₱45.00\nTAX ₱0.00\nTIP ₱0.00\nTOTAL ₱45.00");
  assert.equal(result.date, "2026-02-01");
  assert.equal(result.ambiguousDate, true);
  assert.ok(result.issues.some((issue) => issue.toLowerCase().includes("ambiguous date")));
});

test("accepts receipts that do not print separate tax or tip lines", () => {
  const result = parseReceiptText([
    "LOCAL MINI MART",
    "BOTTLED WATER 50.00",
    "BREAD 90.00",
    "SUBTOTAL 140.00",
    "TOTAL 140.00",
  ].join("\n"));
  assert.equal(result.status, "ok");
  assert.equal(result.tax, null);
  assert.equal(result.tip, null);
  assert.equal(result.amount, "140.00");
  assert.equal(result.needsReview, false);
});

test("extracts quantity and unit price when both unit and extended amounts are printed", () => {
  const result = parseReceiptText([
    "LOCAL RESTAURANT",
    "CHICKEN MEAL 2 x 150.00 300.00",
    "RICE 1 x 25.00 25.00",
    "SUBTOTAL 325.00",
    "TOTAL 325.00",
  ].join("\n"));
  assert.deepEqual(result.items.map((item) => [
    item.name, item.quantity, item.unitPrice, item.lineTotal,
  ]), [
    ["CHICKEN MEAL", 2, "150.00", "300.00"],
    ["RICE", 1, "25.00", "25.00"],
  ]);
  assert.equal(result.status, "ok");
});

test("recognizes Philippine peso prefix even when the receipt omits decimal cents", () => {
  const result = parseReceiptText([
    "LOCAL STORE",
    "BREAD P 50",
    "SUBTOTAL P 50",
    "TOTAL P 50",
  ].join("\n"));
  assert.equal(result.currency, "PHP");
  assert.equal(result.amount, "50.00");
});

test("parses day-month-name dates commonly printed on receipts", () => {
  const result = parseReceiptText([
    "LOCAL STORE",
    "30 NOV 2026",
    "BREAD P 50.00",
    "SUBTOTAL P 50.00",
    "TOTAL P 50.00",
  ].join("\n"));
  assert.equal(result.date, "2026-11-30");
});

test("rejects impossible month-name receipt dates", () => {
  const result = parseReceiptText([
    "LOCAL STORE",
    "31 NOV 2026",
    "BREAD P 50.00",
    "SUBTOTAL P 50.00",
    "TOTAL P 50.00",
  ].join("\n"));
  assert.equal(result.date, null);
});

test("accepts VAT-inclusive totals when VAT is printed as a breakdown", () => {
  const result = parseReceiptText([
    "PHILIPPINE STORE",
    "GROCERY ITEMS P 1,000.00",
    "VATable Sales P 892.86",
    "VAT Amount P 107.14",
    "SUBTOTAL P 1,000.00",
    "TOTAL P 1,000.00",
  ].join("\n"));
  assert.equal(result.tax, "107.14");
  assert.equal(result.subtotal, "1000.00");
  assert.equal(result.amount, "1000.00");
  assert.equal(result.status, "ok");
  assert.equal(result.issues.length, 0);
});

test("does not fall back to a split item name as the receipt merchant", () => {
  const result = parseReceiptText([
    "Store: 5759 | Register 4",
    "Date: 11/25/2025 Time: 10:30",
    "French Fries",
    "3.49",
    "TOTAL 3.49",
  ].join("\n"));
  assert.equal(result.merchant, "Unknown merchant");
  assert.deepEqual(result.items.map((item) => [item.name, item.lineTotal]), [["French Fries", "3.49"]]);
});


test("uses visual OCR order when raw receipt text is scrambled", () => {
  const blocks: ReceiptOcrBlock[] = [
    { text: "123 Main Street", boundingBox: { x: 0.2, y: 0.08, width: 0.4, height: 0.02 } },
    { text: "City, State ZIP", boundingBox: { x: 0.2, y: 0.11, width: 0.4, height: 0.02 } },
    { text: "(555) 555-5555", boundingBox: { x: 0.3, y: 0.14, width: 0.3, height: 0.02 } },
    { text: "Store: 5759 Register: 17", boundingBox: { x: 0.2, y: 0.18, width: 0.5, height: 0.02 } },
    { text: "Date: 11/25/2025 Time: 10:23 AM", boundingBox: { x: 0.2, y: 0.21, width: 0.6, height: 0.02 } },
    { text: "Grilled Chicken Sandwich", boundingBox: { x: 0.12, y: 0.29, width: 0.5, height: 0.02 } },
    { text: "$8.99", boundingBox: { x: 0.78, y: 0.29, width: 0.12, height: 0.02 } },
    { text: "French Fries", boundingBox: { x: 0.12, y: 0.33, width: 0.35, height: 0.02 } },
    { text: "$3.49", boundingBox: { x: 0.78, y: 0.33, width: 0.12, height: 0.02 } },
    { text: "Soft Drink", boundingBox: { x: 0.12, y: 0.37, width: 0.35, height: 0.02 } },
    { text: "$2.29", boundingBox: { x: 0.78, y: 0.37, width: 0.12, height: 0.02 } },
    { text: "Subtotal", boundingBox: { x: 0.12, y: 0.43, width: 0.25, height: 0.02 } },
    { text: "$14.77", boundingBox: { x: 0.78, y: 0.43, width: 0.12, height: 0.02 } },
    { text: "Tax", boundingBox: { x: 0.12, y: 0.47, width: 0.12, height: 0.02 } },
    { text: "$1.26", boundingBox: { x: 0.78, y: 0.47, width: 0.12, height: 0.02 } },
    { text: "Total", boundingBox: { x: 0.12, y: 0.51, width: 0.12, height: 0.02 } },
    { text: "$16.03", boundingBox: { x: 0.78, y: 0.51, width: 0.12, height: 0.02 } },
    { text: "Payment Credit Card", boundingBox: { x: 0.2, y: 0.56, width: 0.5, height: 0.02 } },
  ];
  const scrambledText = [
    "French Fries", "Soft Dr ink", "Subtotal", "Tax",
    "Date: 11/25/2025 Time: 10:23 AM", "Grilled Chicken Sandwich",
    "123 Main Street", "Total", "City, State ZIP",
    "Store: 5759 Register: 17", "Payment", "(555) 555-5555",
    "$8.99", "$3.49", "$2.29", "$14.77", "$1.26", "$16.03",
    "Credit Card",
  ].join("\n");
  const result = parseReceiptText(scrambledText, blocks);
  assert.equal(result.merchant, "Unknown merchant");
  assert.deepEqual(result.items.map((item) => [item.name, item.quantity, item.lineTotal]), [
    ["Grilled Chicken Sandwich", 1, "8.99"],
    ["French Fries", 1, "3.49"],
    ["Soft Drink", 1, "2.29"],
  ]);
  assert.equal(result.subtotal, "14.77");
  assert.equal(result.tax, "1.26");
  assert.equal(result.amount, "16.03");
  assert.equal(result.status, "partial");
  assert.ok(result.issues.some((issue) => issue.includes("Merchant name could not be identified")));
});
