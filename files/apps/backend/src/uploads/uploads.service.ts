import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import { createReadStream, type ReadStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { basename, join, resolve, sep } from "node:path";
import { configuration } from "../config/configuration";

/** Hard ceiling for one uploaded image. Panels downscale nothing, so keep it low. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** The sniffable image formats we accept, with the extension we store them as. */
type ImageKind = { ext: string; mime: string };

/**
 * Identify an image from its MAGIC BYTES, not from the filename or the
 * `Content-Type` header — both are attacker-controlled, so trusting them would
 * let someone store an .html (or a script) under an image name and have it
 * served back from our own origin.
 */
function sniffImage(buffer: Buffer): ImageKind | null {
  if (buffer.length < 12) return null;
  const hex = (from: number, to: number) => buffer.subarray(from, to).toString("hex");

  if (hex(0, 4) === "89504e47") return { ext: "png", mime: "image/png" };
  if (hex(0, 3) === "ffd8ff") return { ext: "jpg", mime: "image/jpeg" };
  if (hex(0, 4) === "47494638") return { ext: "gif", mime: "image/gif" };
  // RIFF....WEBP
  if (hex(0, 4) === "52494646" && hex(8, 12) === "57454250")
    return { ext: "webp", mime: "image/webp" };
  // ISO-BMFF: ....ftyp<brand> — avif/heic share the box, we only claim avif.
  if (hex(4, 8) === "66747970" && hex(8, 12) === "61766966")
    return { ext: "avif", mime: "image/avif" };

  return null;
}

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
};

/** Our stored names — `20260929-<12 hex>.jpg`. Nothing else may be requested. */
const STORED_NAME = /^\d{8}-[a-f0-9]{12}\.(png|jpe?g|gif|webp|avif)$/;

const RECEIPT_REJECTED = "تصویر رسید باید از طریق بارگذاری رسید در همین سایت ارسال شود.";

/**
 * A receipt the customer attaches must be a file THIS server stored. Any other
 * URL let a customer show staff a picture hosted elsewhere and swap it after
 * approval, leaving no trustworthy evidence. Checks the path is one of our
 * stored names, that the file exists, and that the origin is ours; returns the
 * URL to store (rebuilt on UPLOAD_PUBLIC_BASE_URL when that is configured).
 */
export async function ownUploadUrl(raw: string): Promise<string> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BadRequestException(RECEIPT_REJECTED);
  }
  const match = /^\/api\/v1\/uploads\/([^/]+)$/.exec(url.pathname);
  const name = match?.[1];
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || !name || !STORED_NAME.test(name)) {
    throw new BadRequestException(RECEIPT_REJECTED);
  }
  const root = resolve(configuration().uploadDir);
  try {
    const info = await stat(join(root, name));
    if (!info.isFile()) throw new Error("not a file");
  } catch {
    throw new BadRequestException(RECEIPT_REJECTED);
  }
  const base = configuration().uploadPublicBaseUrl;
  if (base) return `${base}/api/v1/uploads/${name}`;
  const host = url.hostname.toLowerCase();
  // Our public domains, or the internal names the API answers on when no
  // public base is configured (nobody outside can serve files from those).
  const ours = host === "onito.ir" || host.endsWith(".onito.ir") ||
    ["localhost", "127.0.0.1", "backend"].includes(host);
  if (!ours) throw new BadRequestException(RECEIPT_REJECTED);
  return `${url.origin}/api/v1/uploads/${name}`;
}

export interface StoredImage {
  /** Public, absolute URL to put straight into `coverUrl`/`galleryUrls`. */
  url: string;
  /** Path relative to the upload root — what the DB keeps when a URL is not wanted. */
  path: string;
  mime: string;
  bytes: number;
}

/**
 * Product media on the local disk.
 *
 * Images are written to `UPLOAD_DIR` (a mounted volume in production — without
 * one every redeploy would wipe the catalog's pictures) and served back from
 * `GET /api/v1/uploads/:file`. There is deliberately no cloud SDK here: the
 * store is small, the files are public, and one writable directory keeps the
 * deploy to a single bind mount.
 */
@Injectable()
export class UploadsService {
  private readonly root = resolve(configuration().uploadDir);

  /** Absolute filesystem path of the upload root (also used by the admin log line). */
  get rootDir(): string {
    return this.root;
  }

  /**
   * Validate and persist one image. Rejects anything that is not a real image,
   * anything over `MAX_IMAGE_BYTES`, and empty payloads.
   */
  async saveImage(buffer: Buffer, originalName?: string): Promise<StoredImage> {
    if (!buffer?.length) {
      throw new BadRequestException("فایلی ارسال نشده است.");
    }
    if (buffer.length > MAX_IMAGE_BYTES) {
      throw new BadRequestException(
        `حجم تصویر باید کمتر از ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)} مگابایت باشد.`
      );
    }

    const kind = sniffImage(buffer);
    if (!kind) {
      throw new BadRequestException(
        "فقط تصویر با فرمت PNG، JPG، GIF، WEBP یا AVIF قابل آپلود است."
      );
    }

    await mkdir(this.root, { recursive: true });

    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const name = `${stamp}-${randomBytes(6).toString("hex")}.${kind.ext}`;
    await writeFile(join(this.root, name), buffer);

    return {
      url: this.publicUrl(name),
      path: name,
      mime: kind.mime,
      bytes: buffer.length,
    };
  }

  /**
   * The URL written into the database. `UPLOAD_PUBLIC_BASE_URL` wins so the
   * panels and the storefront agree on an origin even behind different
   * proxies; otherwise the caller's own host is used (see the controller),
   * which is what makes local dev work with no configuration at all.
   */
  private publicUrl(name: string, requestOrigin?: string): string {
    const base = configuration().uploadPublicBaseUrl || requestOrigin || "";
    return `${base.replace(/\/+$/, "")}/api/v1/uploads/${name}`;
  }

  /** `saveImage` needs the request origin, so the controller passes it through. */
  async save(buffer: Buffer, requestOrigin?: string, originalName?: string): Promise<StoredImage> {
    const stored = await this.saveImage(buffer, originalName);
    return requestOrigin ? { ...stored, url: this.publicUrl(stored.path, requestOrigin) } : stored;
  }

  /** Resolve a stored name to a readable path, refusing traversal and misses. */
  async open(name: string): Promise<{ stream: ReadStream; mime: string; size: number }> {
    if (!STORED_NAME.test(name) || basename(name) !== name) {
      throw new NotFoundException("تصویر یافت نشد.");
    }
    const full = join(this.root, name);
    // Defence in depth: the resolved path must stay inside the upload root.
    if (full !== join(this.root, basename(full)) || !full.startsWith(this.root + sep)) {
      throw new NotFoundException("تصویر یافت نشد.");
    }
    try {
      const info = await stat(full);
      if (!info.isFile()) throw new Error("not a file");
      return {
        stream: createReadStream(full),
        mime: MIME_BY_EXT[name.split(".").pop() ?? ""] ?? "application/octet-stream",
        size: info.size,
      };
    } catch {
      throw new NotFoundException("تصویر یافت نشد.");
    }
  }
}
