import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import { Injectable } from "@nestjs/common";

import { ApiException } from "../../common/errors/api-exception.js";
import { getEnv } from "../../config/env.js";

/** The largest photo accepted: 5 MB (ADR-014 §8). */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/**
 * The part of a multer upload this API uses.
 *
 * `@types/multer` is not installed, so the shape is written out here. Files
 * are kept in memory (multer's default) and are at most `MAX_PHOTO_BYTES`.
 */
export interface UploadedPhoto {
  buffer: Buffer;
  size: number;
}

/** Where a photo belongs: a member's face, or a motorcycle. */
export type PhotoKind = "riders" | "motorcycles";

/**
 * Saves the photos members upload (their own, and their motorcycle's).
 *
 * **Photos are personal data** (schema.md A-33). They are written under
 * `UPLOAD_DIR`, which is outside the web root and git-ignored, and the
 * database keeps only a storage key (`riders/<uuid>.jpg`) — never a public
 * URL. Only a guard reviewing the member is shown a photo (Day 10).
 *
 * The file type is decided by the file's first bytes, not by its name or the
 * `Content-Type` the browser sent: both are chosen by the client. Only JPEG
 * and PNG are accepted.
 */
@Injectable()
export class PhotoStorageService {
  /**
   * Check a photo and save it.
   *
   * @returns the storage key to keep in the database.
   * @throws {ApiException} `UPLOAD_INVALID_IMAGE` when the file is missing,
   *         empty, too large, or not a JPEG or PNG.
   */
  async save(kind: PhotoKind, file: UploadedPhoto | undefined): Promise<string> {
    if (!file || file.size === 0 || file.buffer.length === 0) {
      throw new ApiException("UPLOAD_INVALID_IMAGE", "Send one photo in the `photo` field.");
    }
    if (file.size > MAX_PHOTO_BYTES || file.buffer.length > MAX_PHOTO_BYTES) {
      throw new ApiException("UPLOAD_INVALID_IMAGE", "The photo must be at most 5 MB.");
    }

    const extension = imageExtension(file.buffer);
    if (!extension) {
      throw new ApiException("UPLOAD_INVALID_IMAGE");
    }

    // The key is built here from a fresh UUID — nothing the client sent is
    // part of the path.
    const key = `${kind}/${randomUUID()}.${extension}`;
    const path = this.pathOf(key);

    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await writeFile(path, file.buffer, { mode: 0o600, flag: "wx" });
    return key;
  }

  /** Delete a photo that was replaced. A missing file is not an error. */
  async remove(key: string | null): Promise<void> {
    if (!key) return;
    try {
      await rm(this.pathOf(key), { force: true });
    } catch {
      // Best effort: an orphaned file is harmless and is not worth failing
      // the member's request for.
    }
  }

  /** The absolute path of a storage key, refused if it leaves `UPLOAD_DIR`. */
  pathOf(key: string): string {
    const root = resolve(process.cwd(), getEnv().UPLOAD_DIR);
    const path = resolve(root, key);
    if (!path.startsWith(`${root}/`)) {
      throw new Error(`Refusing a storage key outside UPLOAD_DIR: ${key}`);
    }
    return path;
  }
}

/** `jpg` or `png` from the file's first bytes, or `null` for anything else. */
export function imageExtension(bytes: Uint8Array): "jpg" | "png" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpg";
  }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= png.length && png.every((byte, index) => bytes[index] === byte)) {
    return "png";
  }
  return null;
}
