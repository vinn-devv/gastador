import { parseMoney, toDecimalString } from "./money";
import { parseGeneralReceipt } from "./receipt-parser";

export interface ReceiptOcrBlock {
  text: string;
  boundingBox: { x: number; y: number; width: number; height: number };
}

export interface ReceiptTotalCandidate {
  amount: string;
  score: number;
  label: string | null;
  reasons: string[];
}

export interface ReceiptItem {
  quantity: number;
  name: string;
  unitPrice: string;
  lineTotal: string;
}

export interface ReceiptSchemaItem {
  name: string;
  quantity: number;
  amount: number | null;
  category: "food" | "drinks" | "groceries" | "transport" | "shopping" | "health" | "bills" | "entertainment" | "other";
  uncertain: boolean;
}

export interface ReceiptExtraction {
  status: "ok" | "partial" | "unreadable";
  currency: string | null;
  schemaItems: ReceiptSchemaItem[];
  needsReview: boolean;
  issues: string[];
  confidenceScore: number;
  retakeTip: string | null;
  amount: string | null;
  subtotal: string | null;
  tax: string | null;
  tip: string | null;
  discount: string | null;
  items: ReceiptItem[];
  address: string | null;
  merchant: string | null;
  description: string | null;
  date: string | null;
  rawText: string;
  confidence: "high" | "medium" | "low";
  reasons: string[];
  candidates: ReceiptTotalCandidate[];
  adjustments?: { id: string; type: string; label: string; amount: string; sourceLines: number[] }[];
  warnings?: string[];
  suspiciousRows?: string[];
  ambiguousDate?: boolean;
}

const LABELS = [
  { value: "GRAND TOTAL", strength: 7 },
  { value: "TOTAL PAYABLE", strength: 7 },
  { value: "TOTAL AMOUNT", strength: 6 },
  { value: "AMOUNT PAID", strength: 6 },
  { value: "AMOUNT DUE", strength: 6 },
  { value: "BALANCE DUE", strength: 6 },
  { value: "BALANCE TO PAY", strength: 6 },
  { value: "INVOICE TOTAL", strength: 6 },
  { value: "NET AMOUNT", strength: 5 },
  { value: "TOTAL SALES", strength: 5 },
  { value: "AMT DUE", strength: 5 },
  { value: "TOTAL", strength: 4 },
];
const TOTAL_EXCLUSION = /\b(change|cash|tender|tax|vat|gst|discount|subtotal|sub\s*total)\b/i;
const DESCRIPTION_IGNORE_LINE = /\b(sub\s?total|grand\s*total|total\s*due|total\s*payable|amount\s*paid|amount\s*due|amt\s*due|balance\s*(?:due|to pay)|invoice\s*total|net\s*amount|total\s*sales|sales\s*tax|vatable\s*sales|vat\s*exempt(?:\s*sales)?|zero\s*rated(?:\s*sales)?|vat\s*sales|vat\s*(?:amount|able)|tax|vat|gst|tip|service\s*charge|service\s*fee|gratuity|senior\s*citizen|pwd|discount|sc\s*discount|address|street|road|avenue|boulevard|postal|zip|change|cash|tender|savings|price|receipt|invoice|official\s*receipt|sales\s*invoice|or\s*(?:no|number)|si\s*(?:no|number)|tin|bir|cashier|manager|terminal|thank you|tel\.?|phone|barcode)\b/i;
const MONEY_PATTERN = /(?<![A-Za-z0-9])(?:(?:US\$|CA\$|A\$|S\$|RM|PHP|USD|[$₱€£¥₹₩฿₫P])\s*)?(?:[0-9OIlS]{1,3}(?:[, ][0-9OIlS]{3})*(?:[.,]\s*[0-9OIlS]{2})?|[0-9OIlS]{4,}(?:[.,]\s*[0-9OIlS]{2})?)/gi;

function normalizeNumberToken(token: string): string {
  return token.replace(/[0-9OIlS]+/g, (part) => {
    if (!/\d/.test(part)) return part;
    return part.replace(/[OIlS]/g, (character) => character === "O" ? "0" : character === "S" ? "5" : "1");
  });
}

