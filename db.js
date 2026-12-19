// Adaptor CSDL: tu dung Postgres (Neon / Render khi co DATABASE_URL hoac POSTGRES_URL) hoac node:sqlite (local)
const path = require('node:path');

const DB_URL = (process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim();
const isPg = !!DB_URL;

let sqliteDb = null;
let pool = null;
let initPromise = null;

if (!isPg) {
  if (!process.env.VERCEL) {
    const { DatabaseSync } = require('node:sqlite');
    const DB_PATH = path.join(__dirname, 'study.db');
    sqliteDb = new DatabaseSync(DB_PATH);
    initSqlite(sqliteDb);
  }
} else {
  // Postgres Pool: tu dong reconnect khi Neon auto-suspend/wake-up va an toan voi Vercel Serverless
  const { Pool } = require('pg');
  pool = new Pool({
    connectionString: DB_URL,
    ssl: { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 25000,
    keepAlive: true,
  });
  pool.on('error', (err) => {
    console.error('Postgres pool error:', err.message);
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
    CREATE TABLE IF NOT EXISTS stage_progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      lesson_id INTEGER NOT NULL,
      chapter_index INTEGER NOT NULL,
      item_index INTEGER NOT NULL,
      score INTEGER DEFAULT 0,
      completed_at TEXT DEFAULT (datetime('now')),
      UNIQUE(user_id, lesson_id, chapter_index, item_index)
    );
    CREATE TABLE IF NOT EXISTS study_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      subject_id INTEGER,
      lesson_id INTEGER,
      duration_sec INTEGER NOT NULL,
      mode TEXT NOT NULL DEFAULT 'pomodoro',
      note TEXT,
      started_at TEXT DEFAULT (datetime('now')),
      ended_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS flashcards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      subject_id INTEGER,
      lesson_id INTEGER,
      front TEXT NOT NULL,
      back TEXT NOT NULL,
      hint TEXT,
      ease_factor REAL NOT NULL DEFAULT 2.5,
      interval_days INTEGER NOT NULL DEFAULT 0,
      repetitions INTEGER NOT NULL DEFAULT 0,
      next_review_at TEXT DEFAULT (datetime('now')),
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS tutor_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      subject_id INTEGER,
      lesson_id INTEGER,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      engine TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS user_prefs (
      user_id INTEGER PRIMARY KEY,
      daily_goal_min INTEGER NOT NULL DEFAULT 120,
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS essay_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      subject_id INTEGER,
      lesson_id INTEGER,
      prompt TEXT NOT NULL,
      rubric TEXT,
      answer_text TEXT,
      file_name TEXT,
      submission_mode TEXT NOT NULL DEFAULT 'editor',
      score REAL,
      max_score REAL NOT NULL DEFAULT 10,
      grade_json TEXT NOT NULL,
      engine TEXT,
      created_at TEXT DEFAULT (datetime('now'))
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
    CREATE TABLE IF NOT EXISTS stage_progress (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      lesson_id INTEGER NOT NULL,
      chapter_index INTEGER NOT NULL,
      item_index INTEGER NOT NULL,
      score INTEGER DEFAULT 0,
      completed_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(user_id, lesson_id, chapter_index, item_index)
    );
    CREATE TABLE IF NOT EXISTS study_sessions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      subject_id INTEGER,
      lesson_id INTEGER,
      duration_sec INTEGER NOT NULL,
      mode TEXT NOT NULL DEFAULT 'pomodoro',
      note TEXT,
      started_at TIMESTAMP DEFAULT NOW(),
      ended_at TIMESTAMP DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS flashcards (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      subject_id INTEGER,
      lesson_id INTEGER,
      front TEXT NOT NULL,
      back TEXT NOT NULL,
      hint TEXT,
      ease_factor REAL NOT NULL DEFAULT 2.5,
      interval_days INTEGER NOT NULL DEFAULT 0,
      repetitions INTEGER NOT NULL DEFAULT 0,
      next_review_at TIMESTAMP DEFAULT NOW(),
      created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS tutor_messages (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      subject_id INTEGER,
      lesson_id INTEGER,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      engine TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS user_prefs (
      user_id INTEGER PRIMARY KEY,
      daily_goal_min INTEGER NOT NULL DEFAULT 120,
      updated_at TIMESTAMP DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS essay_submissions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      subject_id INTEGER,
      lesson_id INTEGER,
      prompt TEXT NOT NULL,
      rubric TEXT,
      answer_text TEXT,
      file_name TEXT,
      submission_mode TEXT NOT NULL DEFAULT 'editor',
      score REAL,
      max_score REAL NOT NULL DEFAULT 10,
      grade_json TEXT NOT NULL,
      engine TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);
}

function ensureReady() {
  if (!isPg) {
    if (process.env.VERCEL) {
      return Promise.reject(new Error('Chưa cấu hình DATABASE_URL (hoặc POSTGRES_URL) từ Neon trên Vercel. Vào Vercel → Settings → Environment Variables để thêm rồi Redeploy.'));
    }
    return Promise.resolve();
  }
  if (!initPromise) {
    initPromise = initPg(pool).catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

function toPgSql(sql) {
  let idx = 1;
  return sql.replace(/\?/g, () => '$' + (idx++));
}

async function pgQueryRetry(sql, params) {
  try {
    return await pool.query(sql, params);
  } catch (err) {
    const msg = String(err && err.message || '');
    if (/timeout|terminated|ECONNRESET|ETIMEDOUT|57P01/i.test(msg)) {
      return await pool.query(sql, params);
    }
    throw err;
  }
}

// Interface thong nhat
module.exports = {
  isPg,
  ensureReady,
  get ready() {
    return ensureReady();
  },
  async query(sql, params = []) {
    await ensureReady();
    if (!isPg) {
      const stmt = sqliteDb.prepare(sql);
      if (sql.trim().toUpperCase().startsWith('SELECT')) return stmt.all(...params);
      const res = stmt.run(...params);
      return { lastInsertRowid: res.lastInsertRowid, changes: res.changes };
    }
    const r = await pgQueryRetry(toPgSql(sql), params);
    if (sql.trim().toUpperCase().startsWith('INSERT') && sql.toLowerCase().includes('returning id')) {
      return { lastInsertRowid: r.rows[0]?.id, changes: r.rowCount };
    }
    return { rows: r.rows, changes: r.rowCount };
  },
  async get(sql, params = []) {
    await ensureReady();
    if (!isPg) return sqliteDb.prepare(sql).get(...params);
    const r = await pgQueryRetry(toPgSql(sql), params);
    return r.rows[0] || null;
  },
  async all(sql, params = []) {
    await ensureReady();
    if (!isPg) return sqliteDb.prepare(sql).all(...params);
    const r = await pgQueryRetry(toPgSql(sql), params);
    return r.rows;
  },
  async run(sql, params = []) {
    await ensureReady();
    if (!isPg) return sqliteDb.prepare(sql).run(...params);
    let pgSql = toPgSql(sql);
    // Chi them RETURNING id neu bang co cot id (sessions thi khong co — PK la token)
    const tbl = (pgSql.match(/^\s*INSERT INTO (\w+)/i) || [])[1] || '';
    if (['users', 'subjects', 'lessons', 'analyses', 'points', 'reminders', 'stage_progress', 'study_sessions', 'flashcards', 'tutor_messages', 'essay_submissions'].includes(tbl.toLowerCase())
        && !pgSql.toLowerCase().includes('returning'))
      pgSql += ' RETURNING id';
    const r = await pgQueryRetry(pgSql, params);
    return { lastInsertRowid: r.rows[0]?.id, changes: r.rowCount };
  },
  async exec(sql) {
    await ensureReady();
    if (!isPg) sqliteDb.exec(sql);
    else await pgQueryRetry(sql);
  },
};
