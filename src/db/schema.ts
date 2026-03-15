import { sql } from "bun";
import { seed } from "./seeds";

export async function initDatabase() {
  await applySchema();
  await seed();
}

export async function clearDatabase() {
  await sql`DROP TABLE IF EXISTS logs`;
  await sql`DROP TABLE IF EXISTS relations`;
  await sql`DROP TABLE IF EXISTS site_files`;
  await sql`DROP TABLE IF EXISTS sites`;
  await sql`DROP TABLE IF EXISTS users`;
}

async function applySchema() {
  await createUsers();
  await createSites();
  await createRelations();
  await createSiteFiles();
  await createLogsTable();
}

/* ===================== USERS ===================== */
async function createUsers() {
  await sql`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      tag TEXT NOT NULL UNIQUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `;
}

/* ===================== SITES ===================== */
async function createSites() {
  await sql`
    CREATE TABLE IF NOT EXISTS sites (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name VARCHAR(32) NOT NULL UNIQUE,
      owner_id INTEGER NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `;
}

/* ===================== SITE FILES (1:1) ===================== */
async function createSiteFiles() {
  await sql`
    CREATE TABLE IF NOT EXISTS site_files (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      site_id INTEGER NOT NULL,
      s3_path TEXT NOT NULL UNIQUE,
      file_name TEXT NOT NULL,
      hash TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE
    );
  `;
  // Add hash column to existing databases that pre-date this migration
  await sql`
    ALTER TABLE site_files ADD COLUMN IF NOT EXISTS hash TEXT NOT NULL DEFAULT '';
  `;
}

/* ===================== RELATIONS (GENERIC DATA) ===================== */
async function createRelations() {
  await sql`
    CREATE TABLE IF NOT EXISTS relations (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      site_id INTEGER NOT NULL,
      relation_name TEXT NOT NULL,
      data JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE
    );
  `;
}

/* ===================== LOGS (PINO-PG) ===================== */
async function createLogsTable() {
  await sql`
    CREATE TABLE IF NOT EXISTS logs (
      id SERIAL PRIMARY KEY,
      time TIMESTAMP NOT NULL,
      pid INTEGER NOT NULL,
      level INTEGER NOT NULL,
      hostname TEXT,
      msg TEXT,
      content JSONB
    );
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_logs_time ON logs(time DESC);
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_logs_event ON logs((content->>'event'));
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_logs_site_id ON logs((content->>'siteId'));
  `;
}
