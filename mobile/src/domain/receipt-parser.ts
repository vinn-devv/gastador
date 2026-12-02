export type ReceiptAdjustmentType = "discount" | "tax" | "vat" | "service_charge" | "tip" | "rounding" | "other";
export type ReceiptRowKind = "item" | ReceiptAdjustmentType;

export interface GeneralReceiptItem {
  id: string;
  name: string;
  quantity: number;
  unitPrice: string | null;
  amount: string;
  confidence: number;
  sourceLines: number[];
}

export interface GeneralReceiptAdjustment {
  id: string;
  type: ReceiptAdjustmentType;
  label: string;
  amount: string;
  confidence: number;
  sourceLines: number[];
}

export interface GeneralReceiptResult {
  merchant: string;
  date: string | null;
  time: string | null;
  currency: string | null;
  items: GeneralReceiptItem[];
  adjustments: GeneralReceiptAdjustment[];
  subtotal: string | null;
  tax: string | null;
  total: string | null;
  confidence: number;
  status: "ok" | "needs_review";
  warnings: string[];
  suspiciousRows: string[];
  ambiguousDate: boolean;
  totalCandidates: { label: string; amount: string; priority: number }[];
}

export interface GeneralReceiptOptions {
  locale?: "PH" | "US" | "GB" | "EU";
  itemScoreThreshold?: number;
  reconciliationTolerance?: number;
}

type MoneyToken = { raw: string; amount: string; start: number; end: number; hasCurrency: boolean; hasDecimal: boolean };
type ItemCandidate = { amount: string | null; name: string; quantity: number; unitPrice: string | null; score: number; sourceLines: number[]; unitMismatch: boolean };

const SUMMARY = /\b(sub\s*total|sub-total|grand\s*total|invoice\s*total|net\s*amount|total\s*(?:due|payable|amount|sales)?|amount\s*(?:due|paid|payable|to\s*pay)|amt\s*due|balance\s*(?:due|to pay)|vat|vatable\s*sales|vat\s*exempt|zero\s*rated|sales\s*tax|tax|gst|service\s*charge|service\s*fee|gratuity|tip|discount|senior\s*(?:citizen)?|pwd|sc\s*discount|promo|cash|tender|change|rounding|sukli|kabuuan|halaga\s*ng\s*babayaran|buwis|diskwento|serbisyo)\b/i;
const META = /\b(branch|register|terminal|cashier|order|table|tel|telephone|address|tin|invoice|\bsi\b|\bor\b|card|approval|reference|ref|date|time|phone|customer|receipt|official|transaction|batch|auth|member|loyalty|vat reg|serial)\b/i;
const DATE_RE = /\b(?:20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]20\d{2}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+20\d{2}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+20\d{2})\b/i;
const MONEY_RE = /(?<![A-Za-z])(?:\(\s*)?(?:(?:₱|PHP\b|USD\b|US\$|P(?=\s*[0-9OQIl|S])|\$|€|£)\s*)?-?\s*(?:[0-9OQIl|S]{1,3}(?:,[0-9OQIl|S]{3})+(?:\.[0-9OQIl|S]{1,2})?|[0-9OQIl|S]{1,3}(?:\.[0-9OQIl|S]{3})+(?:,[0-9OQIl|S]{1,2})?|[0-9OQIl|S]+(?:[.,][0-9OQIl|S]{1,2})?)(?:\s*\))?-?(?![A-Za-z])/gi;

function normalizeReceiptLine(value: string): string {
  return value.normalize("NFKC").replace(/[‐‑‒–—]/g, "-").replace(/[，]/g, ",").replace(/\s+/g, " ").trim();
}

