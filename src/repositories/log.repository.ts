import { sql } from "bun";

export async function getEventCounts(siteIds: number[]) {
  const result = await sql`
    SELECT 
      COUNT(*) as total_count,
      COUNT(*) FILTER (WHERE time >= NOW() - INTERVAL '24 hours') as current_count,
      COUNT(*) FILTER (WHERE time >= NOW() - INTERVAL '48 hours' AND time < NOW() - INTERVAL '24 hours') as past_count
    FROM logs 
    WHERE (content->>'siteId')::int IN ${sql(siteIds)}
  `;
  return result;
}

export async function getActiveConnections(siteIds: number[]) {
  const result = await sql`
    SELECT 
      COUNT(*) FILTER (WHERE time >= NOW() - INTERVAL '1 hour') as current_count,
      COUNT(*) FILTER (WHERE time >= NOW() - INTERVAL '2 hours' AND time < NOW() - INTERVAL '1 hour') as past_count
    FROM logs 
    WHERE (content->>'siteId')::int IN ${sql(siteIds)} 
      AND content->>'event' = 'ws_connect'
  `;
  return result;
}

export async function getAvgResponseTime(siteIds: number[]) {
  const result = await sql`
    SELECT 
      AVG((content->>'responseTime')::numeric) as total_avg,
      AVG((content->>'responseTime')::numeric) FILTER (WHERE time >= NOW() - INTERVAL '1 hour') as current_avg,
      AVG((content->>'responseTime')::numeric) FILTER (WHERE time >= NOW() - INTERVAL '2 hours' AND time < NOW() - INTERVAL '1 hour') as past_avg
    FROM logs 
    WHERE (content->>'siteId')::int IN ${sql(siteIds)} 
      AND msg = 'request completed'
  `;
  return result;
}

export async function getTotalRequests(siteIds: number[]) {
  const result = await sql`
    SELECT 
      COUNT(*) FILTER (WHERE time >= NOW() - INTERVAL '24 hours') as current_count,
      COUNT(*) FILTER (WHERE time >= NOW() - INTERVAL '48 hours' AND time < NOW() - INTERVAL '24 hours') as past_count
    FROM logs 
    WHERE (content->>'siteId')::int IN ${sql(siteIds)} AND msg = 'incoming request'
  `;
  return result;
}

export async function getPerSiteMetrics(siteIds: number[]) {
  if (siteIds.length === 0) return [];
  const result = await sql`
    SELECT 
      (content->>'siteId')::int as site_id,
      COUNT(*) FILTER (WHERE msg = 'incoming request' AND time >= NOW() - INTERVAL '24 hours') as total_requests,
      COUNT(*) FILTER (WHERE msg = 'request completed' AND (content->'res'->>'statusCode')::int >= 400 AND time >= NOW() - INTERVAL '24 hours') as error_count,
      AVG((content->>'responseTime')::numeric) FILTER (WHERE msg = 'request completed' AND time >= NOW() - INTERVAL '24 hours') as avg_response_time
    FROM logs
    WHERE (content->>'siteId')::int IN ${sql(siteIds)}
    GROUP BY (content->>'siteId')::int
  `;
  return result;
}

export async function getErrorCount(siteIds: number[]) {
  const result = await sql`
    SELECT 
      COUNT(*) FILTER (WHERE time >= NOW() - INTERVAL '24 hours') as current_count,
      COUNT(*) FILTER (WHERE time >= NOW() - INTERVAL '48 hours' AND time < NOW() - INTERVAL '24 hours') as past_count
    FROM logs 
    WHERE (content->>'siteId')::int IN ${sql(siteIds)} 
      AND msg = 'request completed'
      AND (content->'res'->>'statusCode')::int >= 400
  `;
  return result;
}

export async function getPageViews(siteIds: number[]) {
  const result = await sql`
    SELECT date_trunc('hour', time) as hour, COUNT(*) as count
    FROM logs
    WHERE (content->>'siteId')::int IN ${sql(siteIds)}
      AND msg = 'incoming request'
      AND time >= NOW() - INTERVAL '24 hours'
    GROUP BY hour
    ORDER BY hour DESC
    LIMIT 24
  `;
  return result;
}

export async function getErrorsOverTime(siteIds: number[]) {
  const result = await sql`
    SELECT date_trunc('hour', time) as hour, COUNT(*) as count
    FROM logs
    WHERE (content->>'siteId')::int IN ${sql(siteIds)}
      AND msg = 'request completed'
      AND (content->'res'->>'statusCode')::int >= 400
      AND time >= NOW() - INTERVAL '24 hours'
    GROUP BY hour
    ORDER BY hour ASC
  `;
  return result;
}

export async function getTopPaths(siteIds: number[]) {
  const result = await sql`
    SELECT 
      req.content->'req'->>'url' as path,
      COUNT(*) as total_hits,
      AVG((res.content->>'responseTime')::numeric) as avg_response
    FROM logs req
    JOIN logs res ON req.content->>'reqId' = res.content->>'reqId'
    WHERE (req.content->>'siteId')::int IN ${sql(siteIds)} 
      AND req.msg = 'incoming request' 
      AND res.msg = 'request completed'
    GROUP BY path
    ORDER BY total_hits DESC
    LIMIT 10
  `;
  return result;
}

export async function getDailyEventCounts(siteIds: number[]) {
  const result = await sql`
    SELECT date_trunc('day', time) as day, COUNT(*) as count
    FROM logs
    WHERE (content->>'siteId')::int IN ${sql(siteIds)}
    GROUP BY day
    ORDER BY day DESC
    LIMIT 7
  `;
  return result;
}

