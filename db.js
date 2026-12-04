const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = path.join(__dirname, 'food_ordering.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');
const SEED_PATH = path.join(__dirname, 'seed.sql');

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON;');

function initializeDatabase({ reset = false } = {}) {
  db.exec('PRAGMA foreign_keys = ON;');

  const tableCheck = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'Restaurants';"
    )
    .get();

  if (!tableCheck || reset) {
    const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
    db.exec(schemaSql);

    const seedSql = fs.readFileSync(SEED_PATH, 'utf8');
    db.exec(seedSql);
    return { initialized: true, reset };
  }

  return { initialized: false, reset: false };
}

module.exports = {
  db,
  DB_PATH,
  initializeDatabase,
};
