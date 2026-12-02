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

type Line = { raw: string; text: string; index: number; amount: string | null; label: string | null; score: number; reasons: string[] };

const SUMMARY = /\b(sub\s*total|sub-total|grand\s*total|total\s*(?:due|payable|amount|sales)?|amount\s*(?:due|paid|payable)|amt\s*due|balance\s*(?:due|to pay)|vat|vatable\s*sales|vat\s*exempt|zero\s*rated|sales\s*tax|tax|gst|service\s*charge|service\s*fee|gratuity|tip|discount|senior\s*(?:citizen)?|pwd|sc\s*discount|promo|cash|tender|change|rounding|sukli|kabuuan|halaga\s*ng\s*babayaran|buwis|diskwento|serbisyo)\b/i;
const META = /\b(store|branch|register|terminal|cashier|order|table|tel|telephone|address|tin|invoice|\bsi\b|\bor\b|card|approval|reference|ref|date|time|phone|customer|receipt|official|transaction|batch|auth|member|loyalty|vat reg|serial)\b/i;
const DATE_RE = /\b(?:20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]20\d{2}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+20\d{2}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+20\d{2})\b/i;
const MONEY_RE = /(?:\(\s*)?(?:₱|PHP\b|USD\b|US\$|P(?=\s*\d)|\$|€|£)?\s*-?\s*\d[\d., ]*(?:\s*\))?\s*-?(?![A-Za-z])/gi;

function normalizeReceiptLine(value: string): string {
  return value.normalize("NFKC").replace(/[‐‑‒–—]/g, "-").replace(/[，]/g, ",").replace(/\s+/g, " ").trim();
}

function normalizeNumeric(value: string): string {
  let token = value.replace(/[₱$€£]|PHP|USD|US\$|(?<![A-Za-z])P(?=\s*\d)/gi, "").replace(/[()]/g, "").replace(/\s/g, "").trim();
  token = token.replace(/[OQ]/g, "0").replace(/[Il|]/g, "1").replace(/S/g, "5");
  const negative = /^-/.test(token) || /-$/.test(token) || /^\(.*\)$/.test(value.trim());
  token = token.replace(/-/g, "");
  if (token.includes(",") && token.includes(".")) {
    token = token.lastIndexOf(",") > token.lastIndexOf(".") ? token.replace(/\./g, "").replace(",", ".") : token.replace(/,/g, "");
  } else if (/^\d{1,3}(?:,\d{3})+$/.test(token)) token = token.replace(/,/g, "");
  else if (/^\d+,\d{1,2}$/.test(token)) token = token.replace(",", ".");
  else if (/^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(token)) token = token.replace(/\./g, "").replace(",", ".");
  const number = Number(token);
  if (!Number.isFinite(number)) return "";
  return (negative ? -Math.abs(number) : number).toFixed(2);
}

function moneyFromLine(line: string): string | null {
  const matches = [...line.matchAll(MONEY_RE)];
  for (const match of matches.reverse()) {
    const raw = match[0].trim();
    const normalized = normalizeNumeric(raw);
    if (normalized && Math.abs(Number(normalized)) < 100000000) return normalized;
  }
  return null;
}

function labelType(line: string): ReceiptAdjustmentType | "subtotal" | "total" | null {
  const value = line.toLowerCase();
  if (/\\b(vatable\\s*sales|vat\\s*exempt(?:\\s*sales)?|zero\\s*rated(?:\\s*sales)?)\\b/.test(value)) return null;
  if (/grand\s*total|total\s*(due|payable|amount)|amount\s*(due|payable)|amt\s*due|balance\s*(due|to pay)|kabuuan|halaga\s*ng\s*babayaran/.test(value)) return "total";
  if (/\bsub\s*total\b/.test(value)) return "other";
  if (/\b(vat|vatable|sales tax|\btax\b|gst|buwis)\b/.test(value)) return "tax";
  if (/\b(service\s*charge|service\s*fee)\b/.test(value)) return "service_charge";
  if (/\b(tip|gratuity)\b/.test(value)) return "tip";
  if (/\b(senior|pwd|discount|promo|diskwento)\b/.test(value)) return "discount";
  if (/\b(rounding|round\s*off)\b/.test(value)) return "rounding";
  if (/\b(total)\b/.test(value)) return "total";
  if (/\b(cash|tender|change|sukli)\b/.test(value)) return "other";
  return null;
}

