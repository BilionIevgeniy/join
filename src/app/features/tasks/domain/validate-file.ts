/**
 * Image MIME types accepted for task file uploads, per the Figma design
 * ("Allowed file types are JPEG and PNG"). SVG is deliberately excluded even
 * though it's an image format — it's XML and can embed scripts/event
 * handlers, a known stored-XSS vector for file uploads.
 */
export const ALLOWED_FILE_TYPES = ['image/jpeg', 'image/png'] as const;

/** Max size, in bytes, of a single uploaded task file (1 MB, per the checklist). */
export const MAX_FILE_SIZE_BYTES = 1024 * 1024;

/** Max files on one task; the database refuses more (`tasks_files_valid`, feature 3). */
export const MAX_FILES_PER_TASK = 10;

/**
 * Max size of all files of one task together, as the database measures the `files` column
 * (`tasks_files_valid`: 3 MB). Base64 grows each image by a third, so ten files of 1 MB do
 * not fit, and the save was refused with a general error.
 */
export const MAX_FILES_TOTAL_BYTES = 3 * 1024 * 1024;

/** The limit as the user reads it, for the messages. */
export const MAX_FILES_TOTAL_LABEL = `${MAX_FILES_TOTAL_BYTES / 1024 / 1024} MB`;

/**
 * Room for what the estimate cannot see: the database stores jsonb with a few bytes per value
 * for its own bookkeeping, and a name with umlauts takes more bytes than characters.
 */
const SIZE_MARGIN_BYTES = 16 * 1024;

/**
 * Whether one more file still fits into the task. Measured as the JSON the app sends, a close
 * estimate of what the database stores (Base64 hardly compresses), with a margin for the rest.
 */
export function fitsTotalSize(files: readonly object[], next: object): boolean {
  const size = new TextEncoder().encode(JSON.stringify([...files, next])).length;
  return size <= MAX_FILES_TOTAL_BYTES - SIZE_MARGIN_BYTES;
}

/** Result of validating one file selected for upload. */
export interface FileValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * True when the file's MIME type is in the {@link ALLOWED_FILE_TYPES} whitelist.
 * @param file - The file selected for upload.
 * @returns Whether `file.type` is an allowed image MIME type.
 */
export function isAllowedFileType(file: File): boolean {
  return (ALLOWED_FILE_TYPES as readonly string[]).includes(file.type);
}

/**
 * True when the file's (uncompressed) size does not exceed `maxBytes`.
 * @param file - The file selected for upload.
 * @param maxBytes - Size ceiling in bytes, defaults to {@link MAX_FILE_SIZE_BYTES}.
 * @returns Whether `file.size` is within the limit.
 */
export function isFileSizeValid(file: File, maxBytes = MAX_FILE_SIZE_BYTES): boolean {
  return file.size <= maxBytes;
}

/**
 * Validates a single file selected for upload — format first, then size —
 * and returns a user-facing error message for the first check that fails.
 * @param file - The file selected for upload.
 * @returns `{ valid: true }`, or `{ valid: false, error }` with a user-facing message.
 */
export function validateFile(file: File): FileValidationResult {
  if (!isAllowedFileType(file)) {
    return { valid: false, error: `${file.name}: only JPEG or PNG images are allowed.` };
  }
  if (!isFileSizeValid(file)) {
    return { valid: false, error: `${file.name}: exceeds the 1 MB size limit.` };
  }
  return { valid: true };
}
