#!/usr/bin/env node
// Input: the original, Windows-1250 CSV extracted from mies_<year>.zip.
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { parseImgwMonthly } = require("./imgw-monthly-csv");

async function run() {
  const [file, yearArgument, ...options] = process.argv.slice(2);
  const year = Number(yearArgument);
  if (!file || !Number.isInteger(year) || options.some((option) => option !== "--apply")) {
    throw new Error("Usage: node scripts/import-imgw-monthly.js <csv> <hydrological-year> [--apply]");
  }
  const buffer = await fs.readFile(file);
  const corrections = [];
  const rows = parseImgwMonthly(new TextDecoder("windows-1250").decode(buffer), year, (entry) => corrections.push(entry));
  if (!rows.length) throw new Error("Empty archive");
  console.log(`Validated ${rows.length} records, ${new Set(rows.map((row) => row.station_id)).size} stations, hydrological year ${year}.`);
  if (corrections.length) console.log("Corrected hydrological month on empty source rows:", JSON.stringify(corrections));
  if (!options.includes("--apply")) return;

  const db = require("../app/models");
  try {
    const [existing] = await db.sequelize.query("SELECT * FROM hydro_monthly WHERE year = :year", {
      replacements: { year }, logging: false,
    });
    const key = (row) => `${row.station_id}/${row.h_month}/${row.type}`;
    const source = new Map(rows.map((row) => [key(row), row]));
    const seen = new Set();
    for (const row of existing) {
      const expected = source.get(key(row));
      if (seen.has(key(row)) || !expected || Object.keys(expected).some((field) =>
        row[field] == null ? expected[field] != null : expected[field] == null || Math.abs(Number(row[field]) - expected[field]) > 0.0001
      )) throw new Error("Existing year differs from the archive; refusing to overwrite it");
      seen.add(key(row));
    }
    const pending = rows.filter((row) => !seen.has(key(row)));
    const [schema] = await db.sequelize.query("SHOW CREATE TABLE hydro_monthly", { logging: false });
    const backupDirectory = await fs.mkdtemp(path.join(os.tmpdir(), `hydro-import-${year}-`));
    await fs.writeFile(path.join(backupDirectory, "before-import.json"), JSON.stringify({
      year, schema, existing, corrections, sourceFile: path.resolve(file), sha256: crypto.createHash("sha256").update(buffer).digest("hex"),
    }));
    console.log(`Import backup and source checksum: ${backupDirectory}`);

    const [columns] = await db.sequelize.query("SHOW COLUMNS FROM hydro_monthly LIKE 'flow'", { logging: false });
    if (/^(tinyint|smallint|mediumint|int|bigint)\b/i.test(columns[0].Type)) {
      await db.sequelize.query("ALTER TABLE hydro_monthly MODIFY COLUMN flow DECIMAL(12,3) NULL", { logging: false });
      console.log("Widened flow to DECIMAL(12,3), preserving existing integer values.");
    } else if (!/^decimal\(12,3\)$/i.test(columns[0].Type)) {
      throw new Error(`Unsupported flow column type: ${columns[0].Type}`);
    }
    await db.sequelize.transaction(async (transaction) => {
      for (let i = 0; i < pending.length; i += 1000) {
        await db.hydro_monthly.bulkCreate(pending.slice(i, i + 1000), { transaction, logging: false });
      }
      const [stored] = await db.sequelize.query("SELECT * FROM hydro_monthly WHERE year = :year", {
        replacements: { year }, transaction, logging: false,
      });
      if (stored.length !== rows.length) throw new Error("Unexpected row count; rolling back import");
      for (const row of stored) {
        const expected = source.get(key(row));
        if (!expected || Object.keys(expected).some((field) =>
          row[field] == null ? expected[field] != null : expected[field] == null || Math.abs(Number(row[field]) - expected[field]) > 0.0001
        )) throw new Error("Stored measurements differ from CSV; rolling back import");
      }
    });
    console.log(`Inserted ${pending.length}; skipped ${seen.size} identical records.`);
  } finally {
    await db.sequelize.close();
  }
}

run().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