function isMetadata(line: string): boolean {
  return META.test(line) || DATE_RE.test(line) || /\b\d{1,2}:\d{2}(?::\d{2})?\b/.test(line) ||
    /\b(?:\+?\d[\d ()-]{7,}\d)\b/.test(line) || /\b\d{7,}\b/.test(line) ||
    /\b(?:TIN|OR|SI)\s*(?:NO\.?|#|:)?\s*[A-Z0-9-]{4,}/i.test(line);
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
  const source = text;
  const iso = source.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (iso) return { date: validDate(Number(iso[1]), Number(iso[2]), Number(iso[3])), time, ambiguous: false };
  const numeric = source.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  if (numeric) {
    const a = Number(numeric[1]), b = Number(numeric[2]), year = Number(numeric[3]);
    if (a > 12) return { date: validDate(year, b, a), time, ambiguous: false };
    if (b > 12) return { date: validDate(year, a, b), time, ambiguous: false };
    const month = locale === "US" ? a : b;
    const day = locale === "US" ? b : a;
    return { date: validDate(year, month, day), time, ambiguous: true };
  }
  const months = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
  const named = source.match(/\b(?:(\d{1,2})\s+([A-Za-z]{3,9})|([A-Za-z]{3,9})\s+(\d{1,2})),?\s+(20\d{2})\b/);
  if (named) {
    const day = Number(named[1] ?? named[4]), month = months.indexOf((named[2] ?? named[3]).slice(0,3).toLowerCase()) + 1;
    return { date: validDate(Number(named[5]), month, day), time, ambiguous: false };
  }
  return { date: null, time, ambiguous: false };
}

function validDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return month >= 1 && month <= 12 && day >= 1 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0") : null;
}

function currencyOf(text: string): string | null {
  if (/₱|\bPHP\b|(?<![A-Za-z])P\s*\d/i.test(text)) return "PHP";
  if (/US\$|\bUSD\b/.test(text)) return "USD";
  if (/€|\bEUR\b/.test(text)) return "EUR";
  if (/£|\bGBP\b/.test(text)) return "GBP";
  if (/\$/.test(text)) return null;
  return null;
}

function scoreItem(line: string, amount: string | null, inZone: boolean, threshold: number): Line {
  const reasons: string[] = [];
  let score = 0;
  if (amount) { score += 3; reasons.push("trailing amount"); }
  const name = amount ? line.replace(MONEY_RE, " ").trim() : line.trim();
  if (/[A-Za-z]{2,}/.test(name) && name.length >= 3) { score += 2; reasons.push("text item name"); }
  if (/\b\d+\s*(?:x|×|@)\s*\d/.test(line) || /\b(?:qty|quantity)\s*[:=]?\s*\d+/i.test(line)) { score += 2; reasons.push("quantity pattern"); }
  if (inZone) { score += 2; reasons.push("items-zone position"); }
  if (isMetadata(line)) { score -= 7; reasons.push("metadata penalty"); }
  if (SUMMARY.test(line)) { score -= 8; reasons.push("summary or adjustment label"); }
  if (/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\b\d{1,2}:\d{2}\b/.test(line)) { score -= 6; reasons.push("date or time penalty"); }
  if (/\b\d{7,}\b/.test(line)) { score -= 5; reasons.push("long identifier penalty"); }
  return { raw: line, text: name, index: 0, amount, label: null, score, reasons };
}

