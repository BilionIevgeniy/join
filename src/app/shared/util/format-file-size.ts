/**
 * Formats a byte count as a short human-readable string, e.g. `2359296` → `"2.3 MB"`.
 * @param bytes - The byte count to format.
 * @returns A human-readable size string (e.g. `"2.3 MB"`, `"512 B"`).
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex++;
  }
  return `${value.toFixed(1)} ${units[unitIndex]}`;
}
