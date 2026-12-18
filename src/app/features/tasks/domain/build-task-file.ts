import { TaskFile } from './task.model';
import { blobToBase64 } from '@shared/util/blob-to-base64';
import { compressImage } from '@shared/util/compress-image';

/**
 * Builds a {@link TaskFile} from an already-validated file: compresses it
 * (see {@link compressImage}), Base64-encodes the result, and attaches
 * metadata. `size` is the *compressed* byte size — what actually gets stored
 * and later downloaded, not the original upload size.
 * @param file - An already-validated (type/size) file selected for upload.
 * @param now - The time the file was added.
 * @returns A promise resolving to the complete {@link TaskFile}, ready to store.
 */
export async function buildTaskFile(file: File, now: Date): Promise<TaskFile> {
  const compressed = await compressImage(file);
  const data = await blobToBase64(compressed);
  return {
    id: crypto.randomUUID(),
    name: file.name,
    type: file.type,
    size: compressed.size,
    createdAt: now.toISOString(),
    data,
  };
}
