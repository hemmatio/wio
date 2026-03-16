import { s3 } from "bun";
import { extname } from "node:path";

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

export function mimeForPath(path: string): string {
  return MIME_TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";
}

export async function deleteS3File(s3Path: string): Promise<void> {
  const s3File = s3.file(s3Path);
  await s3File.delete();
}

export async function writeS3File(
  s3Path: string,
  data: ArrayBuffer,
): Promise<void> {
  const s3File = s3.file(s3Path);
  await s3File.write(data, { type: mimeForPath(s3Path) });
}

export async function readS3File(
  s3Path: string,
): Promise<{ bytes: Uint8Array; mimetype: string }> {
  const s3File = s3.file(s3Path);
  return { bytes: await s3File.bytes(), mimetype: s3File.type };
}
