import { parseMoney, toDecimalString } from "./money";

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

export interface ReceiptExtraction {
  amount: string | null;
  merchant: string | null;
  description: string | null;
  date: string | null;
  rawText: string;
  confidence: "high" | "medium" | "low";
  reasons: string[];
  candidates: ReceiptTotalCandidate[];
}

const LABELS = [
  { value: "GRAND TOTAL", strength: 6 },
  { value: "TOTAL AMOUNT", strength: 6 },
  { value: "AMOUNT DUE", strength: 6 },
  { value: "BALANCE DUE", strength: 6 },
  { value: "NET AMOUNT", strength: 5 },
  { value: "TOTAL SALES", strength: 5 },
  { value: "AMT DUE", strength: 5 },
  { value: "TOTAL", strength: 4 },
];
const TOTAL_EXCLUSION = /\b(change|cash|tender|tax|vat|discount|subtotal|sub\s*total)\b/i;
const DESCRIPTION_IGNORE_LINE = /\b(sub\s?total|grand\s*total|total\s*due|amount\s*due|amt\s*due|balance\s*due|net\s*amount|total\s*sales|tax|vat|change|cash|tender|discount|savings|qty|quantity|price|receipt|invoice|cashier|manager|terminal|thank you|tel\.?|phone|city index|zip|barcode|mediamodifier|modif\.ai)\b/i;
const MONEY_PATTERN = /[₱P]?\s*[0-9OIlS]{1,3}(?:[, ][0-9OIlS]{3})*(?:[., ]\s*[0-9OIlS]{2})?|[₱P]?\s*[0-9OIlS]{4,}(?:[., ]\s*[0-9OIlS]{2})?/gi;

function normalizeNumberToken(token: string): string {
  return token.replace(/[0-9OIlS]+/g, (part) => {
    if (!/\d/.test(part)) return part;
    return part.replace(/[OIlS]/g, (character) => ({ O: "0", I: "1", l: "1", S: "5" })[character] ?? character);
  });
}

function parseAmountToken(raw: string, allowDroppedDecimal = false): string | null {
  let token = normalizeNumberToken(raw).replace(/[₱P]/gi, "").trim();
  if (!token) return null;
  if (/^\d{1,3}(?:,\d{3})+ \d{2}$/.test(token)) token = token.replace(/ /g, "").replace(/(\d{2})$/, ".$1");
  else if (/^\d{1,3}(?:,\d{3})+$/.test(token)) token = token.replace(/,/g, "");
  else if (/^\d+,\d{2}$/.test(token)) token = token.replace(",", ".");
  else if (/^\d{1,3}(?:,\d{3})+\.\d{2}$/.test(token)) token = token.replace(/,/g, "");
  else if (/^\d+\.\d{2}$/.test(token)) token = token;
  else if (/^\d+ \d{2}$/.test(token)) token = token.replace(" ", ".");
  else if (/^\d{1,3}(?: \d{3})+$/.test(token)) token = token.replace(/ /g, "");
  else if (/^\d{4,}$/.test(token)) token = token;
  else if (/^\d{1,3}$/.test(token)) token = token;
  else return null;
  const cents = parseMoney(token);
  return cents !== null && cents > 0 ? toDecimalString(cents) : null;
}

function moneyTokens(line: string): string[] {
  const matches = line.match(MONEY_PATTERN) ?? [];
  return matches.map(parseAmountToken).filter((value): value is string => value !== null);
}

