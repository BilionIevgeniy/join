const EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg' };

/**
 * The name to save an attachment under. The extension comes from the data itself and never from
 * the stored name: another member chose that one, and `invoice.exe` would be saved as a program.
 * @param dataUrl - The image as a data URL; the database accepts PNG and JPEG only.
 */
export function downloadName(name: string, dataUrl: string): string {
  const type = /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? '';
  const extension = EXTENSIONS[type] ?? 'bin';
  const base = name.replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N} _()-]+/gu, '_');
  return `${base.trim().slice(0, 100) || 'image'}.${extension}`;
}
