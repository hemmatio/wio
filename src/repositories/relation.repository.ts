import { sql } from "bun";

export interface RelationRecord {
  id: number;
  site_id: number;
  table_name: string;
  data: Record<string, unknown>;
  created_at: Date;
}

/**
 * Look up a site's numeric ID from its name.
 * Returns the id or null if not found.
 */
export async function findSiteIdByName(name: string): Promise<number | null> {
  const result = await sql<{ id: number }[]>`
    SELECT id FROM sites WHERE name = ${name}`;

  return result[0]?.id ?? null;
}

/**
 * Insert one or more records into the relations table.
 * Runs inside a transaction — if any insert fails,
 * the entire batch is rolled back.
 *
 * Uses sql.begin() which automatically sends BEGIN,
 * commits on success, and rolls back on any error.
 * See: https://bun.com/docs/runtime/sql#transactions
 */
export async function insertRelationRecords(
  siteId: number,
  tableName: string,
  records: Record<string, unknown>[],
): Promise<RelationRecord[]> {
  return await sql.begin(async (tx) => {
    const inserted: RelationRecord[] = [];
    for (const record of records) {
      const result = await tx<RelationRecord[]>`
        INSERT INTO relations (site_id, table_name, data)
        VALUES (${siteId}, ${tableName}, ${JSON.stringify(record)})
        RETURNING id, site_id, table_name, data, created_at`;
      if (result[0]) {
        inserted.push(result[0]);
      }
    }
    return inserted;
  });
}
