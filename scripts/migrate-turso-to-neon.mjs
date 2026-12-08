/**
 * One-time migration: Turso (LibSQL) → Neon (PostgreSQL)
 * Fully dynamic: only inserts columns present in both source and destination.
 * Run: node scripts/migrate-turso-to-neon.mjs
 */
import { createClient } from "@libsql/client";
import pg from "pg";

const { Client } = pg;

const turso = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

const neon = new Client({ connectionString: process.env.DATABASE_URL });

/** Get column names for a Neon table */
async function neonCols(table) {
  const res = await neon.query(
    `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1`,
    [table]
  );
  return new Set(res.rows.map(r => r.column_name));
}

/** Get Neon table name (case-insensitive match) */
async function findTable(name) {
  const res = await neon.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND LOWER(table_name)=LOWER($1)`,
    [name]
  );
  return res.rows[0]?.table_name || null;
}

async function migrateTable(tursoTable, neonTableHint, conflictCol = "id") {
  const neonTable = await findTable(neonTableHint);
  if (!neonTable) { console.log(`  ⚠ No table matching "${neonTableHint}" in Neon, skipping`); return 0; }

  const rows = await turso.execute(`SELECT * FROM "${tursoTable}"`);
  if (!rows.rows.length) { console.log(`  – 0 rows in Turso`); return 0; }

  const cols = await neonCols(neonTable);
  const insertCols = rows.columns.filter(c => cols.has(c));
  if (!insertCols.length) { console.log(`  ⚠ No matching columns`); return 0; }

  let count = 0;
  for (const row of rows.rows) {
    const r = Object.fromEntries(rows.columns.map((c, i) => [c, row[i]]));
    const vals = insertCols.map((c, i) => `$${i + 1}`).join(", ");
    const colList = insertCols.map(c => `"${c}"`).join(", ");
    const data = insertCols.map(c => {
      const v = r[c];
      if (v === null || v === undefined) return null;
      // Convert ms-epoch integers to ISO timestamps
      if (typeof v === "number" && v > 1_000_000_000_000 && (c.endsWith("At") || c.endsWith("_at") || c === "date")) {
        return new Date(v).toISOString();
      }
      // Boolean coercion for SQLite integers
      if ((v === 1 || v === "1") && (c.startsWith("is") || c.startsWith("has") || c === "humanRequired" || c === "active")) return true;
      if ((v === 0 || v === "0") && (c.startsWith("is") || c.startsWith("has") || c === "humanRequired" || c === "active")) return false;
      return v;
    });
    await neon.query(
      `INSERT INTO "${neonTable}" (${colList}) VALUES (${vals}) ON CONFLICT ("${conflictCol}") DO NOTHING`,
      data
    );
    count++;
  }
  return count;
}

async function migrate() {
  await neon.connect();
  console.log("Connected to Neon\n");

  // List all tables in Turso
  const tables = await turso.execute(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
  );

  const pkMap = { Setting: "key" }; // tables where PK != "id"
  for (const tRow of tables.rows) {
    const tName = tRow[0];
    console.log(`Migrating ${tName}...`);
    const n = await migrateTable(tName, tName, pkMap[tName] || "id");
    console.log(`  ✓ ${n} rows`);
  }

  await neon.end();
  console.log("\n✅ Migration complete");
}

migrate().catch(err => { console.error("Migration failed:", err.message); process.exit(1); });