export async function getRecentEvents(siteIds: number[]) {
  const result = await sql`
    SELECT time, msg, content
    FROM logs
    WHERE (content->>'siteId')::int IN ${sql(siteIds)}
    ORDER BY time DESC
    LIMIT 50
  `;
  return result;
}

function getStatusCodesInterval(since: string): string {
  if (since === "24h") return "24 hours";
  if (since === "7d") return "7 days";
  if (since === "30d") return "30 days";
  return "90 days";
}

export async function getStatusCodes(siteIds: number[], since = "24h") {
  if (siteIds.length === 0) return [];
  const interval = getStatusCodesInterval(since);
  const inClause = siteIds.map((id) => Number(id)).join(",");
  const result = await sql.unsafe(
    `SELECT 
      content->'res'->>'statusCode' as status_code,
      COUNT(*) as count
    FROM logs
    WHERE (content->>'siteId')::int IN (${inClause})
      AND msg = 'request completed'
      AND content->'res'->>'statusCode' IS NOT NULL
      AND time >= NOW() - INTERVAL '${interval}'
    GROUP BY status_code
    ORDER BY count DESC`,
  );
  return result;
}

function getTimeClause(since: string): string {
  if (since === "24h") return "AND req.time >= NOW() - INTERVAL '24 hours'";
  if (since === "7d") return "AND req.time >= NOW() - INTERVAL '7 days'";
  if (since === "30d") return "AND req.time >= NOW() - INTERVAL '30 days'";
  return "";
}

export async function getAllPaths(siteIds: number[], since = "24h") {
  const timeClause = getTimeClause(since);
  const inClause =
    siteIds.length > 0
      ? `(${siteIds.map((id) => Number(id)).join(",")})`
      : "(0)";
  const result = await sql.unsafe(
    `SELECT 
      req.content->'req'->>'url' as path,
      COUNT(*) as total_hits,
      AVG((res.content->>'responseTime')::numeric) as avg_response,
      MAX((res.content->>'responseTime')::numeric) as max_response
    FROM logs req
    JOIN logs res ON req.content->>'reqId' = res.content->>'reqId'
    WHERE (req.content->>'siteId')::int IN ${inClause}
      AND req.msg = 'incoming request'
      AND res.msg = 'request completed'
      ${timeClause}
    GROUP BY path
    ORDER BY total_hits DESC
    LIMIT 100`,
  );
  return result;
}

function getTrafficVolumeConfig(since: string): {
  trunc: string;
  interval: string;
} {
  if (since === "24h") return { trunc: "hour", interval: "24 hours" };
  if (since === "7d") return { trunc: "day", interval: "7 days" };
  if (since === "30d") return { trunc: "day", interval: "30 days" };
  return { trunc: "day", interval: "90 days" };
}

export async function getTrafficVolume(siteIds: number[], since = "24h") {
  if (siteIds.length === 0) return [];
  const { trunc, interval } = getTrafficVolumeConfig(since);
  const inClause = siteIds.map((id) => Number(id)).join(",");
  const result = await sql.unsafe(
    `SELECT date_trunc('${trunc}', time) as hour, COUNT(*) as count
    FROM logs
    WHERE (content->>'siteId')::int IN (${inClause})
      AND msg = 'incoming request'
      AND time >= NOW() - INTERVAL '${interval}'
    GROUP BY hour
    ORDER BY hour ASC
    LIMIT 48`,
  );
  return result;
}

const MAX_PAGE_SIZE = 100;

export async function getFilteredEvents(
  siteIds: number[],
  type: string,
  pageSize: number,
  offset: number,
  since?: string,
) {
  const limit = Math.min(Math.max(1, pageSize), MAX_PAGE_SIZE);
  let timeClause = "";
  if (since === "1h") timeClause = "AND time >= NOW() - INTERVAL '1 hour'";
  else if (since === "6h")
    timeClause = "AND time >= NOW() - INTERVAL '6 hours'";
  else if (since === "24h")
    timeClause = "AND time >= NOW() - INTERVAL '24 hours'";
  else if (since === "7d") timeClause = "AND time >= NOW() - INTERVAL '7 days'";
  else if (since === "30d")
    timeClause = "AND time >= NOW() - INTERVAL '30 days'";

  let typeFilter = "";
  if (type && type !== "all") {
    const types = type.split(",").map((t) => t.trim());
    const parts: string[] = [];
    if (types.includes("api")) {
      parts.push("(msg = 'incoming request' OR msg = 'request completed')");
    }
    if (types.includes("ws")) {
      parts.push(
        "(content->>'event' = 'ws_connect' OR content->>'event' = 'ws_disconnect' OR content->>'event' = 'ws_message')",
      );
    }
    if (types.includes("ai")) {
      parts.push("(content->>'event' = 'ai_prompt')");
    }
    if (parts.length > 0) {
      typeFilter = ` AND (${parts.join(" OR ")})`;
    }
  }

  const inClause =
    siteIds.length > 0
      ? `(${siteIds.map((id) => Number(id)).join(",")})`
      : "(0)";
  const result = await sql.unsafe(
    `SELECT time, msg, content
    FROM logs
    WHERE (content->>'siteId')::int IN ${inClause}
    ${timeClause}
    ${typeFilter}
    ORDER BY time DESC
    LIMIT $1 OFFSET $2`,
    [limit, offset],
  );
  return result;
}
