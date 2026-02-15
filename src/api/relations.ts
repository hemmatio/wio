import type { FastifyInstance } from "fastify";
import { sql } from "bun";

export async function apiRoutes(fastify: FastifyInstance) {
  fastify.post("/api/:relation", async (request, reply) => {
    const { site, relation } = request.params as {
      site: string;
      relation: string;
    };
    const body = request.body as
      | Record<string, unknown>
      | Record<string, unknown>[]
      | null;

    // ── Normalize input to an array of records ──
    let records: Record<string, unknown>[];

    if (Array.isArray(body)) {
      records = body;
    } else if (body?.data !== undefined) {
      records = Array.isArray(body.data) ? body.data : [body.data];
    } else if (body && typeof body === "object") {
      records = [body];
    } else {
      return reply
        .status(400)
        .send({ success: false, error: "Request body is required" });
    }

    if (
      records.length === 0 ||
      records.some(
        (r) => typeof r !== "object" || r === null || Array.isArray(r),
      )
    ) {
      return reply
        .status(400)
        .send({ success: false, error: "Provide one or more JSON objects" });
    }

    try {
      // ── Look up site ID ──
      const [siteRow] = await sql`SELECT id FROM sites WHERE name = ${site}`;
      if (!siteRow) {
        return reply
          .status(404)
          .send({ success: false, error: `Site '${site}' not found` });
      }

      // ── Insert all records ──
      const inserted = [];
      for (const record of records) {
        const [row] = await sql`
          INSERT INTO relations (site_id, table_name, data)
          VALUES (${siteRow.id}, ${relation}, ${JSON.stringify(record)})
          RETURNING id, site_id, table_name, data, created_at
        `;
        inserted.push(row);
      }

      return reply.status(201).send({
        success: true,
        ...(inserted.length === 1
          ? { record: inserted[0] }
          : { records: inserted }),
      });
    } catch (err) {
      fastify.log.error(err);
      return reply
        .status(500)
        .send({ success: false, error: "Failed to insert record(s)" });
    }
  });
}