function normalizeNumeric(raw: string, locale: NonNullable<GeneralReceiptOptions["locale"]>): string {
  const hasParentheses = /^\s*\(/.test(raw) && /\)\s*$/.test(raw);
  const hasNegative = /^\s*-/.test(raw) || /-\s*$/.test(raw) || hasParentheses;
  let token = raw
    .replace(/[₱$€£]|PHP|USD|US\$|(?<![A-Za-z])P(?=\s*[0-9OQIl|S])/gi, "")
    .replace(/[()]/g, "")
    .replace(/\s/g, "")
    .trim()
    .replace(/[OQ]/gi, "0")
    .replace(/[Il|]/g, "1")
    .replace(/S/gi, "5")
    .replace(/-/g, "");
  if (!token) return "";
  if (token.includes(",") && token.includes(".")) {
    token = token.lastIndexOf(",") > token.lastIndexOf(".")
      ? token.replace(/\./g, "").replace(",", ".")
      : token.replace(/,/g, "");
  } else if (/^\d{1,3}(?:,\d{3})+$/.test(token)) {
    token = token.replace(/,/g, "");
  } else if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(token)) {
    token = token.replace(/\./g, "").replace(",", ".");
  } else if (/^\d+,\d{1,2}$/.test(token)) {
    token = token.replace(",", ".");
  } else if (locale === "EU" && /^\d{1,3}(?:\.\d{3})+$/.test(token)) {
    token = token.replace(/\./g, "");
  }
  const value = Number(token);
  if (!Number.isFinite(value)) return "";
  return (hasNegative ? -Math.abs(value) : value).toFixed(2);
}

function moneyTokens(line: string, locale: NonNullable<GeneralReceiptOptions["locale"]>): MoneyToken[] {
  return [...line.matchAll(MONEY_RE)].flatMap((match) => {
    const raw = match[0].trim();
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const after = line.slice(end);
    if (!/\d/.test(raw) ||
      (raw.endsWith("-") && /^[A-Za-z]/.test(after)) ||
      (after.startsWith("-") && /^[A-Za-z]/.test(after.slice(1)))) return [];
    const hasCurrency = /₱|\bPHP\b|\bUSD\b|US\$|(?<![A-Za-z])P(?=\s*[0-9OQIl|S])|[$€£]/i.test(raw);
    const hasDecimal = /[.,][0-9OQIl|S]{1,2}\s*\)?-?$/.test(raw);
    const amount = normalizeNumeric(raw, locale);
    if (!amount) return [];
    if (!hasCurrency && !hasDecimal && /^-?\d{4,}\.00$/.test(amount)) return [];
    return [{ raw, amount, start, end: start + match[0].length, hasCurrency, hasDecimal }];
  });
}

function moneyFromLine(line: string, locale: NonNullable<GeneralReceiptOptions["locale"]>): string | null {
  return moneyTokens(line, locale).at(-1)?.amount ?? null;
}

function normalizeLabel(line: string): string {
  return line.toUpperCase().replace(/0/g, "O").replace(/5/g, "S").replace(/1/g, "I");
}

function isAddressLine(line: string): boolean {
  const value = line.trim();
  if (/^[A-Za-z][A-Za-z .'-]*,\s*[A-Za-z][A-Za-z .'-]*\s+(?:ZIP|POSTAL(?:\s+CODE)?)$/i.test(value)) return true;
  if (!/^\s*\d{1,6}\s+[A-Za-z]/.test(value)) return false;
  const words = value.match(/[A-Za-z]{2,}/g) ?? [];
  const postalAtEnd = /\b\d{4,6}(?:-\d{4})?\s*$/.test(value);
  const addressTerm = /\b(st|street|road|rd|avenue|ave|boulevard|blvd|drive|dr|lane|ln|city|province|state|county|district|highway|hwy|barangay|brgy)\b/i.test(value);
  return (postalAtEnd && (words.length >= 3 || addressTerm || value.includes(","))) ||
    (addressTerm && words.length >= 2) || (value.includes(",") && words.length >= 3);
}

function isMerchantHeaderLine(line: string, followingLines: string[]): boolean {
  if (isMetadata(line) || isSummary(line)) return false;
  if (/^\s*\d{1,2}[-][A-Za-z][A-Za-z0-9-]*\s*$/.test(line)) return true;
  if (moneyFromLine(line, "PH") !== null) return false;
  if (/\b(shop|store|market|cafe|coffee|restaurant|steakhouse|supermarket|pharmacy|hotel|bakery|grocery|mart|diner|bistro|clinic|station)\b/i.test(line)) return true;
  return followingLines.some((candidate) => candidate.length > 0 && isMetadata(candidate));
}

