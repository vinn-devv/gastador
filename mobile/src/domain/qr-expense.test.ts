import assert from "node:assert/strict";
import test from "node:test";
import { calculateEmvCrc, parseQrExpense } from "./qr-expense";

function field(tag: string, value: string): string {
  return tag + String(value.length).padStart(2, "0") + value;
}

function emvPayload(options: { currency?: string; amount?: string } = {}): string {
  const fields = [
    field("00", "01"),
    field("01", "12"),
    field("26", field("00", "PH.QRPH")),
    field("52", "5812"),
    field("53", options.currency ?? "608"),
    ...(options.amount ? [field("54", options.amount)] : []),
    field("58", "PH"),
    field("59", "JUAN STORE"),
    field("60", "MANILA"),\n    field("62", field("01", "merchant-ref-01")),
  ].join("");
  const body = fields + "6304";
  return body + calculateEmvCrc(body);
}

test("parses a valid Philippine QR Ph payload with a correct CRC", () => {
  const parsed = parseQrExpense(emvPayload({ amount: "125.50" }));
  assert.deepEqual(parsed, {
    amount: "125.50",
    merchant: "JUAN STORE",
    city: "MANILA",
    externalReference: "merchant-ref-01",
  });
});

test("rejects an EMVCo payload with an invalid CRC", () => {
  const payload = emvPayload({ amount: "125.50" });
  const corrupted = payload.slice(0, -1) + (payload.endsWith("0") ? "1" : "0");
  assert.equal(parseQrExpense(corrupted), null);
});

test("rejects non-PHP EMVCo currency", () => {
  assert.equal(parseQrExpense(emvPayload({ currency: "840", amount: "10.00" })), null);
});

test("accepts a personal merchant QR without a transaction amount", () => {
  const parsed = parseQrExpense(emvPayload());
  assert.equal(parsed?.amount, null);
  assert.equal(parsed?.merchant, "JUAN STORE");
  assert.equal(parsed?.city, "MANILA");
  assert.equal(parsed?.externalReference, "merchant-ref-01");
});

test("keeps JSON and key-value QR fallbacks", () => {
  assert.equal(parseQrExpense('{"amount":"42.50","merchant":"Cafe"}')?.amount, "42.50");
  assert.equal(parseQrExpense("merchant=Jeepney&amount=15")?.merchant, "Jeepney");
});
