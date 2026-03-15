import type { FastifyRequest, FastifyReply } from "fastify";
import { getS3Path } from "../helpers/storage";
import {
  findSiteByName,
  getSiteByName,
  createSite,
  findSitesWithStatusByOwner,
} from "../repositories/site.repository";
import {
  clearSiteFiles,
  insertSiteFile,
  getSiteFiles,
} from "../repositories/file.repository";
import {
  deleteS3File,
  writeS3File,
  readS3File,
} from "../repositories/s3.repository";
import type { User } from "../repositories/user.repository";

/**
 * Looks up a site by name. If it doesn't exist, creates a new site
 * owned by the user (default for now)
 * Returns { site, isNew, error, status } where error is a string if something failed.
 */
async function findOrCreateSite(siteName: string, owner: User) {
  let existing = null;
  try {
    existing = await findSiteByName(siteName);
  } catch {
    // site doesn't exist yet, create it
  }

  if (existing) {
    if (existing.owner_id !== owner.id) {
      return {
        site: null,
        isNew: false,
        error: "You do not own this site",
        status: 403,
      };
    }
    return { site: existing, isNew: false, error: null, status: 200 };
  }

  const created = await createSite(siteName, owner.id);
  if (!created) {
    return {
      site: null,
      isNew: false,
      error: "Failed to create site",
      status: 500,
    };
  }

  return { site: created, isNew: true, error: null, status: 201 };
}

/**
 * Removes all existing S3 objects and database rows for a site's files,
 * preparing it for a clean replace.
 */
async function cleanExistingSiteFiles(siteId: number) {
  const oldFiles = await getSiteFiles(siteId);
  for (const file of oldFiles) {
    await deleteS3File(file.s3_path);
  }
  await clearSiteFiles(siteId);
}

/**
 * Uploads each extracted archive entry to S3 and inserts a corresponding
 * site_files row.
 */
async function uploadExtractedFiles(
  siteId: number,
  siteName: string,
  extracted: Map<string, Blob>,
  clientManifest: Record<string, string>,
): Promise<void> {
  for (const [path, blob] of extracted.entries()) {
    const s3Path = getS3Path(siteName, path);
    await writeS3File(s3Path, await blob.arrayBuffer());
    await insertSiteFile(siteId, s3Path, path, clientManifest[path] ?? "");
  }
}

/**
 * Handles the POST /site/push endpoint. Expects a multipart form with a "name"
 * field for the site name and a file upload containing a zip archive of the site's contents.
 * If the site doesn't exist, it will be created. If it does exist and is owned by
 * the user, its contents will be replaced with the uploaded archive.
 */
export async function push(request: FastifyRequest, reply: FastifyReply) {
  const formData = await request.file();
  if (!formData) {
    return reply.code(400).send({ error: "No file uploaded" });
  }

  const siteName = (formData.fields.name as unknown as { value: string }).value;
  const manifestRaw = (
    formData.fields.manifest as unknown as { value: string } | undefined
  )?.value;
  const clientManifest: Record<string, string> = manifestRaw
    ? (JSON.parse(manifestRaw) as Record<string, string>)
    : {};

  const { site, isNew, error, status } = await findOrCreateSite(
    siteName,
    request.currentUser!,
  );
  if (error || !site) {
    return reply.code(status).send({ error });
  }

  if (!isNew) {
    await cleanExistingSiteFiles(site.id);
  }

  const archiveBuffer = await formData.toBuffer();
  const archive = new Bun.Archive(archiveBuffer);
  const extracted = await archive.files();

  await uploadExtractedFiles(site.id, siteName, extracted, clientManifest);

  return reply.code(status).send({
    site: siteName,
  });
}

/**
 * Handles the GET /site/list endpoint. Returns a list of sites owned by the user,
 * including their name, status (live/offline), URL, and last pushed timestamp.
 */
export async function listSites(request: FastifyRequest, reply: FastifyReply) {
  const user = request.currentUser!;
  const sites = await findSitesWithStatusByOwner(user.id);
  const result = sites.map((s) => ({
    name: s.name,
    status: s.is_live ? "live" : "offline",
    url: `https://${s.name}.wio.onl`,
    lastPushed: s.last_pushed_at ?? s.created_at,
  }));
  return reply.send(result);
}

/**
 * Handles the GET /site/exists/:name endpoint. Checks if a site with the given name exists.
 * If it does, returns { name }. If it doesn't, returns a 404 error.
 */
export async function siteExists(
  request: FastifyRequest<{ Params: { name: string } }>,
  reply: FastifyReply,
) {
  let site;
  try {
    site = await getSiteByName(request.params.name);
  } catch {
    return reply.code(404).send({ error: "Site not found" });
  }
  return reply.send({ name: site.name });
}

/**
 * Handles the GET /site/manifest/:name endpoint. Returns a manifest of the site's files.
 * Only the site owner can access this endpoint. The manifest is an object mapping file paths
 * to their SHA-256 hashes, used by the CLI for diffing and conflict detection.
 */
export async function getSiteManifest(
  request: FastifyRequest<{ Params: { name: string } }>,
  reply: FastifyReply,
) {
  let site;
  try {
    site = await getSiteByName(request.params.name);
  } catch {
    return reply.code(404).send({ error: "Site not found" });
  }
  if (site.owner_id !== request.currentUser!.id) {
    return reply.code(403).send({ error: "You do not own this site" });
  }
  const files = await getSiteFiles(site.id);
  const manifest: Record<string, string> = {};
  for (const f of files) {
    manifest[f.file_name] = f.hash;
  }
  return reply.send({ files: manifest });
}

/**
 * Handles GET /api/site/:name/files. Returns a tar.gz archive of all site files.
 * Only the site owner can access this endpoint.
 */
export async function getSiteArchive(
  request: FastifyRequest<{ Params: { name: string } }>,
  reply: FastifyReply,
) {
  let site;
  try {
    site = await getSiteByName(request.params.name);
  } catch {
    return reply.code(404).send({ error: "Site not found" });
  }
  if (site.owner_id !== request.currentUser!.id) {
    return reply.code(403).send({ error: "You do not own this site" });
  }
  const files = await getSiteFiles(site.id);
  const archiveFiles: Record<string, ArrayBuffer> = {};
  for (const f of files) {
    const { bytes } = await readS3File(f.s3_path);
    archiveFiles[f.file_name] = bytes.buffer as ArrayBuffer;
  }
  const archive = new Bun.Archive(archiveFiles, { compress: "gzip", level: 9 });
  const blob = await archive.blob();
  reply.header("Content-Type", "application/gzip");
  return reply.send(Buffer.from(await blob.arrayBuffer()));
}