function parseAmountToken(raw: string, allowDroppedDecimal = false): string | null {
  let token = normalizeNumberToken(raw).replace(/US\$|CA\$|A\$|S\$|RM|PHP|USD|[$₱€£¥₹₩฿₫P]/gi, "").trim();
  if (!token) return null;
  if (/^\d{1,3}(?:,\d{3})+ \d{2}$/.test(token)) token = token.replace(/ /g, "").replace(/(\d{2})$/, ".$1");
  else if (/^\d{1,3}(?:,\d{3})+$/.test(token)) token = token.replace(/,/g, "");
  else if (/^\d+,\d{2}$/.test(token)) token = token.replace(",", ".");
  else if (/^\d{1,3}(?:,\d{3})+\.\d{2}$/.test(token)) token = token.replace(/,/g, "");
  else if (/^\d+\.\d{2}$/.test(token)) token = token;
  else if (/^\d+ \d{2}$/.test(token)) token = token.replace(" ", ".");
  else if (/^\d{1,3}(?: \d{3})+$/.test(token)) token = token.replace(/ /g, "");
  else if (/^\d{4,}$/.test(token)) token = allowDroppedDecimal && token.length <= 7 ? token.slice(0, -2) + "." + token.slice(-2) : token;
  else if (/^\d{1,3}$/.test(token)) token = token;
  else return null;
  const cents = parseMoney(token);
  return cents !== null && cents >= 0 ? toDecimalString(cents) : null;
}

function moneyTokens(line: string, allowDroppedDecimal = false): string[] {
  const matches = line.match(MONEY_PATTERN) ?? [];
  return matches.map((token) => parseAmountToken(token, allowDroppedDecimal)).filter((value): value is string => value !== null);
}

function normalizedLabel(value: string): string {
  return value.toUpperCase().replace(/0/g, "O").replace(/1/g, "I").replace(/5/g, "S").replace(/[^A-Z]/g, "");
}

function editDistanceOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      edits += 1;
      if (edits > 1) return false;
      if (a.length > b.length) i += 1;
      else if (b.length > a.length) j += 1;
      else { i += 1; j += 1; }
    }
  }
  if (i < a.length || j < b.length) edits += 1;
  return edits <= 1;
}

function matchTotalLabel(line: string): { label: string; strength: number } | null {
  if (TOTAL_EXCLUSION.test(line)) return null;
  let best: { label: string; strength: number } | null = null;
  for (const entry of LABELS) {
    const target = normalizedLabel(entry.value);
    const words = line.toUpperCase().match(/[A-Z0-9]+/g) ?? [];
    const joined = normalizedLabel(words.join(""));
    if (joined.includes(target) || editDistanceOne(joined, target)) {
      if (!best || entry.strength > best.strength) best = { label: entry.value, strength: entry.strength };
    }
  }
  return best;
}

function isDateOnlyLine(line: string): boolean {
  return /^\s*(?:20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]20\d{2}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+20\d{2})\s*$/i.test(line);
}

function medianValue(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
}

function visualRows(blocks: ReceiptOcrBlock[]): string[] {
  const valid = blocks.flatMap((item) => {
    const textLines = item.text.split(/\r?\n/).map((text) => text.trim()).filter(Boolean);
    if (textLines.length <= 1) return textLines.length ? [{ ...item, text: textLines[0] }] : [];
    const lineHeight = item.boundingBox.height / textLines.length;
    return textLines.map((text, index) => ({
      text,
      boundingBox: {
        ...item.boundingBox,
        y: item.boundingBox.y + lineHeight * index,
        height: lineHeight,
      },
    }));
  });
  if (!valid.length) return [];
  const heights = valid.map((item) => Math.max(item.boundingBox.height, 0.001));
  // Use a narrow row tolerance so adjacent item names cannot collapse into one row.
  const tolerance = medianValue(heights) * 0.4;
  const slopes: number[] = [];
  const middleX = (Math.min(...valid.map((item) => item.boundingBox.x)) + Math.max(...valid.map((item) => item.boundingBox.x))) / 2;
  const leftRows = valid.filter((item) =>
    item.boundingBox.x < middleX &&
    (fieldLabel(item.text) !== null || /^\s*\d+\s+\D/.test(item.text)),
  ).sort((a, b) => a.boundingBox.y - b.boundingBox.y);
  const rightAmounts = valid.filter((item) =>
    item.boundingBox.x >= middleX && moneyTokens(item.text, true).length > 0,
  ).sort((a, b) => a.boundingBox.y - b.boundingBox.y);
  // Estimate tilt only when each detected left-column row has a matching
  // right-column amount. With unequal counts, OCR has omitted or combined rows;
  // guessing alignment can shift the final TOTAL onto the TIP amount.
  if (leftRows.length > 1 && leftRows.length === rightAmounts.length) {
    for (let index = 0; index < leftRows.length; index += 1) {
      const left = leftRows[index];
      const right = rightAmounts[index];
      const dx = right.boundingBox.x - left.boundingBox.x;
      if (Math.abs(dx) > 0.2) {
        slopes.push((right.boundingBox.y - left.boundingBox.y) / dx);
      }
    }
  }
  const slope = Math.max(-0.35, Math.min(0.35, medianValue(slopes)));
  const adjusted = valid.map((item) => ({
    text: item.text.trim(),
    x: item.boundingBox.x,
    y: item.boundingBox.y + item.boundingBox.height / 2 - slope * item.boundingBox.x,
  })).sort((a, b) => a.y - b.y);
  const groups: { y: number; parts: typeof adjusted }[] = [];
  for (const item of adjusted) {
    let group = groups.find((candidate) => Math.abs(candidate.y - item.y) <= tolerance);
    if (!group) {
      group = { y: item.y, parts: [] };
      groups.push(group);
    }
    group.parts.push(item);
    group.y = group.parts.reduce((total, part) => total + part.y, 0) / group.parts.length;
  }
  return groups.sort((a, b) => a.y - b.y).map((group) =>
    group.parts.sort((a, b) => a.x - b.x).map((part) => part.text).join(" "),
  );
}

