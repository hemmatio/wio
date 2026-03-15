import { s3 } from "bun";

export async function deleteS3File(s3Path: string): Promise<void> {
  const s3File = s3.file(s3Path);
  await s3File.delete();
}

export async function writeS3File(
  s3Path: string,
  data: ArrayBuffer,
): Promise<void> {
  const s3File = s3.file(s3Path);
  await s3File.write(data);
}

const MIME_TYPES: Record<string, string> = {
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

export async function readS3File(
  s3Path: string,
): Promise<{ bytes: Uint8Array; mimetype: string }> {
  const s3File = s3.file(s3Path);
  const ext = s3Path.slice(s3Path.lastIndexOf(".")).toLowerCase();
  const mimetype = MIME_TYPES[ext] ?? s3File.type;
  return { bytes: await s3File.bytes(), mimetype };
}
