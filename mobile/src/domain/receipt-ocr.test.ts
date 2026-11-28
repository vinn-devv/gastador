import assert from "node:assert/strict";
import test from "node:test";
import { parseReceiptText } from "./receipt-ocr";

test("recovers noisy Philippine receipt totals and ranks candidate amounts", () => {
  const text = [
    "JUAN MART GROCERY",
    "RICE 2KG 1,000.00",
    "MILK 234.50",
    "T0TAL SALES 1,234 50",
    "CASH 1,500.00",
    "CHANGE 265.50",
  ].join("\n");
  const result = parseReceiptText(text);
  assert.equal(result.amount, "1234.50");
  assert.equal(result.merchant, "JUAN MART GROCERY");
  assert.ok(result.candidates.length > 0);
  assert.equal(result.confidence, "high");
  assert.ok(result.reasons.length > 0);
});

test("normalizes comma decimal OCR amounts", () => {
  const result = parseReceiptText("STORE NAME\nITEM A 600.00\nITEM B 634.50\nGRAND TOTAL 1234,50");
  assert.equal(result.amount, "1234.50");
});

test("uses bounding boxes to pair a total label and amount on the same row", () => {
  const result = parseReceiptText("STORE\nGRAND TOTAL\n1,250.00", [
    { text: "GRAND TOTAL", boundingBox: { x: 0.1, y: 0.8, width: 0.3, height: 0.03 } },
    { text: "1,250.00", boundingBox: { x: 0.7, y: 0.8, width: 0.2, height: 0.03 } },
  ]);
  assert.equal(result.amount, "1250.00");
});

test("does not guess a total when a receipt has only item prices", () => {
  const result = parseReceiptText("SARI SARI STORE\nBREAD 45.00\nMILK 82.50\nCANDY 10.00");
  assert.equal(result.amount, null);
  assert.equal(result.confidence, "low");
  assert.equal(result.candidates.length, 0);
});

test("does not invent a merchant when no merchant heading is recognized", () => {
  const result = parseReceiptText("OFFICIAL RECEIPT\nTOTAL AMOUNT 100.00");
  assert.equal(result.merchant, null);
});

test("recovers a total when OCR drops the decimal point", () => {
  const result = parseReceiptText("STORE\nITEM ONE 100.00\nITEM TWO 50.00\nTOTAL AMOUNT 15000");
  assert.equal(result.amount, "150.00");
});
