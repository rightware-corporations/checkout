// Request one extra row to detect overflow. Never return a partial CSV as complete.
export const globalMovementExportLimit = 10000;
export const productMovementExportLimit = 1000;
export function completeMovementRows(rows, limit, truncated = false) {
  return truncated || rows.length > limit ? null : rows;
}
