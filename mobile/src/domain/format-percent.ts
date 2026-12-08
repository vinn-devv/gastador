export function formatPercent(part: number, total: number): string {
  if (total <= 0 || part <= 0) return "0%";
  const share = (part / total) * 100;
  if (share < 1) return "<1%";
  if (share >= 99.5 && share < 100) return ">99%";
  return `${Math.round(share)}%`;
}
