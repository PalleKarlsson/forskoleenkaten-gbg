/** Five bands from lowest to highest, relative to the selected year's schools. */
export const BAND_COLORS = ["var(--danger)", "#e0823a", "#d4a52a", "#8fbf4a", "var(--good)"];
export const NO_DATA_COLOR = "var(--faint)";

/** Share of the year's schools scoring strictly lower (0..1), or null without data. */
export function percentileRank(value: number | null, sorted: number[]): number | null {
  if (value === null || sorted.length === 0) return null;
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo / sorted.length;
}

/**
 * Most schools score high in absolute terms (median ~83/100), so a fixed
 * threshold paints nearly everything green. Colour by percentile instead.
 */
export function percentileColor(value: number | null, sorted: number[]): string {
  const pct = percentileRank(value, sorted);
  if (pct === null) return NO_DATA_COLOR;
  return BAND_COLORS[Math.min(BAND_COLORS.length - 1, Math.floor(pct * BAND_COLORS.length))];
}