function normalizedLabel(value: string): string {
  return value.toUpperCase().replace(/[^A-Z]/g, "").replace(/0/g, "O").replace(/1/g, "I").replace(/5/g, "S");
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
  const normalized = normalizedLabel(line);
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

function rowsFromBlocks(blocks: ReceiptOcrBlock[]): string[] {
  const valid = blocks
    .filter((block) => block.text.trim())
    .map((block) => ({ text: block.text.trim(), y: block.boundingBox.y + block.boundingBox.height / 2, height: block.boundingBox.height }))
    .sort((a, b) => a.y - b.y);
  const rows: { y: number; height: number; parts: string[] }[] = [];
  for (const block of valid) {
    const row = rows.find((item) => Math.abs(item.y - block.y) <= Math.max(0.012, Math.min(item.height, block.height) * 0.8));
    if (row) {
      row.parts.push(block.text);
      row.y = (row.y + block.y) / 2;
      row.height = Math.max(row.height, block.height);
    } else rows.push({ y: block.y, height: block.height, parts: [block.text] });
  }
  return rows.sort((a, b) => a.y - b.y).map((row) => row.parts.join(" "));
}

function sumItemAmounts(lines: string[]): number | null {
  const values: number[] = [];
  for (const line of lines) {
    if (matchTotalLabel(line) || DESCRIPTION_IGNORE_LINE.test(line)) continue;
    const tokens = moneyTokens(line);
    if (tokens.length) values.push(parseMoney(tokens[tokens.length - 1]) ?? 0);
  }
  if (values.length < 2) return null;
  return values.reduce((sum, value) => sum + value, 0);
}

function parseAmount(lines: string[]): { amount: string | null; confidence: ReceiptExtraction["confidence"]; reasons: string[]; candidates: ReceiptTotalCandidate[] } {
  const candidates: ReceiptTotalCandidate[] = [];
  const itemSum = sumItemAmounts(lines);
  const bottomStart = Math.floor(lines.length * 2 / 3);
  for (let index = 0; index < lines.length; index += 1) {
    const match = matchTotalLabel(lines[index]);
    if (!match) continue;
    const adjacent = [lines[index], lines[index + 1] ?? "", lines[index - 1] ?? ""];
    const tokens = [...new Set(adjacent.flatMap((line) => moneyTokens(line, true)))];
    for (const amount of tokens) {
      const cents = parseMoney(amount);
      if (cents === null) continue;
      const reasons = [`Matched receipt label: ${match.label}`];
      let score = match.strength * 10;
      if (index >= bottomStart) {
        score += 12;
        reasons.push("Located in the bottom third of the receipt");
      }
      const otherNearby = tokens.map((value) => parseMoney(value) ?? 0);
      if (cents === Math.max(...otherNearby)) {
        score += 5;
        reasons.push("Largest amount near the total label");
      }
      let agrees = false;
      if (itemSum !== null) {
        const tolerance = Math.max(100, itemSum * 0.02);
        agrees = Math.abs(cents - itemSum) <= tolerance;
        if (agrees) {
          score += 18;
          reasons.push("Agrees with the estimated line-item sum");
        } else {
          score -= 8;
          reasons.push("Does not agree with the estimated line-item sum");
        }
      }
      candidates.push({ amount, score, label: match.label, reasons: [...new Set(reasons)] });
      if (agrees) candidates[candidates.length - 1].reasons.push("Line-item sum check passed");
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const selected = candidates[0];
  if (!selected) return { amount: null, confidence: "low", reasons: ["No recognizable total label and amount were found"], candidates };
  const itemSumAgrees = selected.reasons.some((reason) => reason === "Agrees with the estimated line-item sum");
  const strongLabel = (LABELS.find((label) => label.value === selected.label)?.strength ?? 0) >= 5;
  const confidence = strongLabel && itemSumAgrees ? "high" : selected.score >= 45 ? "medium" : "low";
  return { amount: selected.amount, confidence, reasons: selected.reasons, candidates };
}

function parseReceiptDate(text: string): string | null {
  const iso = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (iso) {
    const [, year, month, day] = iso;
    const value = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    return isValidIsoDate(value) ? value : null;
  }
  const numeric = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  if (numeric) {
    const [, day, month, year] = numeric;
    const value = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    return isValidIsoDate(value) ? value : null;
  }
  const named = text.match(/\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2}),?\s+(20\d{2})\b/i);
  if (named) {
    const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const month = months.indexOf(named[1].slice(0, 3).toLowerCase()) + 1;
    const value = `${named[3]}-${String(month).padStart(2, "0")}-${named[2].padStart(2, "0")}`;
    return isValidIsoDate(value) ? value : null;
  }
  return null;
}

function isValidIsoDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function parseMerchant(lines: string[]): string | null {
  const ignored = /\b(supermarket|receipt|invoice|official receipt|vat reg|tin|cashier|manager|terminal|date|time|store no|tel\.?|phone|city index|thank you|mediamodifier|modif\.ai)\b/i;
  const candidate = lines.slice(0, 8).find((line) =>
    line.length >= 3 && line.length <= 48 && !/\d/.test(line) && !ignored.test(line) && /[a-z]{3}/i.test(line),
  );
  return candidate ?? null;
}

function parseDescription(lines: string[]): string | null {
  const items = lines
    .filter((line) => !DESCRIPTION_IGNORE_LINE.test(line) && moneyTokens(line).length > 0)
    .map((line) => line.replace(MONEY_PATTERN, "").replace(/\s+/g, " ").trim())
    .filter((line) => line.length >= 3 && !/^\d+$/.test(line) && !/mediamodifier|modif\.ai/i.test(line));
  return items.length ? [...new Set(items)].slice(0, 5).join(", ") : null;
}

export function parseReceiptText(rawText: string, blocks: ReceiptOcrBlock[] = []): ReceiptExtraction {
  const textLines = rawText.split(/\r?\n/).map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
  const blockLines = blocks.length ? rowsFromBlocks(blocks) : [];
  const lines = blockLines.length ? blockLines : textLines;
  const parsed = parseAmount(lines);
  return {
    amount: parsed.amount,
    merchant: parseMerchant(textLines),
    description: parseDescription(lines),
    date: parseReceiptDate(rawText),
    rawText,
    confidence: parsed.confidence,
    reasons: parsed.reasons,
    candidates: parsed.candidates,
  };
}