export function parseGeneralReceipt(rawText: string, options: GeneralReceiptOptions = {}): GeneralReceiptResult {
  const locale = options.locale ?? "PH";
  const threshold = options.itemScoreThreshold ?? 6;
  const tolerance = options.reconciliationTolerance ?? 0.02;
  const lines = rawText.split(/\r?\n/).map(normalizeReceiptLine).filter(Boolean);
  const dateTime = parseDateAndTime(rawText, locale);
  const summaryIndex = lines.findIndex((line) => SUMMARY.test(line));
  const itemEnd = summaryIndex < 0 ? lines.length : summaryIndex;
  const headerEnd = Math.min(itemEnd, Math.max(1, lines.findIndex((line, index) => index > 0 && moneyFromLine(line) && !isMetadata(line)) < 0 ? 3 : lines.findIndex((line, index) => index > 0 && moneyFromLine(line) && !isMetadata(line))));
  const header = lines.slice(0, headerEnd);
  const merchantCandidate = header.find((line) => line.length >= 2 && line.length <= 64 && /[A-Za-z]{2,}/.test(line) && !/\d/.test(line) && !isMetadata(line) && !/\b(receipt|invoice|official|tax|date|time)\b/i.test(line));
  const merchant = merchantCandidate ?? "Unknown merchant";
  const itemLines = lines.slice(headerEnd, itemEnd);
  const items: GeneralReceiptItem[] = [];
  const suspiciousRows: string[] = [];
  let pendingName = "";
  let pendingLine = -1;
  for (let i = 0; i < itemLines.length; i++) {
    const line = itemLines[i];
    const absoluteIndex = headerEnd + i;
    if (isMetadata(line) || SUMMARY.test(line)) continue;
    const amount = moneyFromLine(line);
    const candidate = scoreItem(line, amount, true, threshold);
    candidate.index = absoluteIndex;
    if (amount && candidate.score >= threshold) {
      let name = candidate.text.replace(/^\s*\d{1,3}\s*(?:x|×)?\s*/i, "").replace(/\s+(?:qty|quantity)\s*[:=]?\s*\d+$/i, "").trim();
      let quantity = 1;
      const quantityMatch = line.match(/^\s*(\d{1,3})\s*(?:x|×|@)\s*(?:[₱$]?\s*[\d.,]+\s+)?(.+?)\s*$/i) ??
        line.match(/^\s*(\d{1,3})\s+(.+?)\s*$/);
      if (quantityMatch && !/^\d{4,}/.test(line)) { quantity = Math.max(1, Number(quantityMatch[1])); name = quantityMatch[2].replace(MONEY_RE, "").trim(); }
      const pricePair = line.match(/\b(\d{1,3})\s*[x×@]\s*([\d.,]+)\s+([\d.,]+)\s*$/i);
      let unitPrice: string | null = null;
      if (pricePair) { quantity = Number(pricePair[1]); unitPrice = normalizeNumeric(pricePair[2]); }
      if (!name && pendingName) name = pendingName;
      if (name.length >= 2 && /[A-Za-z]/.test(name)) {
        if (pendingName && pendingLine >= 0) name = pendingName + " " + name;
        const id = "item-" + absoluteIndex;
        items.push({ id, name: name.replace(/\s+/g, " ").trim(), quantity, unitPrice, amount, confidence: Math.min(0.99, 0.55 + candidate.score * 0.05), sourceLines: pendingLine >= 0 ? [pendingLine, absoluteIndex] : [absoluteIndex] });
        pendingName = "";
        pendingLine = -1;
      } else suspiciousRows.push("line-" + absoluteIndex);
    } else if (/[A-Za-z]{3,}/.test(line) && !isMetadata(line) && !SUMMARY.test(line) && !moneyFromLine(line)) {
      if (pendingName) pendingName += " " + line;
      else { pendingName = line; pendingLine = absoluteIndex; }
    } else if (amount && candidate.score < threshold) suspiciousRows.push("line-" + absoluteIndex);
  }
  if (pendingName) suspiciousRows.push("line-" + pendingLine);
  const adjustments: GeneralReceiptAdjustment[] = [];
  let subtotal: string | null = null;
  let tax: string | null = null;
  const totalCandidates: GeneralReceiptResult["totalCandidates"] = [];
  for (let i = summaryIndex < 0 ? lines.length : summaryIndex; i < lines.length; i++) {
    const line = lines[i];
    const type = labelType(line);
    const amount = moneyFromLine(line);
    if (!type || !amount) continue;
    if (type === "other" && /sub\s*total/i.test(line)) { subtotal = amount; continue; }
    if (type === "total") {
      const priority = /grand\s*total|amount\s*due|total\s*due|total\s*payable|balance\s*due|kabuuan/i.test(line) ? 4 : 3;
      totalCandidates.push({ label: line, amount, priority });
      continue;
    }
    const adjustmentType: ReceiptAdjustmentType = type === "tax" && /vat/i.test(line) ? "vat" : type as ReceiptAdjustmentType;
    adjustments.push({ id: "adjustment-" + i, type: adjustmentType, label: line.replace(MONEY_RE, "").trim(), amount, confidence: 0.88, sourceLines: [i] });
    if (type === "tax") tax = amount;
  }
  const allTotals = [...totalCandidates].sort((a,b) => b.priority-a.priority);
  const total = allTotals[0]?.amount ?? null;
  const itemCents = items.reduce((sum, item) => sum + Math.round(Number(item.amount) * 100), 0);
  const subtotalCents = subtotal === null ? null : Math.round(Number(subtotal) * 100);
  const totalCents = total === null ? null : Math.round(Number(total) * 100);
  const warnings: string[] = [];
  if (!merchantCandidate) warnings.push("Merchant name could not be identified from the receipt header.");
  if (!items.length) warnings.push("No confidently identified purchased items were found.");
  if (dateTime.ambiguous) warnings.push("The numeric date is ambiguous; the configured locale was used.");
  if (allTotals.length > 1 && allTotals[0].priority === allTotals[1].priority && allTotals[0].amount !== allTotals[1].amount) warnings.push("Conflicting final-total candidates require manual review.");
  if (subtotalCents !== null && Math.abs(itemCents - subtotalCents) > Math.round(tolerance * 100)) {
    warnings.push("Purchased item amounts do not reconcile with the printed subtotal.");
    items.forEach((item) => { if (item.sourceLines.length) suspiciousRows.push("line-" + item.sourceLines[item.sourceLines.length - 1]); });
  }
  if (totalCents !== null && subtotalCents !== null) {
    const adjustmentCents = adjustments.reduce((sum, row) => sum + Math.round(Number(row.amount) * 100) * (row.type === "discount" ? -1 : 1), 0);
    const taxAlreadySeparate = adjustments.some((row) => row.type === "tax" || row.type === "vat");
    const expected = subtotalCents + adjustmentCents - (taxAlreadySeparate ? Math.round(Number(tax ?? "0") * 100) : 0);
    const inclusive = subtotalCents + adjustments.filter((row) => row.type !== "tax" && row.type !== "vat").reduce((sum,row) => sum + Math.round(Number(row.amount)*100)*(row.type === "discount" ? -1 : 1),0);
    if (Math.abs(totalCents - expected) > 2 && Math.abs(totalCents - inclusive) > 2) warnings.push("Subtotal, adjustments, and total do not reconcile.");
  }
  const confidence = Math.max(0.05, Math.min(0.99, 0.92 - warnings.length * 0.12 + (items.length ? 0.03 : -0.2)));
  return { merchant, date: dateTime.date, time: dateTime.time, currency: currencyOf(rawText), items, adjustments, subtotal, tax, total, confidence, status: warnings.length ? "needs_review" : "ok", warnings: [...new Set(warnings)], suspiciousRows: [...new Set(suspiciousRows)], ambiguousDate: dateTime.ambiguous, totalCandidates: allTotals };
}
