import { sql } from "bun";

export interface Site {
  id: number;
  name: string;
  owner_id: number;
  star_count: number;
  created_at: Date;
}

export async function findSiteByName(name: string): Promise<Site | null> {
  const result = await sql<Site[]>`
    SELECT *
    FROM sites
    WHERE name = ${name};`;

  return result[0] ?? null;
}

export async function findSitesByOwner(ownerId: number): Promise<Site[]> {
  const result = await sql<Site[]>`
    SELECT *
    FROM sites
    WHERE owner_id = ${ownerId}
    ORDER BY created_at DESC;`;

  return result;
}

export async function createSite(
  name: string,
  ownerId: number,
): Promise<Site | null> {
  const result = await sql<Site[]>`
    INSERT INTO sites (name, owner_id)
    VALUES (${name}, ${ownerId})
    RETURNING id, name, owner_id, created_at;
  `;

  return result[0] ?? null;
}

export async function getAllSites(): Promise<Site[]> {
  return await sql<Site[]>`
    SELECT id, name, owner_id, star_count, created_at
    FROM sites
    ORDER BY created_at DESC;
  `;
}

export async function incrementStarCount(name: string): Promise<number> {
  const result = await sql<{ star_count: number }[]>`
    UPDATE sites SET star_count = star_count + 1
    WHERE name = ${name}
    RETURNING star_count;
  `;
  return result[0]?.star_count ?? 0;
}

export async function decrementStarCount(name: string): Promise<number> {
  const result = await sql<{ star_count: number }[]>`
    UPDATE sites SET star_count = GREATEST(star_count - 1, 0)
    WHERE name = ${name}
    RETURNING star_count;
  `;
  return result[0]?.star_count ?? 0;
}
