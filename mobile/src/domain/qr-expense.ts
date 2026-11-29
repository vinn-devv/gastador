export type ParsedQrExpense = {
  amount: string | null;
  merchant: string | null;
  city: string | null;
  externalReference: string | null;
};

type EmvField = { tag: string; value: string };

function parseTlv(value: string): EmvField[] | null {
  const fields: EmvField[] = [];
  let offset = 0;
  while (offset < value.length) {
    if (offset + 4 > value.length) return null;
    const tag = value.slice(offset, offset + 2);
    const lengthText = value.slice(offset + 2, offset + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lengthText)) return null;
    const length = Number(lengthText);
    const start = offset + 4;
    const end = start + length;
    if (end > value.length) return null;
    fields.push({ tag, value: value.slice(start, end) });
    offset = end;
  }
  return fields;
}

function crc16Ccitt(value: string): string {
  let crc = 0xffff;
  for (let index = 0; index < value.length; index += 1) {
    crc ^= value.charCodeAt(index) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function parseEmv(value: string): ParsedQrExpense | null {
  const fields = parseTlv(value);
  if (!fields) return null;
  const crcField = fields.find((field) => field.tag === "63");
  if (!crcField || crcField.value.length !== 4) return null;
  const crcStart = value.lastIndexOf("6304");
  if (crcStart < 0 || crcStart + 8 !== value.length) return null;
  if (crc16Ccitt(value.slice(0, crcStart + 4)) !== crcField.value.toUpperCase()) return null;
  const currency = fields.find((field) => field.tag === "53")?.value;
  if (currency !== "608") return null;
  const merchant = fields.find((field) => field.tag === "59")?.value.trim() || null;
  const city = fields.find((field) => field.tag === "60")?.value.trim() || null;
  const amountValue = fields.find((field) => field.tag === "54")?.value;
  let amount: string | null = null;
  if (amountValue !== undefined) {
    if (!/^\d+(?:\.\d{1,2})?$/.test(amountValue) || Number(amountValue) <= 0) return null;
    amount = Number(amountValue).toFixed(2);
  }
  const nested = fields.filter((field) => Number(field.tag) >= 26 && Number(field.tag) <= 51);
  for (const field of nested) {
    if (!parseTlv(field.value)) return null;
  }
  const additionalData = fields.find((field) => field.tag === "62");
  const additionalFields = additionalData ? parseTlv(additionalData.value) ?? [] : [];
  const reference = additionalFields.find((field) => field.tag === "01")?.value ?? additionalFields.find((field) => field.tag === "05")?.value ?? null;
  if (!merchant && !city && !amount && !reference) return null;
  return { amount, merchant, city, externalReference: reference };
}

export function parseQrExpense(payload: string): ParsedQrExpense | null {
  const value = payload.trim();
  if (!value) return null;

  try {
    const json = JSON.parse(value) as Record<string, unknown>;
    const amountValue = json.amount ?? json.total ?? json.transactionAmount;
    const amount = amountValue === undefined || amountValue === null || amountValue === "" ? null : String(amountValue);
    const merchantValue = json.merchantName ?? json.merchant ?? json.name;
    const merchant = merchantValue === undefined || merchantValue === null ? null : String(merchantValue).trim() || null;
    if ((amount === null || /^\d+(?:\.\d{1,2})?$/.test(amount)) && (amount === null || Number(amount) > 0) && (merchant || amount)) {
      return { amount: amount === null ? null : Number(amount).toFixed(2), merchant, city: null, externalReference: null };
    }
  } catch {
  }

  const amountMatch = value.match(/(?:amount|total|am)[=:]\s*(\d+(?:\.\d{1,2})?)/i);
  const merchantMatch = value.match(/(?:merchant|merchantName|name)[=:]([^&|]+)/i);
  if (amountMatch || merchantMatch) {
    const amount = amountMatch ? Number(amountMatch[1]).toFixed(2) : null;
    if (amount !== null && Number(amount) <= 0) return null;
    return {
      amount,
      merchant: merchantMatch?.[1]?.trim() || null,
      city: null,
      externalReference: value.match(/(?:reference|ref)[=:]([^&|]+)/i)?.[1]?.trim() ?? null,
    };
  }

  return parseEmv(value);
}

export function calculateEmvCrc(valueWithoutCrc: string): string {
  return crc16Ccitt(valueWithoutCrc);
}