function normalizeLabel(value: string): string {
  return value.toUpperCase().replace(/0/g, "O").replace(/1/g, "I").replace(/5/g, "S").replace(/[^A-Z]/g, "");
}

function fuzzyLabel(value: string, target: string): boolean {
  const source = normalizeLabel(value);
  if (source.includes(target)) return true;
  if (Math.abs(source.length - target.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < source.length && j < target.length) {
    if (source[i] === target[j]) { i += 1; j += 1; continue; }
    edits += 1;
    if (edits > 1) return false;
    if (source.length > target.length) i += 1;
    else if (target.length > source.length) j += 1;
    else { i += 1; j += 1; }
  }
  if (i < source.length || j < target.length) edits += 1;
  return edits <= 1;
}

function normalizedMoney(line: string): string[] {
  return moneyTokens(line, true).map((value) => {
    const cents = parseMoney(value);
    return cents === null ? value : toDecimalString(cents);
  });
}

function fieldLabel(line: string): { field: "subtotal" | "tax" | "tip" | "discount" | "total"; label: string; strength: number } | null {
  if (/\bservice\s*charge\b/i.test(line)) return { field: "tip", label: "TIP", strength: 0 };
  // Match the printed label independently from its currency and amount. Including
  // the amount in fuzzy matching can make short labels fail on zero-value fields.
  const labelText = line
    .replace(MONEY_PATTERN, " ")
    .replace(/[$₱]/g, " ")
    .replace(/(?<![A-Za-z0-9])P(?=\s*\d)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (/\bsub\s*total\b/i.test(labelText) || fuzzyLabel(labelText, "SUBTOTAL")) return { field: "subtotal", label: "SUBTOTAL", strength: 0 };
  // Philippine VAT breakdown lines are informational bases, not the VAT amount.
  if (/\b(vatable\s*sales|vat\s*exempt(?:\s*sales)?|zero\s*rated(?:\s*sales)?|vat\s*sales)\b/i.test(labelText)) return null;
  if (/\b(vat\s*(?:amount|payable)|sales\s*tax|tax|vat|gst)\b/i.test(labelText)) return { field: "tax", label: "TAX", strength: 0 };
  if (/\b(tip|service\s*charge|gratuity)\b/i.test(labelText)) return { field: "tip", label: "TIP", strength: 0 };
  if (/\b(discount|senior\s*citizen|pwd)\b/i.test(labelText)) return { field: "discount", label: "DISCOUNT", strength: 0 };
  for (const label of ["GRANDTOTAL", "TOTALPAYABLE", "TOTALAMOUNT", "AMOUNTPAID", "AMOUNTDUE", "BALANCEDUE", "BALANCETOPAY", "INVOICETOTAL", "TOTALSALES", "NETAMOUNT", "AMTDUE", "TOTAL"]) {
    if (label === "TOTAL" && /\bsub\s*total\b/i.test(labelText)) continue;
    if (fuzzyLabel(labelText, label)) return { field: "total", label, strength: label === "TOTAL" ? 8 : 10 };
  }
  return null;
}
function isAddressLikeLine(line: string): boolean {
  const value = line.trim();
  if (/^\d{1,6}\s+.+\b(?:st|street|rd|road|ave|avenue|blvd|boulevard|way|drive|dr|lane|ln)\b.*\b\d{4,6}(?:-\d{4})?\s*$/i.test(value)) return true;
  if (/^\d{1,6}\s+.+,\s*[A-Z]{2}\s+\d{5}(?:-\d{4})?\s*$/i.test(value)) return true;
  return false;
}

function parseAmount(lines: string[]): {
  amount: string | null;
  subtotal: string | null;
  tax: string | null;
  tip: string | null;
  discount: string | null;
  items: ReceiptItem[];
  confidence: ReceiptExtraction["confidence"];
  reasons: string[];
  candidates: ReceiptTotalCandidate[];
} {
  const fields: { field: string; amount: string; index: number; label: string; strength: number }[] = [];
  const used = new Set<number>();
  for (let i = 0; i < lines.length; i += 1) {
    const label = fieldLabel(lines[i]);
    if (!label) continue;
    let amount = normalizedMoney(lines[i]).at(-1) ?? null;
    let amountIndex = i;
    if (!amount && lines[i + 1] && !fieldLabel(lines[i + 1]) && !used.has(i + 1)) {
      const next = normalizedMoney(lines[i + 1]);
      if (next.length === 1 && lines[i + 1].replace(MONEY_PATTERN, "").trim().length < 5) {
        amount = next[0];
        amountIndex = i + 1;
        used.add(i + 1);
      }
    }
    if (amount) fields.push({ field: label.field, amount, index: amountIndex, label: label.label, strength: label.strength });
  }
  const get = (field: string) => [...fields].reverse().find((item) => item.field === field)?.amount ?? null;
  const subtotal = get("subtotal");
  const tax = get("tax");
  const tip = get("tip");
  const discount = get("discount");
  const items: ReceiptItem[] = [];
  for (const line of lines) {
    if (isAddressLikeLine(line) || DESCRIPTION_IGNORE_LINE.test(line) || fieldLabel(line)) continue;
    const tokens = line.match(MONEY_PATTERN) ?? [];
    if (!tokens.length) continue;
    const amounts = normalizedMoney(line);
    const amount = amounts.at(-1);
    if (!amount) continue;
    const before = line.slice(0, line.lastIndexOf(tokens[tokens.length - 1])).trim();
    const pricedQuantity = before.match(/^(.+?)\s+(\d{1,3})\s*(?:x|×|@)\s*([0-9][0-9,]*(?:\.\d{2})?)$/i);
    const prefixQuantity = before.match(/^\s*(\d{1,3})(?:\s*[x×]\s*|\s+)(.+)$/i);
    const suffixQuantity = before.match(/^(.+?)\s+(?:x\s*)?(\d{1,3})\s*(?:x)?$/i);
    const labeledQuantity = before.match(/^(.+?)\s+(?:qty|quantity)\s*[:x]?\s*(\d{1,3})$/i);
    let quantity = 1;
    let name = before;
    if (pricedQuantity && pricedQuantity[1].trim().length >= 2) {
      quantity = Number(pricedQuantity[2]);
      name = pricedQuantity[1];
    } else if (prefixQuantity && prefixQuantity[2].trim().length >= 2) {
      quantity = Number(prefixQuantity[1]);
      name = prefixQuantity[2];
      if (amounts.length > 1) {
        name = name.replace(/\s+[@x×]?\s*[₱$€£]?\s*[0-9][0-9,]*(?:\.\d{2})?$/i, "");
      }
    } else if (labeledQuantity && labeledQuantity[1].trim().length >= 2) {
      quantity = Number(labeledQuantity[2]);
      name = labeledQuantity[1];
    } else if (suffixQuantity && suffixQuantity[1].trim().length >= 2) {
      quantity = Number(suffixQuantity[2]);
      name = suffixQuantity[1];
    }
    name = name.replace(/^[\s:*-]+|[\s:*-]+$/g, "").trim();
    if (name.length < 2 || !/[A-Za-z]/.test(name) || quantity < 1 || quantity > 999) continue;
    const cents = parseMoney(amount);
    if (cents === null) continue;
    const firstAmount = amounts.length > 1 ? parseMoney(amounts[0]) : null;
    const unitCents = quantity > 1 && firstAmount !== null && Math.abs(firstAmount * quantity - cents) <= 2
      ? firstAmount
      : Math.round(cents / quantity);
    items.push({
      quantity,
      name,
      lineTotal: toDecimalString(cents),
      unitPrice: toDecimalString(unitCents),
    });
  }
  const itemSum = items.length ? items.reduce((total, item) => total + (parseMoney(item.lineTotal) ?? 0), 0) : null;
  const subCents = subtotal ? parseMoney(subtotal) : null;
  const taxCents = tax ? parseMoney(tax) ?? 0 : 0;
  const tipCents = tip ? parseMoney(tip) ?? 0 : 0;
  const discountCents = discount ? parseMoney(discount) ?? 0 : 0;
  // Receipts may print VAT as an informational breakdown while item prices
  // and subtotal are already VAT-inclusive. Accept both common conventions.
  const expected = subCents === null ? null : subCents + taxCents + tipCents - discountCents;
  const expectedWithIncludedTax = subCents === null ? null : subCents + tipCents - discountCents;
  const matchesExpected = (cents: number) =>
    (expected !== null && Math.abs(cents - expected) <= 2) ||
    (expectedWithIncludedTax !== null && Math.abs(cents - expectedWithIncludedTax) <= 2);
  const itemsAgree = itemSum !== null && subCents !== null && Math.abs(itemSum - subCents) <= 2;
  const candidates: ReceiptTotalCandidate[] = [];
  for (const field of fields.filter((item) => item.field === "total")) {
    const cents = parseMoney(field.amount);
    if (cents === null) continue;
    const reasons = ["Matched " + field.label + " label"];
    let score = field.strength + 40;
    if (field.index >= Math.floor(lines.length * 0.65)) { score += 12; reasons.push("Located in the lower part of the receipt"); }
    if (matchesExpected(cents)) {
      score += 60;
      reasons.push("Matches subtotal with either tax-exclusive or tax-inclusive pricing");
    }
    if (itemsAgree) { score += 20; reasons.push("Subtotal agrees with the item prices"); }
    candidates.push({ amount: field.amount, score, label: field.label, reasons });
  }
  if ((expected !== null || expectedWithIncludedTax !== null) &&
    (tax !== null || tip !== null || discount !== null) &&
    itemsAgree &&
    !candidates.some((item) => matchesExpected(parseMoney(item.amount) ?? -1))) {
    const bottomAmounts = lines.flatMap((line, index) => normalizedMoney(line).map((amount) => ({ amount, index })))
      .filter((item) => item.index >= Math.floor(lines.length * 0.65))
      .sort((a, b) => b.index - a.index);
    const match = bottomAmounts.find((item) => matchesExpected(parseMoney(item.amount) ?? -1));
    if (match) candidates.push({ amount: match.amount, score: 110, label: null, reasons: ["Bottom amount matches the subtotal using tax-inclusive or tax-exclusive pricing"] });
  }
  candidates.sort((a, b) => b.score - a.score);
  const selected = candidates[0] ?? null;
  const agrees = selected !== null && matchesExpected(parseMoney(selected.amount) ?? -1);
  const confidence: ReceiptExtraction["confidence"] = selected && agrees && (selected.label !== null || itemsAgree) ? "high" : selected && selected.score >= 50 ? "medium" : "low";
  const reasons = selected?.reasons ?? ["No reliable total amount could be identified"];
  if (!selected && subtotal) reasons.push("Subtotal alone is not treated as the receipt total");
  return { amount: selected?.amount ?? null, subtotal, tax, tip, discount, items, confidence, reasons, candidates };
}

function parseItemCategory(name: string): ReceiptSchemaItem["category"] {
  const value = name.toLowerCase();
  if (/\b(coffee|tea|juice|water|soda|coke|pepsi|milk|drink|shake|smoothie)\b/.test(value)) return "drinks";
  if (/\b(rice|bread|meat|chicken|beef|pork|fish|egg|vegetable|fruit|grocery|noodle|pasta|snack)\b/.test(value)) return "groceries";
  if (/\b(food|meal|burger|pizza|salad|steak|fries|sandwich|soup|dessert|cake)\b/.test(value)) return "food";
  if (/\b(fare|jeep|bus|train|taxi|grab|toll|parking|gasoline|fuel)\b/.test(value)) return "transport";
  if (/\b(medicine|pharmacy|clinic|hospital|doctor|vitamin)\b/.test(value)) return "health";
  if (/\b(electric|electricity|water bill|internet|subscription|load|utility)\b/.test(value)) return "bills";
  if (/\b(movie|cinema|game|concert|ticket)\b/.test(value)) return "entertainment";
  if (/\b(shirt|clothes|shoes|bag|accessory|electronics|phone|charger)\b/.test(value)) return "shopping";
  return "other";
}

function detectCurrency(text: string): string | null {
  if (/₱|\bPHP\b|(?<![A-Za-z])P\s*\d[0-9,]*(?:\.\d{2})?/i.test(text)) return "PHP";
  if (/\bUSD\b|US\$/.test(text)) return "USD";
  if (/\bCAD\b|CA\$/.test(text)) return "CAD";
  if (/\bAUD\b|A\$/.test(text)) return "AUD";
  if (/\bSGD\b|S\$/.test(text)) return "SGD";
  if (/\bMYR\b|\bRM\s*\d/.test(text)) return "MYR";
  if (/€|\bEUR\b/.test(text)) return "EUR";
  if (/£|\bGBP\b/.test(text)) return "GBP";
  if (/₹|\bINR\b/.test(text)) return "INR";
  if (/₩|\bKRW\b/.test(text)) return "KRW";
  if (/฿|\bTHB\b/.test(text)) return "THB";
  if (/₫|\bVND\b/.test(text)) return "VND";
  if (/¥|\bJPY\b/.test(text)) return "JPY";
  if (/\bCNY\b|元/.test(text)) return "CNY";
  return null;
}

function parseReceiptDate(text: string): string | null {
  const source = text.normalize("NFKC");
  const iso = source.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (iso) {
    const [, year, month, day] = iso;
    const value = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    return isValidIsoDate(value) ? value : null;
  }

  const numeric = source.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  if (numeric) {
    const [, first, second, year] = numeric;
    const a = Number(first);
    const b = Number(second);
    if (a <= 12 && b <= 12) return null;
    const day = a > 12 ? first : second;
    const month = a > 12 ? second : first;
    const value = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    return isValidIsoDate(value) ? value : null;
  }

  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const monthPattern = "(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
  const monthFirst = source.match(new RegExp("\\b" + monthPattern + "\\s+(\\d{1,2}),?\\s+(20\\d{2})\\b", "i"));
  const dayFirst = source.match(new RegExp("\\b(\\d{1,2})[\\s,./-]+" + monthPattern + "[\\s,./-]+(20\\d{2})\\b", "i"));
  const named = monthFirst
    ? { month: monthFirst[1], day: monthFirst[2], year: monthFirst[3] }
    : dayFirst
      ? { month: dayFirst[2], day: dayFirst[1], year: dayFirst[3] }
      : null;
  if (!named) return null;

  const month = months.indexOf(named.month.slice(0, 3).toLowerCase()) + 1;
  if (month === 0) return null;
  const value = `${named.year}-${String(month).padStart(2, "0")}-${named.day.padStart(2, "0")}`;
  return isValidIsoDate(value) ? value : null;
}

function isValidIsoDate(value: string): boolean {
  const match = value.match(/^(20\d{2})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  // Validate as a UTC calendar date so the result is independent of the
  // device timezone (local midnight in UTC+8 otherwise shifts to the prior day).
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

function parseMerchant(lines: string[]): string | null {
  const ignored = /\b(receipt|invoice|official receipt|vat reg|tin|cashier|manager|terminal|date|time|store|register|tel\.?|phone|city index|thank you|mediamodifier|modif\.ai)\b/i;
  const candidate = lines.slice(0, 5).find((line) =>
    line.length >= 3 &&
    line.length <= 48 &&
    !/\d/.test(line) &&
    !isAddressLikeLine(line) &&
    !/^city[\s,].*\b(?:state|province)\b.*\bzip\b/i.test(line) &&
    !/^\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}$/.test(line) &&
    !ignored.test(line) &&
    /[a-z]{3}/i.test(line),
  );
  return candidate ?? null;
}

function parseDescription(lines: string[]): string | null {
  const items = lines
    .filter((line) => !isAddressLikeLine(line) && !DESCRIPTION_IGNORE_LINE.test(line) && moneyTokens(line).length > 0)
    .map((line) => line.replace(MONEY_PATTERN, "").replace(/\s+/g, " ").trim())
    .filter((line) => line.length >= 3 && !/^\d+$/.test(line) && !/mediamodifier|modif\.ai/i.test(line));
  return items.length ? [...new Set(items)].slice(0, 5).join(", ") : null;
}

function parseReceiptTextLegacy(rawText: string, blocks: ReceiptOcrBlock[] = []): ReceiptExtraction {
  const textLines = rawText.split(/\r?\n/).map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
  const blockLines = blocks.length ? visualRows(blocks) : [];
  const blockParsed = blockLines.length ? parseAmount(blockLines) : null;
  const textParsed = blocks.length ? parseAmount(textLines) : null;
  // Visual boxes can be incomplete or grouped incorrectly by on-device OCR.
  // Prefer their result only when it is at least as reliable as the complete
  // recognized text; otherwise retain the complete text's item rows and totals.
  const useTextFallback = !!textParsed && (
    !blockParsed ||
    (textParsed.confidence === "high" && blockParsed.confidence !== "high") ||
    (textParsed.confidence === blockParsed.confidence &&
      textParsed.items.length > blockParsed.items.length)
  );
  const parsed = useTextFallback ? textParsed! : blockParsed ?? parseAmount(textLines);
  const lines = useTextFallback || !blockLines.length ? textLines : blockLines;
  if (blocks.length) {
    const top = Math.min(...blocks.map((item) => item.boundingBox.y));
    const bottom = Math.max(...blocks.map((item) => item.boundingBox.y + item.boundingBox.height));
    const lowerThreshold = bottom - (bottom - top) * 0.35;
    const bottomMoneyBlocks = blocks.filter((item) =>
      item.boundingBox.y + item.boundingBox.height / 2 >= lowerThreshold && moneyTokens(item.text, true).length > 0,
    );
    const tallest = [...bottomMoneyBlocks].sort((a, b) => b.boundingBox.height - a.boundingBox.height)[0];
    const prominentAmount = tallest ? moneyTokens(tallest.text, true).at(-1) : null;
    if (prominentAmount) {
      const candidate = parsed.candidates.find((item) => item.amount === prominentAmount);
      if (candidate) {
        candidate.score += 8;
        candidate.reasons.push("Amount is in the largest-font lower receipt block");
        parsed.candidates.sort((a, b) => b.score - a.score);
        parsed.amount = parsed.candidates[0]?.amount ?? parsed.amount;
      }
    }
  }
  const merchant = parseMerchant(lines);
  const address = lines.find((line) => /\d/.test(line) && /\b(st|street|rd|road|ave|avenue|blvd|boulevard|way|city|ca)\b/i.test(line)) ?? null;
  const schemaItems: ReceiptSchemaItem[] = parsed.items.map((item) => ({
    name: item.name,
    quantity: item.quantity,
    amount: Number(item.lineTotal),
    category: parseItemCategory(item.name),
    uncertain: false,
  }));
  const issues: string[] = [];
  const itemSum = parsed.items.reduce((sum, item) => sum + (parseMoney(item.lineTotal) ?? 0), 0);
  const subtotalCents = parsed.subtotal === null ? null : parseMoney(parsed.subtotal);
  const totalCents = parsed.amount === null ? null : parseMoney(parsed.amount);
  if (!merchant) issues.push("Merchant name could not be read.");
  if (!parsed.items.length) issues.push("No purchased items with readable amounts were detected.");
  if (parsed.amount === null) issues.push("A reliable final total could not be identified.");
  if (subtotalCents === null) issues.push("Subtotal is missing or unreadable, so item arithmetic cannot be verified.");
  else if (parsed.items.length && Math.abs(itemSum - subtotalCents) > 2) issues.push("The sum of item amounts does not match the printed subtotal.");
  const taxCents = parsed.tax === null ? 0 : parseMoney(parsed.tax) ?? 0;
  const tipCents = parsed.tip === null ? 0 : parseMoney(parsed.tip) ?? 0;
  const discountCents = parsed.discount === null ? 0 : parseMoney(parsed.discount) ?? 0;
  const taxExclusiveTotal = subtotalCents === null ? null : subtotalCents + taxCents + tipCents - discountCents;
  const taxInclusiveTotal = subtotalCents === null ? null : subtotalCents + tipCents - discountCents;
  if (subtotalCents !== null && totalCents !== null &&
    Math.abs(totalCents - (taxExclusiveTotal ?? 0)) > 2 &&
    Math.abs(totalCents - (taxInclusiveTotal ?? 0)) > 2) {
    issues.push("Subtotal, tax, tip, and discount do not reconcile with the final total.");
  }
  const complete = !!merchant && schemaItems.length > 0 && totalCents !== null;
  const unreadable = !merchant && schemaItems.length === 0 && totalCents === null;
  const status: ReceiptExtraction["status"] = unreadable ? "unreadable" : complete && issues.length === 0 ? "ok" : "partial";
  const confidenceScore = status === "unreadable" ? 0 : Math.max(0.15, Math.min(0.99,
    (parsed.confidence === "high" ? 0.92 : parsed.confidence === "medium" ? 0.68 : 0.38) -
    (issues.length * 0.07) - (blocks.length ? 0 : 0.04),
  ));
  return {
    status,
    currency: detectCurrency(rawText),
    schemaItems,
    needsReview: issues.length > 0 || status !== "ok",
    issues,
    confidenceScore,
    retakeTip: status === "ok" ? null : !merchant
      ? "Retake the full receipt with the merchant name clearly visible."
      : parsed.amount === null
        ? "Retake with the full bottom of the receipt and final total visible."
        : "Retake a clear, straight-on photo showing all item names and amounts.",
    amount: parsed.amount,
    subtotal: parsed.subtotal,
    tax: parsed.tax,
    tip: parsed.tip,
    discount: parsed.discount,
    items: parsed.items,
    address,
    merchant,
    description: parsed.items.length ? parsed.items.map((item) => item.name).join(", ") : parseDescription(lines),
    date: parseReceiptDate(rawText),
    rawText,
    confidence: parsed.confidence,
    reasons: parsed.reasons,
    candidates: parsed.candidates,
  };
}
export function parseReceiptText(rawText: string, blocks: ReceiptOcrBlock[] = []): ReceiptExtraction {
  const visualText = blocks.length ? visualRows(blocks).join("\n") : rawText;
  const parsed = parseGeneralReceipt(visualText);
  const legacy = parseReceiptTextLegacy(rawText, blocks);
  const items = parsed.items.length ? parsed.items.map((item) => ({
    quantity: item.quantity,
    name: item.name,
    unitPrice: item.unitPrice ?? (item.quantity ? (Number(item.amount) / item.quantity).toFixed(2) : item.amount),
    lineTotal: item.amount,
  })) : blocks.length ? legacy.items : [];
  const schemaItems: ReceiptSchemaItem[] = items.map((item) => ({
    name: item.name,
    quantity: item.quantity,
    amount: Number(item.lineTotal),
    category: parseItemCategory(item.name),
    uncertain: parsed.status === "needs_review",
  }));
  const effectiveAmount = parsed.total ?? legacy.amount;
  const issues = [...new Set(parsed.warnings.filter((warning) => !(legacy.amount && warning.includes("No reliable final total"))))];
  const candidates = parsed.totalCandidates.map((candidate) => ({ amount: candidate.amount, score: candidate.priority * 25, label: candidate.label, reasons: ["Matched summary total label"] }));
  const effectiveConfidence = parsed.total === null && legacy.amount !== null
    ? legacy.confidence === "high" ? 0.92 : legacy.confidence === "medium" ? 0.68 : 0.38
    : parsed.confidence;
  const confidence = effectiveConfidence >= 0.8 ? "high" : effectiveConfidence >= 0.55 ? "medium" : "low";
  const status: ReceiptExtraction["status"] = !items.length && !effectiveAmount ? "unreadable" : issues.length ? "partial" : "ok";
  return {
    ...legacy,
    status,
    currency: parsed.currency ?? legacy.currency,
    schemaItems,
    needsReview: status !== "ok",
    issues,
    confidenceScore: effectiveConfidence,
    retakeTip: status === "ok" ? null : "Review the highlighted receipt rows and correct any uncertain values.",
    amount: effectiveAmount,
    subtotal: parsed.subtotal ?? legacy.subtotal,
    tax: parsed.tax ?? legacy.tax,
    tip: parsed.adjustments.find((row) => row.type === "tip" || row.type === "service_charge")?.amount ?? legacy.tip,
    discount: parsed.adjustments.find((row) => row.type === "discount")?.amount ?? legacy.discount,
    items,
    merchant: parsed.merchant,
    date: parsed.date ?? legacy.date,
    confidence,
    reasons: parsed.warnings,
    candidates: candidates.length ? candidates : legacy.candidates,
    adjustments: parsed.adjustments,
    warnings: parsed.warnings,
    suspiciousRows: parsed.suspiciousRows,
    ambiguousDate: parsed.ambiguousDate,
  };
}
