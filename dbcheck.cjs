// Dung: node dbcheck.cjs "SELECT * FROM users LIMIT 5"
// Ko co SQL: hien danh sach bang + so dong tung bang
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.argv[2] || require('path').join(__dirname, 'study.db'), { readOnly: !process.argv[2] });
const sql = process.argv[2];
if (!sql) {
  const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`).all();
  for (const t of tables) {
    const n = db.prepare(`SELECT COUNT(*) n FROM ${t.name}`).get().n;
    console.log(`- ${t.name}: ${n} dong`);
  }
} else {
  const rows = db.prepare(sql).all();
  const cols = rows.length ? Object.keys(rows[0]) : [];
  console.log(cols.join(' | '));
  for (const r of rows) console.log(cols.map(c => r[c] == null ? '' : String(r[c]).slice(0, 60)).join(' | '));
  console.log(`(${rows.length} dong)`);
}
