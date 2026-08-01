// Generates unit labels for the bulk-create step on "Add property" (B3):
// numeric ("101, 102, ..."), alpha ("A, B, C, ..."), or an explicit custom
// list typed by the owner.

export type NamingPattern = "numeric" | "alpha" | "custom";

export function generateLabels(
  pattern: NamingPattern,
  count: number,
  opts: { start?: number; custom?: string[] } = {}
): string[] {
  if (pattern === "custom") {
    if (!opts.custom || opts.custom.length === 0) {
      throw new Error("custom pattern requires a non-empty labels list");
    }
    return opts.custom;
  }

  if (pattern === "numeric") {
    const start = opts.start ?? 101;
    return Array.from({ length: count }, (_, i) => String(start + i));
  }

  // alpha: A, B, C, ... Z, AA, AB, ... (spreadsheet-column style, so it
  // never runs out even for a very large building)
  return Array.from({ length: count }, (_, i) => toAlpha(i));
}

function toAlpha(index: number): string {
  let n = index;
  let out = "";
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}