function isMetadata(line: string): boolean {
  return isAddressLine(line) || META.test(line) || /^\s*store(?:\s*(?:no\.?|#|:)|\s+\d)/i.test(line) || DATE_RE.test(line) ||
    /\b\d{1,2}:\d{2}(?::\d{2})?\b/.test(line) ||
    /\b(?:\+?\d[\d ()-]{7,}\d)\b/.test(line) ||
    /\b\d{7,}\b/.test(line) ||
    /\b(?:TIN|OR|SI)\b\s*(?:NO\.?|#|:)\s*[A-Z0-9-]{4,}|\b(?:TIN|OR|SI)\b\s+\d[A-Z0-9-]{3,}/i.test(line);
}

function isSummary(line: string): boolean {
  return SUMMARY.test(normalizeLabel(line));
}

function labelType(line: string): ReceiptAdjustmentType | "subtotal" | "total" | null {
  const value = normalizeLabel(line.toLowerCase());
  if (/\b(vatable\s*sales|vat\s*exempt(?:\s*sales)?|zero\s*rated(?:\s*sales)?)\b/i.test(value)) return null;
  if (/grand\s*total|invoice\s*total|net\s*amount|total\s*(due|payable|amount)|amount\s*(due|paid|payable|to\s*pay)|amt\s*due|balance\s*(due|to pay)|kabuuan|halaga\s*ng\s*babayaran/i.test(value)) return "total";
  if (/\bsub\s*total\b/i.test(value)) return "subtotal";
  if (/\b(vat\s*(?:amount|payable)?|sales\s*tax|\btax\b|gst|buwis)\b/i.test(value)) return "tax";
  if (/\b(service\s*charge|service\s*fee|serbisyo)\b/i.test(value)) return "service_charge";
  if (/\b(tip|gratuity)\b/i.test(value)) return "tip";
  if (/\b(senior|pwd|discount|promo|diskwento)\b/i.test(value)) return "discount";
  if (/\b(rounding|round\s*off)\b/i.test(value)) return "rounding";
  if (/\b(total)\b/i.test(value)) return "total";
  if (/\b(cash|tender|change|sukli)\b/i.test(value)) return "other";
  if (/\bvat\b/i.test(value)) return "vat";
  return null;
}

function parseDateAndTime(text: string, locale: NonNullable<GeneralReceiptOptions["locale"]>): { date: string | null; time: string | null; ambiguous: boolean } {
  const timeMatch = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?\s*(AM|PM)?\b/i);
  let time: string | null = null;
  if (timeMatch) {
    let hour = Number(timeMatch[1]);
    const suffix = timeMatch[4]?.toUpperCase();
    if (suffix === "PM" && hour < 12) hour += 12;
    if (suffix === "AM" && hour === 12) hour = 0;
    time = String(hour).padStart(2, "0") + ":" + timeMatch[2] + (timeMatch[3] ? ":" + timeMatch[3] : "");
  }
  const iso = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (iso) return { date: validDate(Number(iso[1]), Number(iso[2]), Number(iso[3])), time, ambiguous: false };
  const numeric = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  if (numeric) {
    const first = Number(numeric[1]);
    const second = Number(numeric[2]);
    const year = Number(numeric[3]);
    if (first > 12) return { date: validDate(year, second, first), time, ambiguous: false };
    if (second > 12) return { date: validDate(year, first, second), time, ambiguous: false };
    const month = locale === "US" ? first : second;
    const day = locale === "US" ? second : first;
    return { date: validDate(year, month, day), time, ambiguous: true };
  }
  const months = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
  const named = text.match(/\b(?:(\d{1,2})\s+([A-Za-z]{3,9})|([A-Za-z]{3,9})\s+(\d{1,2})),?\s+(20\d{2})\b/);
  if (named) {
    const day = Number(named[1] ?? named[4]);
    const month = months.indexOf((named[2] ?? named[3]).slice(0, 3).toLowerCase()) + 1;
    return { date: validDate(Number(named[5]), month, day), time, ambiguous: false };
  }
  return { date: null, time, ambiguous: false };
}

function validDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return month >= 1 && month <= 12 && day >= 1 && date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0")
    : null;
}

function currencyOf(text: string): string | null {
  if (/₱|\bPHP\b|(?<![A-Za-z])P\s*[0-9OQIl|S]/i.test(text)) return "PHP";
  if (/US\$|\bUSD\b/.test(text)) return "USD";
  if (/€|\bEUR\b/.test(text)) return "EUR";
  if (/£|\bGBP\b/.test(text)) return "GBP";
  return null;
}

function scoreItem(line: string, amount: string | null, hasQuantity: boolean, itemName: string): number {
  const name = itemName || line.replace(MONEY_RE, " ").trim();
  let score = 0;
  if (amount) score += 3;
  if (/[A-Za-z]{2,}/.test(name) && name.length >= 3) score += 2;
  if (hasQuantity) score += 2;
  score += 2;
  if (isMetadata(line)) score -= 8;
  if (isSummary(line) || labelType(line)) score -= 9;
  if (/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\b\d{1,2}:\d{2}\b/.test(line)) score -= 7;
  if (/\b\d{7,}\b/.test(line)) score -= 7;
  return score;
}

function parseItemLine(line: string, lineIndex: number, pendingName: string, pendingLines: number[], locale: NonNullable<GeneralReceiptOptions["locale"]>, threshold: number): ItemCandidate | null {
  if (isMetadata(line) || isSummary(line)) return null;
  const tokens = moneyTokens(line, locale);
  if (!tokens.length) return null;
  const finalToken = tokens[tokens.length - 1];
  const amount = finalToken.amount;
  const beforeFinal = line.slice(0, finalToken.start).trim();
  const prefixAmountTokens = tokens.slice(0, -1);
  let quantity = 1;
  let name = beforeFinal;
  let explicitQuantity = false;
  let unitPrice: string | null = null;
  let unitMismatch = false;

  const quantityUnitPattern = beforeFinal.match(/(?:^|\s)(\d{1,3})\s*[x×@]\s*([0-9OQIl|S][0-9OQIl|S,]*(?:[.,][0-9OQIl|S]{1,2})?)\s*$/i);
  const trailingQuantityPattern = beforeFinal.match(/(?:^|\s)(?:x|×|@)\s*(\d{1,3})\s*$/i);
  const trailingQtyLabelPattern = beforeFinal.match(/(?:^|\s)(?:qty|quantity)\s*[:=]?\s*(\d{1,3})\s*$/i);
  const leadingQuantityPattern = beforeFinal.match(/^\s*(\d{1,3})\s*(?:x|×|@)\s*(.+)$/i);
  const leadingCountPattern = beforeFinal.match(/^\s*(\d{1,2})\s+([A-Za-z].+)$/);

  if (quantityUnitPattern) {
    quantity = Number(quantityUnitPattern[1]);
    explicitQuantity = true;
    unitPrice = normalizeNumeric(quantityUnitPattern[2], locale);
    name = beforeFinal.slice(0, quantityUnitPattern.index ?? 0).trim();
  } else if (prefixAmountTokens.length >= 1) {
    const possibleUnit = prefixAmountTokens[prefixAmountTokens.length - 1];
    const beforeUnit = line.slice(0, possibleUnit.start).trimEnd();
    const marker = beforeUnit.match(/(?:^|\s)(?:x|×|@)\s*(\d{1,3})\s*$/i);
    if (marker) {
      quantity = Number(marker[1]);
      explicitQuantity = true;
      unitPrice = possibleUnit.amount;
      name = beforeUnit.slice(0, marker.index ?? beforeUnit.length).trim();
    }
  }
  if (unitPrice === null && trailingQuantityPattern) {
    quantity = Number(trailingQuantityPattern[1]);
    explicitQuantity = true;
    name = beforeFinal.slice(0, trailingQuantityPattern.index ?? 0).trim();
  } else if (unitPrice === null && trailingQtyLabelPattern) {
    quantity = Number(trailingQtyLabelPattern[1]);
    explicitQuantity = true;
    name = beforeFinal.slice(0, trailingQtyLabelPattern.index ?? 0).trim();
  } else if (unitPrice === null && leadingQuantityPattern) {
    quantity = Number(leadingQuantityPattern[1]);
    explicitQuantity = true;
    name = leadingQuantityPattern[2].trim();
  } else if (unitPrice === null && leadingCountPattern && !isAddressLine(line)) {
    quantity = Number(leadingCountPattern[1]);
    explicitQuantity = true;
    name = leadingCountPattern[2].trim();
  }

  if (!unitPrice && prefixAmountTokens.length >= 2) {
    const possibleUnit = prefixAmountTokens[prefixAmountTokens.length - 1];
    const units = Math.round(Number(possibleUnit.amount) * 100);
    const extended = Math.round(Number(amount) * 100);
    if (quantity > 1 && Math.abs(units * quantity - extended) <= 2) {
      unitPrice = possibleUnit.amount;
      name = line.slice(0, possibleUnit.start).trim();
    } else if (quantity === 1 && /\b\d{1,3}\s*[x×@]\s*$/.test(beforeFinal.slice(0, possibleUnit.start))) {
      unitPrice = possibleUnit.amount;
      const marker = beforeFinal.slice(0, possibleUnit.start).match(/\b\d{1,3}\s*[x×@]\s*$/);
      if (marker) {
        const start = beforeFinal.lastIndexOf(marker[0]);
        quantity = Number(marker[0].match(/\d+/)?.[0] ?? 1);
        explicitQuantity = true;
        name = beforeFinal.slice(0, start).trim();
      }
    }
  }

  if (!name && pendingName) name = pendingName;
  else if (pendingName) name = pendingName + " " + name;
  name = name.replace(/\s+(?:₱|PHP|USD|US\$|P|\$|€|£)$/i, "").replace(/\s+/g, " ").replace(/[\s:*-]+$/g, "").trim();
  if (name.length < 2 || !/[A-Za-z]{2}/.test(name) || quantity < 1 || quantity > 999) return null;

  if (prefixAmountTokens.length >= 1 && !unitPrice && quantity > 1) {
    const possibleUnit = prefixAmountTokens[prefixAmountTokens.length - 1];
    const value = Math.round(Number(possibleUnit.amount) * 100);
    if (Math.abs(value * quantity - Math.round(Number(amount) * 100)) <= 2) {
      unitPrice = possibleUnit.amount;
      name = line.slice(0, possibleUnit.start).replace(/(?:x|×|@)\s*\d+\s*$/i, "").trim();
      if (pendingName) name = pendingName + " " + name;
    }
  }

  if (unitPrice && Math.abs(Math.round(Number(unitPrice) * quantity * 100) - Math.round(Number(amount) * 100)) > 2) unitMismatch = true;
  if (!unitPrice) unitPrice = (Number(amount) / quantity).toFixed(2);
  const hasQuantity = explicitQuantity || quantity > 1;
  const score = scoreItem(line, amount, hasQuantity, name);
  if (score < threshold) return null;
  return {
    amount,
    name: name.trim(),
    quantity,
    unitPrice,
    score,
    sourceLines: [...pendingLines, lineIndex],
    unitMismatch,
  };
}

export function parseGeneralReceipt(rawText: string, options: GeneralReceiptOptions = {}): GeneralReceiptResult {
  const locale = options.locale ?? "PH";
  const threshold = options.itemScoreThreshold ?? 6;
  const tolerance = options.reconciliationTolerance ?? 0.02;
  const lines = rawText.split(/\r?\n/).map(normalizeReceiptLine);
  const dateTime = parseDateAndTime(rawText, locale);
  const summaryIndex = lines.findIndex((line) => isSummary(line) && !isMetadata(line));
  const itemEnd = summaryIndex < 0 ? lines.length : summaryIndex;
  const firstPricedIndex = lines.findIndex((line, index) =>
    index < itemEnd && line.length > 0 && !isMetadata(line) && !isSummary(line) &&
    !isMerchantHeaderLine(line, lines.slice(index + 1, itemEnd)) && moneyFromLine(line, locale) !== null);
  let firstItemIndex = firstPricedIndex;
  if (firstPricedIndex >= 0) {
    let cursor = firstPricedIndex - 1;
    let prefixCount = 0;
    while (cursor >= 0 && prefixCount < 3) {
      const candidate = lines[cursor];
      const followingLines = lines.slice(cursor + 1, firstPricedIndex);
      if (!candidate || isMetadata(candidate) || isSummary(candidate) || moneyFromLine(candidate, locale) !== null ||
        isMerchantHeaderLine(candidate, followingLines) ||
        /^\s*(?:(?:qty|quantity)\s*[:=]?\s*)?\d{1,3}\s*(?:x|×|@)\b/i.test(candidate) ||
        /^\s*(?:qty|quantity)\s*[:=]?\s*\d+\s*$/i.test(candidate) ||
        !/[A-Za-z]{3,}/.test(candidate)) break;
      prefixCount += 1;
      cursor -= 1;
    }
    if (prefixCount > 0) firstItemIndex = cursor + 1;
  }
  const merchantCandidates = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line, index }) => index < (firstItemIndex >= 0 ? firstItemIndex : itemEnd) &&
      line.length >= 2 && line.length <= 64 && /[A-Za-z]{2,}/.test(line) &&
      isMerchantHeaderLine(line, lines.slice(index + 1, firstItemIndex >= 0 ? firstItemIndex : itemEnd)));
  const merchantCandidate = merchantCandidates[0]?.line ?? null;
  const merchantCandidateIndex = merchantCandidates[0]?.index ?? -1;
  const merchant = merchantCandidate ?? "Unknown merchant";
  const headerEnd = merchantCandidateIndex >= 0
    ? merchantCandidateIndex + 1
    : Math.min(itemEnd, Math.max(firstItemIndex, 0));
  const items: GeneralReceiptItem[] = [];
  const suspiciousRows: string[] = [];
  let pendingName = "";
  let pendingLines: number[] = [];
  let pendingQuantityDetail: { quantity: number; unitPrice: string; sourceLine: number } | null = null;

  for (let i = headerEnd; i < itemEnd; i++) {
    const line = lines[i];
    if (!line) {
      pendingName = "";
      pendingLines = [];
      pendingQuantityDetail = null;
      continue;
    }
    if (isMetadata(line) || isSummary(line)) {
      pendingName = "";
      pendingLines = [];
      pendingQuantityDetail = null;
      continue;
    }
    if (pendingQuantityDetail) {
      const amountTokens = moneyTokens(line, locale);
      const remainder = line.replace(MONEY_RE, "").trim();
      if (pendingName && amountTokens.length === 1 && !remainder) {
        const extendedAmount = amountTokens[0].amount;
        const mismatch = Math.abs(
          Math.round(Number(pendingQuantityDetail.unitPrice) * pendingQuantityDetail.quantity * 100) -
          Math.round(Number(extendedAmount) * 100),
        ) > 2;
        items.push({
          id: "item-" + i,
          name: pendingName,
          quantity: pendingQuantityDetail.quantity,
          unitPrice: pendingQuantityDetail.unitPrice,
          amount: extendedAmount,
          confidence: mismatch ? 0.45 : 0.95,
          sourceLines: [...pendingLines, i],
        });
        if (mismatch) [...pendingLines, i].forEach((index) => suspiciousRows.push("line-" + index));
        pendingName = "";
        pendingLines = [];
        pendingQuantityDetail = null;
        continue;
      }
      suspiciousRows.push("line-" + pendingQuantityDetail.sourceLine);
      pendingName = "";
      pendingLines = [];
      pendingQuantityDetail = null;
    }
    const quantityUnitOnly = line.match(/^\s*(\d{1,3})\s*[x×@]\s*(?:₱|PHP|P|\$)?\s*([0-9OQIl|S]+(?:[.,][0-9OQIl|S]{1,2})?)\s*$/i);
    if (pendingName && quantityUnitOnly) {
      pendingQuantityDetail = {
        quantity: Number(quantityUnitOnly[1]),
        unitPrice: normalizeNumeric(quantityUnitOnly[2], locale),
        sourceLine: i,
      };
      pendingLines.push(i);
      continue;
    }
    const parsed = parseItemLine(line, i, pendingName, pendingLines, locale, threshold);
    if (parsed) {
      items.push({
        id: "item-" + i,
        name: parsed.name,
        quantity: parsed.quantity,
        unitPrice: parsed.unitPrice,
        amount: parsed.amount ?? "0.00",
        confidence: parsed.unitMismatch ? 0.45 : Math.min(0.99, 0.55 + parsed.score * 0.05),
        sourceLines: parsed.sourceLines,
      });
      if (parsed.unitMismatch) {
        suspiciousRows.push("line-" + i);
      }
      pendingName = "";
      pendingLines = [];
    } else if (moneyFromLine(line, locale) === null && /[A-Za-z]{3,}/.test(line) &&
      !isMetadata(line) && !isSummary(line) && !isAddressLine(line) &&
      !/^\s*(?:qty|quantity)\s*[:=]?\s*\d+\s*$/i.test(line)) {
      if (pendingName) pendingName += " " + line;
      else pendingName = line;
      pendingLines.push(i);
    } else if (moneyFromLine(line, locale) !== null) {
      suspiciousRows.push("line-" + i);
    }
  }
  if (pendingLines.length) pendingLines.forEach((index) => suspiciousRows.push("line-" + index));

  const adjustments: GeneralReceiptAdjustment[] = [];
  let subtotal: string | null = null;
  let tax: string | null = null;
  const totalCandidates: GeneralReceiptResult["totalCandidates"] = [];
  for (let i = summaryIndex < 0 ? lines.length : summaryIndex; i < lines.length; i++) {
    const line = lines[i];
    const type = labelType(line);
    const amount = moneyFromLine(line, locale);
    if (!type || !amount) continue;
    if (type === "subtotal") {
      subtotal = amount;
      continue;
    }
    if (type === "total") {
      const priority = /grand\s*total|invoice\s*total|net\s*amount|amount\s*due|amount\s*to\s*pay|total\s*due|total\s*payable|balance\s*due|balance\s*to\s*pay|kabuuan/i.test(normalizeLabel(line)) ? 4 : 3;
      totalCandidates.push({ label: line, amount, priority });
      continue;
    }
    const adjustmentType: ReceiptAdjustmentType = type === "tax" && /vat/i.test(line) ? "vat" : type;
    adjustments.push({
      id: "adjustment-" + i,
      type: adjustmentType,
      label: line.replace(MONEY_RE, "").trim(),
      amount,
      confidence: 0.88,
      sourceLines: [i],
    });
    if (type === "tax") tax = amount;
  }

  const totalCandidatesSorted = [...totalCandidates].sort((a, b) => b.priority - a.priority);
  const total = totalCandidatesSorted[0]?.amount ?? null;
  const itemCents = items.reduce((sum, item) => sum + Math.round(Number(item.amount) * 100), 0);
  const subtotalCents = subtotal === null ? null : Math.round(Number(subtotal) * 100);
  const totalCents = total === null ? null : Math.round(Number(total) * 100);
  const warnings: string[] = [];

  if (!merchantCandidate) warnings.push("Merchant name could not be identified from the receipt header.");
  if (!items.length) warnings.push("No confidently identified purchased items were found.");
  if (!totalCandidates.length) warnings.push("No reliable final total was identified.");
  if (dateTime.ambiguous) warnings.push("Ambiguous date format detected; confirm the interpreted date.");
  if (new Set(totalCandidatesSorted.map((candidate) => candidate.amount)).size > 1) {
    warnings.push("Conflicting final-total candidates require manual review.");
  }
  if (items.some((item) => item.confidence < 0.6)) warnings.push("A quantity and unit price do not match the extended item amount.");
  if (subtotalCents !== null && Math.abs(itemCents - subtotalCents) > Math.round(tolerance * 100)) {
    warnings.push("The sum of purchased item amounts does not match the printed subtotal.");
    items.forEach((item) => item.sourceLines.forEach((index) => suspiciousRows.push("line-" + index)));
  }
  const arithmeticBase = subtotalCents ?? (items.length ? itemCents : null);
  if (totalCents !== null && arithmeticBase !== null) {
    const signedAdjustment = (row: GeneralReceiptAdjustment) => {
      const cents = Math.round(Number(row.amount) * 100);
      return row.type === "discount" ? -Math.abs(cents) : row.type === "other" ? 0 : cents;
    };
    const expectedExclusive = arithmeticBase + adjustments.reduce((sum, row) => sum + signedAdjustment(row), 0);
    const expectedInclusive = arithmeticBase + adjustments.filter((row) => row.type !== "tax" && row.type !== "vat")
      .reduce((sum, row) => sum + signedAdjustment(row), 0);
    if (Math.abs(totalCents - expectedExclusive) > 2 && Math.abs(totalCents - expectedInclusive) > 2) {
      warnings.push("Item amounts, adjustments, and total do not reconcile.");
      items.forEach((item) => item.sourceLines.forEach((index) => suspiciousRows.push("line-" + index)));
    }
  }

  const warningCount = warnings.length;
  const confidence = !total ? 0.35 : Math.max(0.05, Math.min(0.99, 0.95 - warningCount * 0.12 + (items.length ? 0.02 : -0.2)));
  return {
    merchant,
    date: dateTime.date,
    time: dateTime.time,
    currency: currencyOf(rawText),
    items,
    adjustments,
    subtotal,
    tax,
    total,
    confidence,
    status: warningCount ? "needs_review" : "ok",
    warnings: [...new Set(warnings)],
    suspiciousRows: [...new Set(suspiciousRows)],
    ambiguousDate: dateTime.ambiguous,
    totalCandidates: totalCandidatesSorted,
  };
}
