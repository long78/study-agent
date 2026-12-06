// Adaptor CSDL: tu dung Postgres (khi co DATABASE_URL) hoac node:sqlite (local)
const { DatabaseSync } = require('node:sqlite');
const path = require('path');

const DB_PATH = path.join(__dirname, 'study.db');
const isPg = !!process.env.DATABASE_URL;

let db, ready;
if (!isPg) {
  db = new DatabaseSync(DB_PATH);
  initSqlite(db);
  ready = Promise.resolve();
} else {
  // Postgres: du lieu luu ben ngoai (Render Postgres) — app ngu/deploy khong mat du lieu
  const { Client } = require('pg');
  db = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  ready = db.connect().then(() => initPg(db)).catch(e => {
    console.error('Loi ket noi Postgres:', e.message);
    process.exit(1);
  });
}

function initSqlite(d) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, pass_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT UNIQUE NOT NULL PRIMARY KEY, user_id INTEGER NOT NULL, created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL, format TEXT NOT NULL DEFAULT 'essay', aim_score REAL, exam_date TEXT, created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, subject_id INTEGER NOT NULL, title TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS analyses (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, lesson_id INTEGER NOT NULL, engine TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS points (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, lesson_id INTEGER, amount INTEGER NOT NULL, reason TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL, rdate TEXT NOT NULL, note TEXT, created_at TEXT DEFAULT (datetime('now'))
    );
  `);
}

async function initPg(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, pass_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT UNIQUE NOT NULL PRIMARY KEY, user_id INTEGER NOT NULL, created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS subjects (
      id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, name TEXT NOT NULL, format TEXT NOT NULL DEFAULT 'essay', aim_score REAL, exam_date TEXT, created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS lessons (
      id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, subject_id INTEGER NOT NULL, title TEXT NOT NULL, content TEXT NOT NULL, created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS analyses (
      id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, lesson_id INTEGER NOT NULL, engine TEXT NOT NULL, data TEXT NOT NULL, created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS points (
      id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, lesson_id INTEGER, amount INTEGER NOT NULL, reason TEXT NOT NULL, created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS reminders (
      id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, title TEXT NOT NULL, rdate TEXT NOT NULL, note TEXT, created_at TIMESTAMP DEFAULT NOW()
    );
  `);
}

// Interface thong nhat
module.exports = {
  isPg,
  ready,
  async query(sql, params = []) {
    if (!isPg) {
      const stmt = db.prepare(sql);
      if (sql.trim().toUpperCase().startsWith('SELECT')) return stmt.all(...params);
      const res = stmt.run(...params);
      return { lastInsertRowid: res.lastInsertRowid, changes: res.changes };
    }
    let idx = 1;
    const pgSql = sql.replace(/\?/g, () => '$' + (idx++));
    const r = await db.query(pgSql, params);
    if (sql.trim().toUpperCase().startsWith('INSERT') && sql.toLowerCase().includes('returning id')) {
      return { lastInsertRowid: r.rows[0]?.id, changes: r.rowCount };
    }
    return { rows: r.rows, changes: r.rowCount };
  },
  async get(sql, params = []) {
    if (!isPg) return db.prepare(sql).get(...params);
    let idx = 1;
    const pgSql = sql.replace(/\?/g, () => '$' + (idx++));
    const r = await db.query(pgSql, params);
    return r.rows[0] || null;
  },
  async all(sql, params = []) {
    if (!isPg) return db.prepare(sql).all(...params);
    let idx = 1;
    const pgSql = sql.replace(/\?/g, () => '$' + (idx++));
    const r = await db.query(pgSql, params);
    return r.rows;
  },
  async run(sql, params = []) {
    if (!isPg) return db.prepare(sql).run(...params);
    let idx = 1;
    let pgSql = sql.replace(/\?/g, () => '$' + (idx++));
    // Chi them RETURNING id neu bang co cot id (sessions thi khong co — PK la token)
    const tbl = (pgSql.match(/^\s*INSERT INTO (\w+)/i) || [])[1] || '';
    if (['users', 'subjects', 'lessons', 'analyses', 'points', 'reminders'].includes(tbl.toLowerCase())
        && !pgSql.toLowerCase().includes('returning'))
      pgSql += ' RETURNING id';
    const r = await db.query(pgSql, params);
    return { lastInsertRowid: r.rows[0]?.id, changes: r.rowCount };
  },
  exec(sql) {
    if (!isPg) db.exec(sql);
    else db.query(sql);
  }
};
